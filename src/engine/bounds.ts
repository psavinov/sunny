import { nearGain } from './nearZone';
import type { Prepared } from './prepare';

export interface Bounds {
  /** Outside this sphere around (0, 0, centreZ) the ratio is always below 1. */
  radiusM: number;
  centreZ: number;
}

/** Guaranteed bounds from the strongest possible field of each antenna. Null: nothing can exceed. */
export function searchBounds(p: Prepared): Bounds | null {
  if (p.sources.length === 0) return null;
  const centreZ = p.sources.reduce((a, s) => a + s.z, 0) / p.sources.length;
  const items = p.sources.map((s) => ({
    coef: s.ratioCoef * (s.hMax * s.vMax) ** 2,
    near: s.near,
    d: Math.hypot(s.x, s.y, s.z - centreZ),
  }));
  const dMax = Math.max(...items.map((i) => i.d));
  const total = items.reduce((a, i) => a + i.coef, 0);
  if (total === 0) return null;
  let lo = dMax;
  let hi = dMax + Math.sqrt(total * nearGain(1, 0)) + 1e-9;
  const worst = (r: number) =>
    items.reduce((a, i) => a + (i.coef * nearGain(i.near, r - i.d)) / (r - i.d) ** 2, 0);
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (worst(mid) >= 1) lo = mid;
    else hi = mid;
  }
  return { radiusM: hi, centreZ };
}
