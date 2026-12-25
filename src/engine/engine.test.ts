import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { legacyCalculation, type LegacyAntenna, type LegacySets } from '../../tests/legacyOracle';
import { legacyAzimuthToTrue, legacyElevationToTrue, polarToXY, xyToPolar } from '../domain/angles';
import { createAntenna, createChannel, createInstallation } from '../domain/factory';
import { DEFAULT_PROFILE } from '../domain/norms';
import type { Installation } from '../domain/schema';
import {
  calculateZones,
  collectWarnings,
  columnMax,
  controlPointResult,
  defaultHeights,
  DEFAULT_DISTANCES,
  distanceHeightTable,
  EngineError,
  estimateDirectivityDbi,
  evaluatePoint,
  horizontalSection,
  intensitySeries,
  limitPolygons,
  mismatchEfficiency,
  nearZoneBoundaryM,
  outline,
  patternFactor,
  powerBudget,
  prepare,
  ratioAt,
  sampleGrid,
  searchBounds,
  verticalSection,
} from './index';

const P = DEFAULT_PROFILE;
const prep = (...i: Installation[]) => prepare(i, P);
/** Smooth directional pattern: narrow in both planes, asymmetric so that mirroring is detected. */
const beam = (width: number, skew = 0) =>
  Array.from({ length: 360 }, (_, i) => {
    const d = i > 180 ? i - 360 : i;
    return Math.min(1, Math.max(0.01, Math.exp(-((d / width) ** 2)) * (1 - (skew * d) / 360)));
  });
const directional = (patch: Partial<Installation> = {}) =>
  createInstallation({
    antenna: createAntenna({
      gainDbi: 17,
      horizontalPattern: beam(40, 0.3),
      verticalPattern: beam(8, 0.2),
    }),
    heightM: 30,
    channels: [createChannel({ frequencyMHz: 950, powerW: 40 })],
    ...patch,
  });
/** Radius where an isotropic antenna with 10^k W reaches 10 uW/cm2. */
const isoRadius = (powerW: number, limitE2 = 37.7) => Math.sqrt((30 * powerW * 1.69) / limitE2);
const at = (d: number, az: number, z: number) => {
  const { x, y } = polarToXY(d, az);
  return [x, y, z] as const;
};

describe('power budget', () => {
  it('counts every loss once', () => {
    const b = powerBudget(
      createInstallation({
        antenna: createAntenna({ gainDbi: 10, vswr: 1.5 }),
        feederLossDbPerM: 0.05,
        feederLengthM: 40,
        combinerLossDb: 3,
        jumperCount: 2,
        jumperLossDb: 0.25,
        additionalLossDb: 0.5,
        channels: [
          createChannel({ powerW: 20 }),
          createChannel({ powerW: 30 }),
          createChannel({ powerW: 99, enabled: false }),
        ],
      }),
    );
    expect(b.lineLossDb).toBeCloseTo(6, 12);
    expect(b.antennaInputPowerW).toBeCloseTo(50 * 10 ** -0.6, 9);
    expect(b.efficiency).toBeCloseTo(10 ** -0.6 * 0.96, 12);
    expect(b.eirpW).toBeCloseTo(50 * 10 ** -0.6 * 0.96 * 10, 9);
    expect(b.totalLossDb).toBeCloseTo(6 - 10 * Math.log10(0.96), 12);
  });
  it('rejects an impossible VSWR', () => {
    expect(() => mismatchEfficiency(0.95)).toThrow(EngineError);
    expect(() => mismatchEfficiency(NaN)).toThrow(EngineError);
  });
  it('gives no power for a disabled antenna', () =>
    expect(powerBudget(createInstallation({ enabled: false })).eirpW).toBe(0));
});

