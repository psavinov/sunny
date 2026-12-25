import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { lobe, sampleProject } from '../../tests/fixtures';
import { polarToXY } from '../domain/angles';
import {
  createAntenna,
  createChannel,
  createControlPoint,
  createInstallation,
} from '../domain/factory';
import { DEFAULT_PROFILE } from '../domain/norms';
import {
  evaluatePoint,
  groundOf,
  horizontalSection,
  prepare,
  ratioAt,
  runTask,
  type CalculationInput,
  type Task,
  type TerrainInput,
} from './index';

const grid = (f: (x: number, y: number) => number, spacingM = 20, size = 41): TerrainInput => ({
  spacingM,
  size,
  heightsM: Array.from({ length: size * size }, (_, k) =>
    f(((k % size) - (size - 1) / 2) * spacingM, (Math.floor(k / size) - (size - 1) / 2) * spacingM),
  ),
});
const project = sampleProject();
const input = (terrain?: TerrainInput): CalculationInput => ({
  installations: project.installations,
  controlPoints: project.controlPoints,
  profile: DEFAULT_PROFILE,
  accuracyM: 1,
  buildings: [
    {
      id: 'b',
      heightM: 25,
      outlines: [
        [
          [10, -5],
          [20, -5],
          [20, 5],
          [10, 5],
        ],
      ],
    },
  ],
  ...(terrain ? { terrain } : {}),
});

describe('ground', () => {
  it('is exact on a plane, and constant beyond the grid', () => {
    const plane = (x: number, y: number) => 3 + 0.1 * x - 0.05 * y;
    const g = groundOf(grid(plane));
    fc.assert(
      fc.property(
        fc.double({ min: -400, max: 400, noNaN: true }),
        fc.double({ min: -400, max: 400, noNaN: true }),
        (x, y) => Math.abs(g(x, y) - plane(x, y)) < 1e-9,
      ),
    );
    expect(g(9999, 0)).toBeCloseTo(plane(400, 0), 9);
    expect(g(0, -9999)).toBeCloseTo(plane(0, -400), 9);
  });
});

describe('calculation on uneven ground', () => {
  const kinds: Task[] = [
    { kind: 'zones' },
    { kind: 'horizontal', heightsM: [8, 30] },
    { kind: 'charts', azimuthDeg: 120, heightsM: [2, 30], maxDistanceM: 80 },
    { kind: 'table', azimuthDeg: 120, distancesM: [10, 60], heightsM: [2, 12] },
    { kind: 'points' },
    { kind: 'buildings' },
  ];
  it.each(kinds)('ground at height 0 everywhere changes nothing: $kind', (task) =>
    expect(runTask(input(grid(() => 0)), task)).toEqual(runTask(input(), task)),
  );
  const slope = groundOf(grid((x) => 0.2 * x));
  const p = prepare(project.installations, DEFAULT_PROFILE, slope);
  const flat = prepare(project.installations, DEFAULT_PROFILE);
  it('a control point is moved up with the ground below it', () => {
    const cp = createControlPoint({ distanceM: 40, azimuthDeg: 90, heightM: 2 });
    const [r] = runTask(
      { ...input(grid((x) => 0.2 * x)), controlPoints: [cp] },
      { kind: 'points' },
    );
    expect(r!.sUwPerCm2).toBeCloseTo(evaluatePoint(flat, 40, 0, 10).sUwPerCm2, 9);
  });
  it('the edge of the protection zone lies on the limit 2 m above the local ground', () => {
    const hill = grid((x, y) => 12 * Math.exp(-((x - 60) ** 2 + (y + 40) ** 2) / 1500), 10, 61);
    const z = runTask(input(hill), { kind: 'zones' });
    const g = groundOf(hill);
    const edge = z.protectionZone.polygons.flatMap((q) => q.flat());
    expect(edge.length).toBeGreaterThan(5);
    for (const [x, y] of edge) expect(ratioAt(flat, x, y, g(x, y) + 2)).toBeCloseTo(1, 1);
  });
  it('a hill in front of the antenna enlarges the zone, a valley makes it smaller', () => {
    const reach = (k: number) => {
      const r = runTask(input(grid((x, y) => (k * Math.hypot(x, y)) / 10)), { kind: 'zones' });
      return r.protectionZone.maxDistanceM;
    };
    expect(reach(1)).toBeGreaterThan(reach(0));
    expect(reach(-1)).toBeLessThan(reach(0));
  });
  it('a vertical section has no zone below the ground and shows the ground line', () => {
    const v = runTask(input(grid((x) => 0.2 * x)), { kind: 'vertical', azimuthDeg: 90 });
    for (const [d, z] of v.outline.polygons.flatMap((q) => q.flat()))
      expect(z).toBeGreaterThan(slope(d, 0) - 1.5);
    const [d, h] = v.ground!.at(-1)!;
    expect(h).toBeCloseTo(slope(d, 0), 9);
    expect(runTask(input(), { kind: 'vertical', azimuthDeg: 90 }).ground).toBeNull();
    expect(p.ground(10, 0)).toBeCloseTo(2, 9);
  });
  it('finds a narrow beam that meets a slope', () => {
    const inst = createInstallation({
      heightM: 40,
      mechanicalTiltDeg: -5,
      radiationAzimuthDeg: 0,
      antenna: createAntenna({ gainDbi: 25, horizontalPattern: lobe(4), verticalPattern: lobe(4) }),
      channels: [createChannel({ frequencyMHz: 900, powerW: 60 })],
    });
    const hill = grid((_x, y) => Math.max(0, 0.3 * y), 10, 81);
    const z = runTask({ ...input(hill), installations: [inst] }, { kind: 'zones' });
    const q = prepare([inst], DEFAULT_PROFILE, groundOf(hill));
    let best = 0;
    for (let y = 1; y < 300; y += 0.5) best = Math.max(best, ratioAt(q, 0, y, q.ground(0, y) + 2));
    expect(best).toBeGreaterThan(1);
    expect(z.groundMax.ratio).toBeGreaterThan(best * 0.98);
  });
  it('a building on a hill is closer to the antenna', () => {
    const inside = (h: number) =>
      runTask(input(grid((x) => (x > 0 ? h : 0))), { kind: 'buildings' }).items[0]!;
    expect(inside(4).exceedsFromM ?? 0).toBeLessThanOrEqual(inside(0).exceedsFromM ?? 0);
  });
});

describe('zone in three dimensions', () => {
  const { slabs } = runTask(input(), { kind: 'volume' });
  it('is stacked without gaps over all heights above the limit', () => {
    const h = runTask(input(), { kind: 'zones' }).hazardHeights!;
    expect(slabs.length).toBeGreaterThan(5);
    slabs.slice(1).forEach((s, i) => expect(s.fromM).toBeCloseTo(slabs[i]!.toM, 9));
    expect(slabs[0]!.fromM).toBeCloseTo(h.minM, 0);
    expect(slabs.at(-1)!.toM).toBeCloseTo(h.maxM, -1);
  });
  it('every slab equals the horizontal section in its middle', () => {
    const p = prepare(project.installations, DEFAULT_PROFILE);
    for (const s of slabs)
      expect(s.polygons).toEqual(horizontalSection(p, (s.fromM + s.toM) / 2, 1).polygons);
    const { x, y } = polarToXY(5, 120);
    expect(Number.isFinite(ratioAt(p, x, y, 30))).toBe(true);
  });
  it('is empty without a zone', () =>
    expect(runTask({ ...input(), installations: [] }, { kind: 'volume' }).slabs).toEqual([]));
});
