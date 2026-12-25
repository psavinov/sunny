import { polarToXY } from '../domain/angles';
import { isPowerDensity } from '../domain/norms';
import type { ControlPoint } from '../domain/schema';
import { evaluatePoint, type PointResult } from './field';
import type { Prepared } from './prepare';

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Distances of the Delphi table: 1-20, 30-100, 120-200, 225-500 m. */
export const DEFAULT_DISTANCES = [
  ...range(1, 20, 1),
  ...range(30, 100, 10),
  ...range(120, 200, 20),
  ...range(225, 500, 25),
];

/** 2 m, then every 3 m up to the highest antenna, plus all antenna heights. */
export function defaultHeights(antennaHeights: number[]): number[] {
  const top = Math.max(2, ...antennaHeights);
  return [...new Set([2, ...range(3, top, 3), ...antennaHeights])].sort((a, b) => a - b);
}

export interface Series {
  bandId: string;
  heightM: number;
  unit: 'V/m' | 'uW/cm2';
  distancesM: number[];
  values: number[];
}

export function intensitySeries(
  p: Prepared,
  azimuthDeg: number,
  heightsM: number[],
  maxDistanceM: number,
  points = 200,
): Series[] {
  const distancesM = Array.from({ length: points }, (_, i) => (maxDistanceM * (i + 1)) / points);
  const active = p.profile.bands
    .map((b, i) => ({ b, i }))
    .filter(({ i }) => p.sources.some((s) => s.bandE2[i]! > 0));
  return heightsM.flatMap((heightM) => {
    const results = distancesM.map((d) => {
      const { x, y } = polarToXY(d, azimuthDeg);
      return evaluatePoint(p, x, y, p.ground(x, y) + heightM);
    });
    return active.map(({ b, i }): Series => {
      const isS = isPowerDensity(b.limit);
      return {
        bandId: b.id,
        heightM,
        unit: isS ? 'uW/cm2' : 'V/m',
        distancesM,
        values: results.map((r) => (isS ? r.bands[i]!.sUwPerCm2 : r.bands[i]!.eVPerM)),
      };
    });
  });
}

export interface DistanceHeightTable {
  azimuthDeg: number;
  distancesM: number[];
  heightsM: number[];
  /** rows[distance][height] */
  rows: { sUwPerCm2: number; ratio: number }[][];
}

export function distanceHeightTable(
  p: Prepared,
  azimuthDeg: number,
  distancesM: number[],
  heightsM: number[],
): DistanceHeightTable {
  return {
    azimuthDeg,
    distancesM,
    heightsM,
    rows: distancesM.map((d) => {
      const { x, y } = polarToXY(d, azimuthDeg);
      const ground = p.ground(x, y);
      return heightsM.map((h) => {
        const { sUwPerCm2, ratio } = evaluatePoint(p, x, y, ground + h);
        return { sUwPerCm2, ratio };
      });
    }),
  };
}

export function controlPointResult(p: Prepared, cp: ControlPoint): PointResult {
  const { x, y } = polarToXY(cp.distanceM, cp.azimuthDeg);
  return evaluatePoint(p, x, y, p.ground(x, y) + cp.heightM);
}