describe('field of a point source', () => {
  it('matches the closed formula', () => {
    const p = prep(createInstallation({ heightM: 0, channels: [createChannel({ powerW: 100 })] }));
    const r = evaluatePoint(p, 30, 40, 0);
    expect(r.eVPerM).toBeCloseTo((Math.sqrt(3000) * 1.3) / 50, 12);
    expect(r.sUwPerCm2).toBeCloseTo(r.eVPerM ** 2 / 3.77, 12);
    expect(r.ratio).toBeCloseTo(r.sUwPerCm2 / 10, 12);
  });
  it.each([
    [0.03, 'generic', 25],
    [0.3, 'generic', 25],
    [0.31, 'generic', 15],
    [3, 'generic', 15],
    [3.1, 'generic', 10],
    [30, 'generic', 10],
    [30.1, 'generic', 3],
    [100, 'fm', 3],
    [300, 'generic', 3],
    [300.1, 'generic', Math.sqrt(37.7)],
    // The exception for television was abolished in 2007 (SanPiN 2.1.8/2.2.4.2302-07).
    [100, 'tvAnalog', 3],
    [200, 'tvDigital', 3],
  ] as const)('%s MHz %s has a ratio of 1 at %s V/m', (frequencyMHz, signalType, limit) => {
    const p = prep(
      createInstallation({
        heightM: 0,
        channels: [createChannel({ frequencyMHz, signalType, powerW: 100 })],
      }),
    );
    const r = evaluatePoint(p, (Math.sqrt(3000) * 1.3) / limit, 0, 0);
    expect(r.eVPerM).toBeCloseTo(limit, 9);
    expect(r.ratio).toBeCloseTo(1, 6);
  });
  it.each([0.02, 300001])('refuses %s MHz instead of ignoring it', (frequencyMHz) =>
    expect(() => prep(createInstallation({ channels: [createChannel({ frequencyMHz })] }))).toThrow(
      /frequencyOutOfRange/,
    ),
  );
  it('refuses broken patterns and infinite gain', () => {
    expect(() =>
      prep(createInstallation({ antenna: createAntenna({ horizontalPattern: [1, 2] }) })),
    ).toThrow(/invalidPattern/);
    expect(() =>
      prep(createInstallation({ antenna: createAntenna({ gainDbi: Infinity }) })),
    ).toThrow(/invalidNumber/);
  });
  it('disabling channel 2 leaves channel 1 on (Delphi defect H01)', () => {
    const c1 = createChannel({ powerW: 10 });
    const both = prep(
      createInstallation({ channels: [c1, createChannel({ powerW: 10, enabled: false })] }),
    );
    const one = prep(createInstallation({ channels: [c1] }));
    expect(ratioAt(both, 5, 5, 30)).toBe(ratioAt(one, 5, 5, 30));
    expect(ratioAt(one, 5, 5, 30)).toBeGreaterThan(0);
  });
  it('is finite at the antenna itself', () => {
    const p = prep(directional());
    expect(ratioAt(p, 0, 0, 30)).toBeGreaterThan(1e3);
    expect(Number.isFinite(ratioAt(p, 0, 0, 30))).toBe(true);
  });
  it('reports the contribution of every antenna, largest first', () => {
    const r = evaluatePoint(
      prep(directional(), directional({ radiationAzimuthDeg: 180 })),
      ...at(50, 180, 30),
    );
    expect(r.contributions).toHaveLength(2);
    expect(r.contributions[0]!.ratio).toBeGreaterThan(r.contributions[1]!.ratio);
    expect(r.contributions[0]!.ratio + r.contributions[1]!.ratio).toBeCloseTo(r.ratio, 12);
  });
  it('never falls when a channel is added', () =>
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 100, noNaN: true }),
        fc.double({ min: 31, max: 2000, noNaN: true }),
        (powerW, frequencyMHz) => {
          const base = directional();
          const more = {
            ...base,
            channels: [...base.channels, createChannel({ powerW, frequencyMHz })],
          };
          expect(ratioAt(prep(more), 20, 30, 25)).toBeGreaterThan(ratioAt(prep(base), 20, 30, 25));
        },
      ),
    ));
});

describe('geometry', () => {
  it('points the main beam at the radiation azimuth', () => {
    const p = prep(directional({ radiationAzimuthDeg: 120 }));
    const values = Array.from({ length: 36 }, (_, i) => ratioAt(p, ...at(60, i * 10, 30)));
    expect(values.indexOf(Math.max(...values))).toBe(12);
  });
  it('down-tilt makes the beam hit the ground at h / tan(tilt)', () => {
    const p = prep(
      directional({
        mechanicalTiltDeg: -10,
        antenna: createAntenna({ horizontalPattern: beam(40), verticalPattern: beam(8) }),
      }),
    );
    const d = 30 / Math.tan((10 * Math.PI) / 180);
    const s = p.sources[0]!;
    expect(patternFactor(s, 0, d, 0) * (d * d + 900)).toBeCloseTo(1, 9);
  });
  it('rotating the site rotates the field', () =>
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: -40, max: 40 }),
        (turn, az, tilt) => {
          const make = (k: number) =>
            prep(
              directional({
                distanceM: 5,
                positionAzimuthDeg: (40 + k) % 360,
                radiationAzimuthDeg: (100 + k) % 360,
                mechanicalTiltDeg: tilt,
              }),
            );
          const a = ratioAt(make(0), ...at(70, az, 12));
          expect(ratioAt(make(turn), ...at(70, az + turn, 12)) / a).toBeCloseTo(1, 6);
        },
      ),
    ));
});

