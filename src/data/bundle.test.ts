import { beforeEach, describe, expect, it } from 'vitest';
import { sampleProject } from '../../tests/fixtures';
import { createAntenna } from '../domain/factory';
import type { Project } from '../domain/schema';
import { runTask } from '../engine';
import { inputOf } from '../state/results';
import { exportBundle, importBundle, inspectBundle, isBundle, parseBundle } from './bundle';
import { SunnyDb, type StoredDocument } from './db';

const mine = new SunnyDb('bundle-mine');
const other = new SunnyDb('bundle-other');
const documentOf = (p: Project): StoredDocument => ({
  id: 'doc1',
  projectId: p.id,
  fileName: 'Паспорт.docx',
  createdAt: '2026-01-01T00:00:00Z',
  language: 'ru',
  format: 'docx',
  normProfile: 'x',
  engineVersion: '1',
  inputChecksum: 'c',
  data: Uint8Array.from({ length: 70000 }, (_, i) => i % 256).buffer,
});
let project: Project;
const antenna = createAntenna({ name: 'Own' });

beforeEach(async () => {
  for (const d of [mine, other]) await Promise.all(d.tables.map((t) => t.clear()));
  project = sampleProject();
  await other.projects.put(project);
  await other.antennas.put(antenna);
  await other.references.bulkPut([
    { id: 'r1', kind: 'owner', name: 'ACME', address: 'Street 1' },
    { id: 'r2', kind: 'feeder', name: 'Cable' },
  ]);
  await other.documents.put(documentOf(project));
});
const transfer = async () => {
  const text = await exportBundle(other);
  expect(isBundle(text)).toBe(true);
  const bundle = parseBundle(text);
  return { bundle, items: await inspectBundle(bundle, mine) };
};

describe('bundle', () => {
  it('opens on another computer with the same data and the same results', async () => {
    const { bundle, items } = await transfer();
    expect(items.map((i) => i.overlap)).toEqual(['new', 'new']);
    await importBundle(bundle, items, () => 'mine', mine);
    const p = (await mine.projects.get(project.id))!;
    expect(p).toEqual(project);
    expect(runTask(inputOf(p), { kind: 'points' })).toEqual(
      runTask(inputOf(project), { kind: 'points' }),
    );
    const d = (await mine.documents.get('doc1'))!;
    expect(new Uint8Array(d.data)).toEqual(new Uint8Array(documentOf(project).data));
    expect((await mine.references.toArray()).map((r) => r.name).sort()).toEqual(['ACME', 'Cable']);
  });
  it('does nothing the second time', async () => {
    const first = await transfer();
    await importBundle(first.bundle, first.items, () => 'theirs', mine);
    const again = await transfer();
    expect(again.items.map((i) => i.overlap)).toEqual(['same', 'same']);
    await importBundle(again.bundle, again.items, () => 'both', mine);
    expect(await Promise.all(mine.tables.map((t) => t.count()))).toEqual([1, 1, 1, 2]);
  });
  it.each([
    ['mine', ['Local'], 0],
    ['theirs', ['Test site'], 1],
    ['both', ['Local', 'Test site'], 1],
  ] as const)('a changed project: %s', async (choice, names, documents) => {
    await mine.projects.put({ ...project, site: { ...project.site, name: 'Local' } });
    const { bundle, items } = await transfer();
    expect(items[0]).toMatchObject({ overlap: 'different', theirs: project.updatedAt });
    await importBundle(
      { ...bundle, documents: choice === 'mine' ? [] : bundle.documents },
      items,
      () => choice,
      mine,
    );
    const stored = await mine.projects.toArray();
    expect(stored.map((p) => p.site.name).sort()).toEqual([...names]);
    expect(await mine.documents.count()).toBe(documents);
    const d = await mine.documents.toArray();
    if (documents)
      expect(stored.find((p) => p.id === d[0]!.projectId)!.site.name).toBe('Test site');
  });
  it('a damaged local project counts as different', async () => {
    await mine.projects.put({ ...project, schemaVersion: 99 as never });
    expect((await transfer()).items[0]!.overlap).toBe('different');
  });
  it('rejects other files', () => {
    expect(() => parseBundle('{')).toThrow('invalidJson');
    expect(() => parseBundle('{"format":"sunny-bundle"}')).toThrow('invalidProject');
    expect(() =>
      parseBundle(
        '{"format":"sunny-bundle","version":9,"projects":[],"antennas":[],"references":[],"documents":[]}',
      ),
    ).toThrow('newerVersion');
  });
});
