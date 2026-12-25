import type { AntennaModel } from '../domain/schema';

const C = 299.792458;
/** Dishes and horns have their own method. */
export const APERTURE: ReadonlySet<AntennaModel['type']> = new Set([
  'parabolic',
  'offsetReflector',
  'horn',
  'hornParabolic',
  'periscopic',
]);

/** Border of the near zone, D² / (0.32 λ): MUK 4.3.3830-22, formula 14, and MUK 4.3.1677-03, formula 2.5. */
export const nearZoneBoundaryM = (largestDimensionM: number, frequencyMHz: number): number =>
  (largestDimensionM ** 2 * frequencyMHz) / (0.32 * C);

/**
 * Graph of the correction p for the field inside the near zone, against α = √(2λR) / D.
 * Read from the picture in the guideline, to about 0.01.
 */
const GRAPH: readonly (readonly [number, number])[] = [
  [0.9, 2],
  [0.945, 1.53],
  [1, 1.36],
  [1.05, 1.31],
  [1.1, 1.26],
  [1.15, 1.225],
  [1.2, 1.2],
  [1.25, 1.175],
  [1.35, 1.143],
  [1.45, 1.106],
  [1.55, 1.082],
  [1.65, 1.064],
  [1.75, 1.053],
  [1.85, 1.045],
  [1.95, 1.034],
  [2.05, 1.027],
  [2.15, 1.021],
  [2.25, 1.019],
  [2.35, 1.011],
  [2.45, 1.008],
  [2.55, 1.005],
  [2.6, 1],
];
/** Closer than this α the guideline has no data. The largest value of the graph is used there. */
export const MIN_ALPHA = GRAPH[0]![0];

export function nearFieldCorrection(alpha: number): number {
  if (alpha <= MIN_ALPHA) return GRAPH[0]![1];
  for (let i = 1; i < GRAPH.length; i++) {
    const [a, p] = GRAPH[i]!;
    if (alpha < a) {
      const [a0, p0] = GRAPH[i - 1]!;
      return p0 + ((p - p0) * (alpha - a0)) / (a - a0);
    }
  }
  return 1;
}

/** 2λ / D², so that α² = near · R. Zero when there is no correction. */
export function nearFactor(antenna: AntennaModel, frequencyMHz: number): number {
  const d = antenna.largestDimensionM;
  return d === null || APERTURE.has(antenna.type) ? 0 : (2 * C) / frequencyMHz / d ** 2;
}

const MAX_ALPHA2 = GRAPH.at(-1)![0] ** 2;
/** Correction for S and E². It only falls with distance. */
export function nearGain(near: number, distanceM: number): number {
  if (near === 0) return 1;
  const alpha2 = near * distanceM;
  return alpha2 >= MAX_ALPHA2 ? 1 : nearFieldCorrection(Math.sqrt(alpha2)) ** 2;
}