describe('comparison with the Delphi formula', () => {
  const mirror = (t: number[]) => t.map((_, i) => t[(360 - i) % 360]!);
  const conventions: LegacySets[] = [];
  for (const DHA of [0, 1] as const)
    for (const CHU of [0, 1, 2, 3]) conventions.push({ DHA, CHU, DVA: 0, CVU: 0 });
  const legacy = (tilt: number): LegacyAntenna[] => [
    {
      distance: 4,
      antAngle: 35,
      radAngle: 120,
      placeAngle: tilt,
      height: 30,
      ampDb: 50,
      kpd: 0.7,
      Q: beam(40, 0.3),
      G: beam(8, 0.2),
      channels: [
        { state: true, frequency: 950, power: 40, modulation: 'GMSK' },
        { state: true, frequency: 101, power: 25, modulation: 'FM' },
      ],
    },
    {
      distance: 2,
      antAngle: 200,
      radAngle: 310,
      placeAngle: tilt,
      height: 24,
      ampDb: 12,
      kpd: 1,
      Q: beam(60),
      G: beam(20),
      channels: [{ state: true, frequency: 1.5, power: 500, modulation: 'AM' }],
    },
  ];
  const convert = (a: LegacyAntenna, s: LegacySets) => {
    const c = {
      azimuthZero: s.CHU,
      azimuthDirection: s.DHA,
      elevationZero: s.CVU,
      elevationDirection: s.DVA,
    } as Parameters<typeof legacyAzimuthToTrue>[1];
    return createInstallation({
      antenna: createAntenna({
        gainDbi: 10 * Math.log10(a.ampDb),
        horizontalPattern: mirror(a.Q),
        verticalPattern: a.G,
      }),
      distanceM: a.distance,
      positionAzimuthDeg: legacyAzimuthToTrue(a.antAngle, c),
      radiationAzimuthDeg: legacyAzimuthToTrue(a.radAngle, c),
      mechanicalTiltDeg: legacyElevationToTrue(a.placeAngle, c),
      heightM: a.height,
      additionalLossDb: -10 * Math.log10(a.kpd),
      channels: a.channels.map((ch) =>
        createChannel({ frequencyMHz: ch.frequency, powerW: ch.power }),
      ),
    });
  };
  const points = [
    [40, 10, 2],
    [-35, 60, 28],
    [12, -80, 45],
    [-90, -20, 10],
    [3, 3, 31],
  ] as const;
  it.each(conventions)('equals Delphi without tilt for %o', (s) => {
    const p = prep(...legacy(0).map((a) => convert(a, s)));
    for (const [x, y, z] of points) {
      const old = legacyCalculation(legacy(0), s, x, y, z);
      const now = evaluatePoint(p, x, y, z);
      expect(now.ratio / old.epo.reduce((a, b) => a + b)).toBeCloseTo(1, 6);
      expect(now.eVPerM ** 2 / old.epp.reduce((a, b) => a + b)).toBeCloseTo(1, 6);
    }
  });
  it('equals Delphi on the beam axis with tilt', () => {
    const s: LegacySets = { DHA: 0, CHU: 1, DVA: 0, CVU: 0 };
    const [a] = legacy(-10);
    const p = prep(convert({ ...a!, distance: 0 }, s));
    const { x, y } = polarToXY(
      50,
      legacyAzimuthToTrue(120, {
        azimuthZero: 1,
        azimuthDirection: 0,
        elevationZero: 0,
        elevationDirection: 0,
      }),
    );
    const old = legacyCalculation([{ ...a!, distance: 0 }], s, x, y, 20);
    expect(ratioAt(p, x, y, 20) / old.epo.reduce((m, n) => m + n)).toBeCloseTo(1, 4);
  });
  it('differs from Delphi with tilt and clockwise azimuths (defect H04)', () => {
    const s: LegacySets = { DHA: 1, CHU: 0, DVA: 0, CVU: 0 };
    const p = prep(...legacy(-30).map((a) => convert(a, s)));
    const old = legacyCalculation(legacy(-30), s, 12, -30, 2).epo.reduce((a, b) => a + b);
    expect(Math.abs(ratioAt(p, 12, -30, 2) / old - 1)).toBeGreaterThan(0.05);
  });
  it('fixes the TV limit (defect H43)', () => {
    const tv = [
      {
        ...legacy(0)[0]!,
        channels: [{ state: true, frequency: 100, power: 40, modulation: '#TV' }],
      },
    ];
    const old = legacyCalculation(tv, { DHA: 0, CHU: 0, DVA: 0, CVU: 0 }, 40, 10, 2);
    const correct = old.epp[3]! / (21 * 100 ** -0.37) ** 2;
    expect(correct / old.epo[3]!).toBeCloseTo(912, 0);
  });
});

