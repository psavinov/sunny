import { describe, expect, it } from 'vitest';
import { sampleProject } from '../../tests/fixtures';
import { createInstallation } from '../domain/factory';
import { DEFAULT_PROFILE } from '../domain/norms';
import type { Project } from '../domain/schema';
import { runTask } from '../engine';
import { inputOf } from '../state/results';
import { changedAntennas } from './comparison';
import { buildReport, type Block } from './model';

const make = (project: Project, language: 'ru' | 'en') =>
  buildReport({
    project,
    language,
    profile: DEFAULT_PROFILE,
    year: 2026,
    analysis: runTask(inputOf(project), { kind: 'report' }),
    map: null,
  });
const tables = (blocks: Block[]) => blocks.filter((b) => b.t === 'table');

function variant() {
  const p = sampleProject();
  p.installations = [p.installations[0]!];
  p.baseline = { name: 'Old', installations: structuredClone(p.installations) };
  p.installations[0]!.channels = p.installations[0]!.channels.map((c) => ({
    ...c,
    powerW: c.powerW * 4,
  }));
  p.installations[0]!.mechanicalTiltDeg = -5;
  return p;
}

describe('comparison of variants', () => {
  it('names every change, addition and removal', () => {
    const p = variant();
    const [a] = p.baseline!.installations;
    const extra = createInstallation();
    const rows = changedAntennas([a!, extra], [p.installations[0]!], 'en');
    expect(rows.map((r) => r[1])).toEqual(['EIRP, W', 'Tilt, °', 'State']);
    expect(rows[1]!.slice(2)).toEqual(['0', '-5']);
    expect(rows[2]![3]).toBe('removed');
    expect(changedAntennas([], [extra], 'en')[0]![3]).toBe('added');
    expect(changedAntennas([extra], [{ ...extra, enabled: false }], 'en')).toHaveLength(1);
  });
  it('is printed with both sizes and the difference; four times the power doubles the zone', () => {
    const { blocks } = make(variant(), 'en');
    const zones = tables(blocks).find((b) => b.caption.includes('Zones of both variants'))!;
    expect(zones.head).toEqual(['Value', 'Old', 'Now', 'Difference']);
    const [, before, after, difference] = zones.rows[1]!.map(Number);
    expect(after! / before!).toBeCloseTo(2, 1);
    expect(difference).toBeCloseTo(after! - before!, 0);
    expect(zones.rows[1]![3]).toMatch(/^\+/);
    expect(blocks.some((b) => b.t === 'figure' && b.caption.includes('Old and now'))).toBe(true);
  });
  it('says when nothing has changed, and is left out without a variant', () => {
    const p = sampleProject();
    expect(JSON.stringify(make(p, 'ru'))).not.toContain('СРАВНЕНИЕ ВАРИАНТОВ');
    p.baseline = { name: '', installations: p.installations };
    expect(JSON.stringify(make(p, 'ru'))).toContain('Антенны двух вариантов одинаковы');
  });
});

it('measurements are printed with instrument, date, uncertainty and difference', () => {
  const p = sampleProject();
  const [cp] = p.controlPoints;
  const calculated = runTask(inputOf(p), { kind: 'points' })[0]!.sUwPerCm2;
  p.controlPoints = [
    {
      ...cp!,
      measuredUwPerCm2: calculated / 2,
      instrument: 'NBM-550',
      measuredOn: '2026-03-05',
      uncertaintyPercent: 30,
    },
    { ...cp!, id: 'other' },
  ];
  const t = tables(make(p, 'en').blocks).find((b) => b.caption.includes('measurements'))!;
  expect(t.rows).toHaveLength(1);
  expect(t.rows[0]!.slice(2, 4)).toEqual(['NBM-550', 'Mar 5, 2026']);
  expect(t.rows[0]![4]).toMatch(/ ± 30 %$/);
  expect(t.rows[0]![5]).toBe('-50 %');
});
