import { z } from 'zod';
import { antennaModelSchema, type AntennaModel, type Project } from '../domain/schema';
import { newId } from '../domain/factory';
import type { ReferenceItem, StoredDocument, SunnyDb } from './db';
import { ImportError } from './importTypes';
import { assertSize, parseStored } from './projectFile';

const FORMAT = 'sunny-bundle';
const VERSION = 1;

const documentSchema = z.object({
  id: z.string().min(1),
  projectId: z.string(),
  fileName: z.string(),
  createdAt: z.string(),
  language: z.enum(['ru', 'en']),
  format: z.enum(['docx', 'pdf']),
  normProfile: z.string(),
  engineVersion: z.string(),
  inputChecksum: z.string(),
  data: z.base64(),
});
const referenceSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['owner', 'ownership', 'feeder', 'transmitter']),
  name: z.string(),
  address: z.string().optional(),
});
const bundleSchema = z.object({
  format: z.literal(FORMAT),
  version: z.number(),
  projects: z.array(z.unknown()),
  antennas: z.array(antennaModelSchema),
  references: z.array(referenceSchema),
  documents: z.array(documentSchema),
});

export interface Bundle {
  projects: Project[];
  antennas: AntennaModel[];
  references: ReferenceItem[];
  documents: StoredDocument[];
}

const toBase64 = (data: ArrayBuffer): string => {
  const bytes = new Uint8Array(data);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (text: string): ArrayBuffer =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

/** Everything a colleague needs: projects with their documents, own antennas and reference lists. */
export async function exportBundle(db: SunnyDb): Promise<string> {
  const [projects, antennas, references, documents] = await Promise.all([
    db.projects.toArray(),
    db.antennas.toArray(),
    db.references.toArray(),
    db.documents.toArray(),
  ]);
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    projects,
    antennas,
    references,
    documents: documents.map((d) => ({ ...d, data: toBase64(d.data) })),
  });
}

export function parseBundle(text: string): Bundle {
  assertSize(text.length);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ImportError('invalidJson');
  }
  const r = bundleSchema.safeParse(raw);
  if (!r.success)
    throw new ImportError('invalidProject', { path: r.error.issues[0]!.path.join('.') });
  if (r.data.version > VERSION) throw new ImportError('newerVersion', { version: r.data.version });
  return {
    projects: r.data.projects.map(parseStored),
    antennas: r.data.antennas,
    references: r.data.references.map(({ address, ...x }) =>
      address === undefined ? x : { ...x, address },
    ),
    documents: r.data.documents.map((d) => ({ ...d, data: fromBase64(d.data) })),
  };
}

export const isBundle = (text: string) => /^\s*\{\s*"format"\s*:\s*"sunny-bundle"/.test(text);

export type Overlap = 'new' | 'same' | 'different';
export type Choice = 'mine' | 'theirs' | 'both';
export interface BundleItem {
  kind: 'project' | 'antenna';
  id: string;
  name: string;
  overlap: Overlap;
  /** Dates of the last change, projects only. */
  mine?: string;
  theirs?: string;
}

const withoutDates = ({ updatedAt: _u, createdAt: _c, ...p }: Project) => p;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Compares the file with the data in this browser. Nothing is stored yet. */
export async function inspectBundle(b: Bundle, db: SunnyDb): Promise<BundleItem[]> {
  const projects = await db.projects.bulkGet(b.projects.map((p) => p.id));
  const antennas = await db.antennas.bulkGet(b.antennas.map((a) => a.id));
  return [
    ...b.projects.map((p, i): BundleItem => {
      const stored = projects[i];
      const base = { kind: 'project' as const, id: p.id, name: p.site.name };
      if (!stored) return { ...base, overlap: 'new' };
      let same = false;
      try {
        same = equal(withoutDates(parseStored(stored)), withoutDates(p));
      } catch {
        // A damaged local project counts as different, so the user is asked.
      }
      return {
        ...base,
        overlap: same ? 'same' : 'different',
        mine: stored.updatedAt,
        theirs: p.updatedAt,
      };
    }),
    ...b.antennas.map((a, i): BundleItem => {
      const stored = antennas[i];
      return {
        kind: 'antenna',
        id: a.id,
        name: a.name,
        overlap: !stored ? 'new' : equal(stored, a) ? 'same' : 'different',
      };
    }),
  ];
}

/** Stores the file. `choose` is asked only about items that differ. All or nothing is stored. */
export async function importBundle(
  b: Bundle,
  items: BundleItem[],
  choose: (item: BundleItem) => Choice,
  db: SunnyDb,
): Promise<void> {
  const plan = new Map(
    items.map((i): [string, Choice] => [
      `${i.kind}/${i.id}`,
      i.overlap === 'new' ? 'theirs' : i.overlap === 'same' ? 'mine' : choose(i),
    ]),
  );
  /** Project id in the file -> id under which it is stored here. */
  const projectIds = new Map<string, string>();
  const projects = b.projects.flatMap((p) => {
    const c = plan.get(`project/${p.id}`) ?? 'mine';
    const id = c === 'both' ? newId() : p.id;
    projectIds.set(p.id, id);
    return c === 'mine' ? [] : [{ ...p, id }];
  });
  const antennas = b.antennas.flatMap((a) => {
    const c = plan.get(`antenna/${a.id}`) ?? 'mine';
    return c === 'mine' ? [] : [c === 'both' ? { ...a, id: newId() } : a];
  });
  await db.transaction('rw', db.projects, db.antennas, db.references, db.documents, async () => {
    await db.projects.bulkPut(projects);
    await db.antennas.bulkPut(antennas);
    const known = new Set((await db.references.toArray()).map((r) => `${r.kind}/${r.name}`));
    await db.references.bulkPut(
      b.references
        .filter((r) => !known.has(`${r.kind}/${r.name}`))
        .map((r) => ({ ...r, id: newId() })),
    );
    const stored = new Set(await db.documents.toCollection().primaryKeys());
    await db.documents.bulkPut(
      b.documents.flatMap((d) => {
        const projectId = projectIds.get(d.projectId);
        if (projectId === undefined) return [];
        if (projectId !== d.projectId) return [{ ...d, id: newId(), projectId }];
        return stored.has(d.id) ? [] : [d];
      }),
    );
  });
}
