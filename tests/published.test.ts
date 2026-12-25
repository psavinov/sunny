import { describe, expect, it } from 'vitest';
import {
  createAntenna,
  createChannel,
  createControlPoint,
  createInstallation,
} from '../src/domain/factory';
import { DEFAULT_PROFILE, getProfile, type NormProfile } from '../src/domain/norms';
import type { Installation } from '../src/domain/schema';
import {
  axisLevelDb,
  buildingResult,
  dishDensity,
  dishRegion,
  envelopeDb,
  evaluatePoint,
  nearFieldCorrection,
  nearZoneBoundaryM,
  prepare,
  ratioAt,
  runTask,
  searchBounds,
} from '../src/engine';
import { lobe } from './fixtures';
import published from './fixtures/published-examples.json';

const all = (v: number) => Array.from({ length: 360 }, () => v);
const { nearZone: near, yagi, dishes, dishAxis, fcc } = published;
const s = (installation: Installation, profile: NormProfile, x: number, z: number) =>
  evaluatePoint(prepare([installation], profile), x, 0, z);

describe('printed examples of the guidelines', () => {
  it(near.source, () => {
    const inst = createInstallation({
      heightM: 10,
      antenna: createAntenna({
        type: 'panel',
        gainDbi: 10 * Math.log10(near.directivity),
        largestDimensionM: near.largestDimensionM,
        horizontalPattern: all(1),
        // The field pattern is given only for this direction.
        verticalPattern: all(near.fieldPattern),
      }),
      channels: [createChannel({ frequencyMHz: near.frequencyMHz, powerW: near.powerW })],
    });
    const profile = { ...DEFAULT_PROFILE, fieldFactorK: near.groundFactor };
    const r = s(inst, profile, near.distanceM, 10 - near.belowM);
    expect(nearZoneBoundaryM(near.largestDimensionM, near.frequencyMHz)).toBeCloseTo(12.62, 1);
    expect(nearFieldCorrection(near.alpha)).toBeCloseTo(near.correction, 1);
    expect(r.eVPerM / near.eVPerM).toBeCloseTo(1, 1.7);
    expect(Math.abs(r.sUwPerCm2 / near.sUwPerCm2 - 1)).toBeLessThan(0.015);
  });
  it(yagi.source, () => {
    const inst = createInstallation({
      heightM: 10,
      antenna: createAntenna({
        gainDbi: 10 * Math.log10(yagi.directivity),
        horizontalPattern: all(yagi.patternH),
        verticalPattern: all(yagi.patternV),
      }),
      channels: [createChannel({ frequencyMHz: 170, powerW: yagi.powerW })],
    });
    const profile = { ...DEFAULT_PROFILE, fieldFactorK: yagi.groundFactor };
    expect(s(inst, profile, yagi.distanceM, 10).eVPerM).toBeCloseTo(yagi.eVPerM, 0);
  });
  it.each(dishes)('$source', (d) => {
    expect(dishRegion(d)).toBe(d.region);
    expect(Math.abs(dishDensity(d)! / d.sUwPerCm2 - 1)).toBeLessThan(d.tolerance);
  });
  it(dishAxis.source, () => {
    expect(axisLevelDb(dishAxis.x)).toBeCloseTo(dishAxis.db, 2);
    expect(Math.abs(envelopeDb(dishAxis.u, dishAxis.x) - dishAxis.envelopeDb)).toBeLessThan(0.3);
  });
  it.each(fcc)('$source', (e) => {
    const inst = createInstallation({
      heightM: 10,
      antenna: createAntenna({
        gainDbi: 10 * Math.log10(1.64),
        horizontalPattern: all(1),
        verticalPattern: all(e.field),
      }),
      channels: [createChannel({ frequencyMHz: e.frequencyMHz, powerW: e.erpW })],
    });
    expect(
      s(inst, getProfile('fcc-population'), e.distanceM, 10).sUwPerCm2 / e.sUwPerCm2,
    ).toBeCloseTo(1, 2);
  });
});