describe('bounds', () => {
  it('returns null when nothing radiates', () => {
    expect(searchBounds(prep())).toBeNull();
    expect(
      searchBounds(
        prep(
          createInstallation({ enabled: false }),
          createInstallation({ channels: [] }),
          createInstallation({ channels: [createChannel({ powerW: 0 })] }),
        ),
      ),
    ).toBeNull();
  });
  it('is exact for one isotropic antenna', () =>
    expect(
      searchBounds(prep(createInstallation({ channels: [createChannel({ powerW: 1000 })] })))!
        .radiusM,
    ).toBeCloseTo(isoRadius(1000), 6));
  it('contains every point above the limit', () => {
    const p = prep(
      directional({ distanceM: 20 }),
      directional({ radiationAzimuthDeg: 200, heightM: 12 }),
    );
    const b = searchBounds(p)!;
    fc.assert(
      fc.property(
        fc.double({ min: 1.0001, max: 4, noNaN: true }),
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: -90, max: 90 }),
        (k, az, el) => {
          const e = (el * Math.PI) / 180;
          const { x, y } = polarToXY(b.radiusM * k * Math.cos(e), az);
          expect(ratioAt(p, x, y, b.centreZ + b.radiusM * k * Math.sin(e))).toBeLessThan(1);
        },
      ),
    );
  });
  it('is fast for 50 antennas', () => {
    const p = prep(...Array.from({ length: 50 }, (_, i) => directional({ distanceM: i })));
    const t = performance.now();
    searchBounds(p);
    expect(performance.now() - t).toBeLessThan(10);
  });
});

describe('contours', () => {
  const box = { minX: -20, maxX: 20, minY: -20, maxY: 20 };
  const ringF = (x: number, y: number) => {
    const r = Math.hypot(x, y);
    return r < 15 && r > 5 ? 2 : 0;
  };
  it('keeps holes', () => {
    const polys = limitPolygons(ringF, sampleGrid(ringF, box, 1));
    expect(polys).toHaveLength(1);
    expect(polys[0]).toHaveLength(2);
    for (const [x, y] of polys[0]![1]!) expect(Math.hypot(x, y)).toBeCloseTo(5, 3);
  });
  it('resolves saddle cells both ways', () => {
    const diagonal = (centre: number) => (x: number, y: number) =>
      Math.abs(x) < 0.2 && Math.abs(y) < 0.2 ? centre : x * y > 0 ? 2 : 0;
    const b = { minX: -1.5, maxX: 1.5, minY: -1.5, maxY: 1.5 };
    expect(limitPolygons(diagonal(2), sampleGrid(diagonal(2), b, 1))).toHaveLength(1);
    expect(limitPolygons(diagonal(0), sampleGrid(diagonal(0), b, 1))).toHaveLength(2);
  });
  it('finds a zone smaller than the coarse grid', () => {
    const spot = (x: number, y: number) =>
      2 * Math.exp(-((x - 3.33) ** 2 + (y - 7.77) ** 2) / 0.01) +
      1e-3 / (1 + Math.hypot(x - 3.33, y - 7.77));
    const o = outline(spot, box, 0.05);
    expect(o.max).toBeGreaterThan(1.5);
    expect(o.polygons).toHaveLength(1);
  });
});

