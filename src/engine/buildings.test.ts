import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { lobe } from '../../tests/fixtures';
import { polarToXY } from '../domain/angles';
import { createAntenna, createChannel, createInstallation } from '../domain/factory';
import { DEFAULT_PROFILE } from '../domain/norms';
import {
  buildingResult,
  buildingStatus,
  prepare,
  ratioAt,
  runTask,
  type BuildingInput,
  type Point,
} from './index';

const box = (x: number, y: number, w: number, d = w): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + d],
  [x, y + d],
];
const building = (heightM: number | null, ...outlines: Point[][]): BuildingInput => ({
  id: 'b',
  heightM,
  outlines,
});
const iso = createInstallation({ heightM: 30, channels: [createChannel({ powerW: 1000 })] });
const R2 = (30 * 1000 * 1.69) / 37.7;

describe('one isotropic antenna, where the answer is known', () => {
  const p = prepare([iso], DEFAULT_PROFILE);
  it('takes the nearest wall and the height of the antenna', () => {
    const r = buildingResult(p, building(40, box(20, -5, 10)), 1);
    expect(r.inside).toBeCloseTo(R2 / 20 ** 2, 1);
    expect(r.roof).toBeCloseTo(R2 / (20 ** 2 + 10 ** 2), 1);
    const from = 30 - Math.sqrt(R2 - 20 ** 2);
    expect(r.exceedsFromM).toBeLessThanOrEqual(Math.max(0, from));
    expect(r.exceedsFromM).toBeGreaterThan(from - 2.1);
    expect(buildingStatus(r)).toBe('exceeds');
    expect(r.worst!.x).toBeCloseTo(20, 0);
    expect(r.worst!.z).toBeCloseTo(30, 0);
  });
  it('a low building far away is within the limit although the zone is above it', () => {
    const r = buildingResult(p, building(5, box(33, -5, 10)), 1);
    expect(r).toMatchObject({ inZone: true });
    expect(r.roof!).toBeLessThan(1);
    expect(r.roof!).toBeGreaterThan(r.inside!);
    expect(r.exceedsFromM).toBeGreaterThan(5);
    expect(buildingStatus(r)).toBe('within');
  });
  it('counts a person on the roof', () => {
    const from = 30 - Math.sqrt(R2 - 33 ** 2);
    const r = buildingResult(p, building(from - 1, box(33, -5, 10)), 0.5);
    expect(r.inside!).toBeLessThan(1);
    expect(r.roof!).toBeGreaterThan(1);
    expect(buildingStatus(r)).toBe('exceeds');
  });
  it('keeps an unknown height apart and leaves out distant buildings', () => {
    const r = buildingResult(p, building(null, box(20, -5, 10)), 1);
    expect(r).toMatchObject({ inside: null, roof: null });
    expect(buildingStatus(r)).toBe('unknown');
    expect(buildingStatus(buildingResult(p, building(null, box(60, 0, 10)), 1))).toBe('outside');
  });
  it('sees the antenna on the roof of a wide building and every separate part', () => {
    expect(buildingResult(p, building(28, box(-400, -300, 1000)), 1).roof!).toBeGreaterThan(100);
    const parts = buildingResult(p, building(30, box(200, 0, 9), box(20, -5, 9)), 1);
    expect(buildingStatus(parts)).toBe('exceeds');
  });
  it('has nothing to report without radiation', () =>
    expect(
      buildingStatus(buildingResult(prepare([], DEFAULT_PROFILE), building(9, box(0, 0, 9)), 1)),
    ).toBe('outside'));
});

it('agrees with a dense scan for a narrow beam', () => {
  const p = prepare(
    [
      createInstallation({
        antenna: createAntenna({
          gainDbi: 17,
          horizontalPattern: lobe(40),
          verticalPattern: lobe(5),
        }),
        heightM: 30,
        mechanicalTiltDeg: -8,
        channels: [createChannel({ frequencyMHz: 950, powerW: 80 })],
      }),
    ],
    DEFAULT_PROFILE,
  );
  fc.assert(
    fc.property(
      fc.integer({ min: 15, max: 100 }),
      fc.integer({ min: 0, max: 359 }),
      fc.integer({ min: 3, max: 45 }),
      (d, az, h) => {
        const c = polarToXY(d, az);
        const r = buildingResult(p, building(h, box(c.x, c.y, 12)), 1);
        let inside = 0;
        let lowest = Infinity;
        for (let x = 0; x <= 12; x += 0.5)
          for (let y = 0; y <= 12; y += 0.5)
            for (let z = 0; z <= 60; z += 0.25) {
              const v = ratioAt(p, c.x + x, c.y + y, z);
              if (z <= h) inside = Math.max(inside, v);
              if (v >= 1) lowest = Math.min(lowest, z);
            }
        // The step of the scan itself can hide a zone thinner than it.
        if (lowest < Infinity) {
          expect(r.inZone).toBe(true);
          expect(r.exceedsFromM!).toBeLessThanOrEqual(lowest);
          expect(r.exceedsFromM!).toBeGreaterThan(lowest - 2.5);
        }
        if (r.inZone) expect(r.inside! / inside).toBeGreaterThan(0.98);
      },
    ),
    { numRuns: 25 },
  );
});

it('the task checks all buildings, reports the needed radius and is fast', () => {
  const buildings = Array.from({ length: 300 }, (_, i) => ({
    ...building(20, box((i % 20) * 15 - 150, Math.floor(i / 20) * 15 - 110, 12)),
    id: String(i),
  }));
  const progress: number[] = [];
  const started = performance.now();
  const r = runTask(
    {
      installations: [iso],
      controlPoints: [],
      profile: DEFAULT_PROFILE,
      accuracyM: 1,
      buildings,
    },
    { kind: 'buildings' },
    (v) => progress.push(v),
  );
  expect(performance.now() - started).toBeLessThan(8000);
  expect(r.items).toHaveLength(300);
  expect(r.zoneRadiusM).toBeCloseTo(Math.sqrt(R2), 1);
  expect(progress.at(-1)).toBe(1);
});