describe('near zone correction', () => {
  const panel = (largestDimensionM: number | null, type: 'panel' | 'parabolic' = 'panel') =>
    createInstallation({
      heightM: 30,
      antenna: createAntenna({
        type,
        gainDbi: 17,
        largestDimensionM,
        horizontalPattern: lobe(40),
        verticalPattern: lobe(6),
      }),
      channels: [createChannel({ frequencyMHz: 900, powerW: 40 })],
    });
  it('only raises the level, less and less with distance, and ends at the border', () => {
    const values = [0, 0.9, 0.95, 1, 1.3, 1.7, 2.2, 2.5, 2.6, 9].map(nearFieldCorrection);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    expect(values[0]).toBe(2);
    expect(values.at(-1)).toBe(1);
    const [long, plain] = [panel(2), panel(null)];
    const ratio = (d: number) =>
      s(long, DEFAULT_PROFILE, d, 30).ratio / s(plain, DEFAULT_PROFILE, d, 30).ratio;
    expect(ratio(10)).toBeGreaterThan(1.1);
    expect(ratio(41)).toBeCloseTo(1, 2);
  });
  it('is left out for dishes and for limits without it', () => {
    const at = (i: Installation, p = DEFAULT_PROFILE) => s(i, p, 5, 30).ratio;
    expect(at(panel(2, 'parabolic'))).toBe(at(panel(null)));
    const fccLimits = getProfile('fcc-population');
    expect(at(panel(2), fccLimits)).toBe(at(panel(null), fccLimits));
  });
  it('the bounds still hold and buildings see the raised level', () => {
    const p = prepare([panel(2.6)], DEFAULT_PROFILE);
    const { radiusM, centreZ } = searchBounds(p)!;
    for (let k = 0; k < 400; k++) {
      const a = k * 0.7;
      const e = Math.sin(k * 1.3);
      const r = radiusM * 1.001;
      const [x, y] = [
        r * Math.cos(a) * Math.sqrt(1 - e * e),
        r * Math.sin(a) * Math.sqrt(1 - e * e),
      ];
      expect(ratioAt(p, x, y, centreZ + r * e)).toBeLessThan(1);
    }
    const outline: [number, number][] = [
      [-5, 8],
      [5, 8],
      [5, 12],
      [-5, 12],
    ];
    const inside = (i: Installation) =>
      buildingResult(
        prepare([i], DEFAULT_PROFILE),
        { id: 'b', heightM: 40, outlines: [outline] },
        1,
      ).inside!;
    expect(inside(panel(2.6))).toBeGreaterThan(inside(panel(null)) * 1.1);
  });
});

describe('dishes at control points', () => {
  const dish = createInstallation({
    heightM: 30,
    antenna: createAntenna({
      type: 'parabolic',
      gainDbi: 43,
      largestDimensionM: 2,
      horizontalPattern: lobe(2),
      verticalPattern: lobe(2),
    }),
    channels: [createChannel({ frequencyMHz: 7500, powerW: 10 })],
  });
  const run = (installations: Installation[], distanceM: number, heightM: number, azimuthDeg = 0) =>
    runTask(
      {
        installations,
        controlPoints: [createControlPoint({ distanceM, azimuthDeg, heightM })],
        profile: DEFAULT_PROFILE,
        accuracyM: 1,
      },
      { kind: 'points' },
    )[0]!.dishes;
  it('are calculated in front and refused behind', () => {
    const [front] = run([dish], 100, 28);
    expect(front!.sUwPerCm2).toBeGreaterThan(0);
    expect(run([dish], 100, 28, 180)).toEqual([{ installationId: dish.id, sUwPerCm2: null }]);
    expect(
      run([dish], 100, 28)[0]!.sUwPerCm2! / run([dish], 200, 28)[0]!.sUwPerCm2!,
    ).toBeGreaterThan(1);
  });
  it('need a diameter and a working channel', () => {
    const noSize = { ...dish, antenna: { ...dish.antenna, largestDimensionM: null } };
    expect(run([noSize, { ...dish, enabled: false }, { ...dish, channels: [] }], 100, 28)).toEqual(
      [],
    );
  });
  it('the level falls with the square of the distance far away', () => {
    const at = (distanceM: number) =>
      dishDensity({
        powerW: 1,
        diameterM: 1,
        wavelengthM: 0.04,
        gainDb: 38,
        distanceM,
        thetaDeg: 0,
      })!;
    expect(at(1000) / at(2000)).toBeCloseTo(4, 6);
  });
});