describe('sections', () => {
  const iso = prep(
    createInstallation({ heightM: 30, channels: [createChannel({ powerW: 1000 })] }),
  );
  const R = isoRadius(1000);
  it('outlines the exact circle', () => {
    const [poly] = horizontalSection(iso, 30, 0.5).polygons;
    expect(poly).toHaveLength(1);
    for (const [x, y] of poly![0]!) expect(Math.hypot(x, y)).toBeCloseTo(R, 3);
  });
  it('is empty outside the zone', () => {
    expect(horizontalSection(iso, 30 + R + 1, 1).polygons).toEqual([]);
    expect(horizontalSection(prep(), 30, 1).polygons).toEqual([]);
    expect(verticalSection(prep(), 0, 1).polygons).toEqual([]);
  });
  it('agrees between horizontal and vertical', () => {
    const p = prep(directional({ radiationAzimuthDeg: 60, mechanicalTiltDeg: -5 }));
    const far = Math.max(
      ...verticalSection(p, 60, 0.5).polygons.flatMap((g) => g[0]!.map(([x]) => x)),
    );
    const z = columnMax(p, ...(at(far, 60, 0).slice(0, 2) as [number, number]), 0).z;
    const inPlane = Math.max(
      ...horizontalSection(p, z, 0.5).polygons.flatMap((g) =>
        g[0]!.map(([x, y]) => Math.hypot(x, y)),
      ),
    );
    expect(Math.abs(inPlane - far)).toBeLessThan(1);
  });
  it('does not continue below ground', () => {
    const low = prep(
      createInstallation({ heightM: 3, channels: [createChannel({ powerW: 1000 })] }),
    );
    const ys = verticalSection(low, 0, 0.5).polygons.flatMap((g) => g[0]!.map(([, y]) => y));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
  });
});

describe('zones', () => {
  it('reports no zones without radiation', () => {
    const progress: number[] = [];
    const z = calculateZones(prep(), 1, (v) => progress.push(v));
    expect(z.protectionZone.exists || z.restrictionZone.exists).toBe(false);
    expect(z.hazardHeights).toBeNull();
    expect(progress).toEqual([1]);
  });
  it('matches the sphere of an isotropic antenna', () => {
    const progress: number[] = [];
    const R = isoRadius(1000);
    const z = calculateZones(
      prep(createInstallation({ heightM: 30, channels: [createChannel({ powerW: 1000 })] })),
      0.5,
      (v) => progress.push(v),
    );
    expect(z.protectionZone.exists).toBe(true);
    expect(z.protectionZone.maxDistanceM).toBeCloseTo(Math.sqrt(R ** 2 - 28 ** 2), 2);
    expect(z.restrictionZone.maxDistanceM).toBeCloseTo(R, 2);
    expect(z.hazardHeights!.minM).toBe(0);
    expect(z.hazardHeights!.maxM).toBeGreaterThanOrEqual(30 + R);
    expect(Math.abs(z.hazardHeights!.maxM - (30 + R))).toBeLessThan(0.6);
    expect(z.groundMax.sUwPerCm2).toBeCloseTo((30000 * 1.69) / 28 ** 2 / 3.77, 6);
    expect(progress.at(-1)).toBeCloseTo(1, 9);
    expect(progress.every((v, i) => i === 0 || v >= progress[i - 1]!)).toBe(true);
  });
  it('has a restriction zone but no protection zone for a high antenna', () => {
    const z = calculateZones(prep(directional({ radiationAzimuthDeg: 120 })), 1);
    expect(z.protectionZone.exists).toBe(false);
    expect(z.protectionZone.polygons).toEqual([]);
    expect(z.groundMax.ratio).toBeLessThan(1);
    expect(z.restrictionZone.exists).toBe(true);
    expect(Math.abs(z.restrictionZone.maxAzimuthDeg - 120)).toBeLessThan(5);
    expect(z.hazardHeights!.minM).toBeGreaterThan(2);
    expect(z.restrictionZone.maxHeightM).toBeCloseTo(30, 0);
  });
  it('column maximum agrees with a dense scan', () => {
    const p = prep(
      directional({ mechanicalTiltDeg: -6 }),
      directional({ heightM: 24, radiationAzimuthDeg: 40, distanceM: 3 }),
    );
    fc.assert(
      fc.property(fc.integer({ min: 5, max: 90 }), fc.integer({ min: 0, max: 359 }), (d, az) => {
        const { x, y } = polarToXY(d, az);
        let dense = 0;
        for (let z = 2; z < 120; z += 0.1) dense = Math.max(dense, ratioAt(p, x, y, z));
        expect(columnMax(p, x, y, 2).ratio / dense).toBeGreaterThan(0.99);
      }),
      { numRuns: 40 },
    );
  });
});

describe('series and tables', () => {
  const p = prep(
    directional({
      channels: [createChannel({ frequencyMHz: 100 }), createChannel({ frequencyMHz: 900 })],
    }),
  );
  it('returns only bands in use and matches point values', () => {
    const s = intensitySeries(p, 0, [2, 30], 100, 10);
    expect(s.map((v) => `${v.bandId}${v.heightM}${v.unit}`)).toEqual([
      'vhf2V/m',
      'uhf2uW/cm2',
      'vhf30V/m',
      'uhf30uW/cm2',
    ]);
    expect(s[3]!.values[4]).toBeCloseTo(evaluatePoint(p, 0, 50, 30).bands[4]!.sUwPerCm2, 12);
  });
  it('has the Delphi rows and columns', () => {
    expect(DEFAULT_DISTANCES).toHaveLength(20 + 8 + 5 + 12);
    expect(DEFAULT_DISTANCES.at(-1)).toBe(500);
    expect(defaultHeights([10, 11.5])).toEqual([2, 3, 6, 9, 10, 11.5]);
    expect(defaultHeights([])).toEqual([2]);
  });
  it('table and control point agree at the same place (defects H02, H03)', () => {
    const q = prep(directional({ radiationAzimuthDeg: 120 }));
    const t = distanceHeightTable(q, 120, [60], [30]);
    const cp = controlPointResult(q, {
      id: 'a',
      description: '',
      distanceM: 60,
      azimuthDeg: 120,
      heightM: 30,
      measuredUwPerCm2: null,
      instrument: '',
      measuredOn: '',
      uncertaintyPercent: null,
    });
    expect(t.rows[0]![0]!.ratio).toBeCloseTo(cp.ratio, 12);
    expect(cp.ratio).toBeGreaterThan(
      100 *
        controlPointResult(q, {
          id: 'b',
          description: '',
          distanceM: 60,
          azimuthDeg: 240,
          heightM: 30,
          measuredUwPerCm2: null,
          instrument: '',
          measuredOn: '',
          uncertaintyPercent: null,
        }).ratio,
    );
  });
});

describe('warnings', () => {
  it('estimates directivity', () => {
    expect(estimateDirectivityDbi(createAntenna())).toBeCloseTo(0, 1);
    expect(nearZoneBoundaryM(1.16, 1800)).toBeCloseTo(25.25, 1);
  });
  it('reports every doubtful input', () => {
    const inst = directional({
      antenna: createAntenna({
        gainDbi: 47,
        type: 'parabolic',
        largestDimensionM: 2,
        horizontalPattern: beam(40),
        verticalPattern: beam(8),
        provenance: { status: 'unconfirmed', source: '', url: '', revision: '', accessedOn: '' },
      }),
      channels: [createChannel({ frequencyMHz: 6000 })],
    });
    const codes = collectWarnings(
      [inst, createInstallation({ enabled: false })],
      [
        {
          id: '1',
          description: '',
          distanceM: 20,
          azimuthDeg: 0,
          heightM: 30,
          measuredUwPerCm2: null,
          instrument: '',
          measuredOn: '',
          uncertaintyPercent: null,
        },
        {
          id: '2',
          description: '',
          distanceM: 900,
          azimuthDeg: 0,
          heightM: 30,
          measuredUwPerCm2: null,
          instrument: '',
          measuredOn: '',
          uncertaintyPercent: null,
        },
      ],
      DEFAULT_PROFILE,
    ).map((w) => w.code);
    expect(codes).toEqual([
      'gainMismatch',
      'unconfirmedAntenna',
      'apertureAntenna',
      'frequencyOutsideMethod',
      'nearZonePoint',
    ]);
  });
  it('is silent for good data', () =>
    expect(collectWarnings([createInstallation()], [], DEFAULT_PROFILE)).toEqual([]));
});

it('angles round-trip', () =>
  fc.assert(
    fc.property(
      fc.double({ min: 0.1, max: 1e4, noNaN: true }),
      fc.double({ min: 0, max: 359.9, noNaN: true }),
      (d, a) => {
        const { x, y } = polarToXY(d, a);
        const r = xyToPolar(x, y);
        expect(r.distanceM).toBeCloseTo(d, 6);
        expect(Math.abs(((r.azimuthDeg - a + 540) % 360) - 180)).toBeLessThan(1e-6);
      },
    ),
  ));
