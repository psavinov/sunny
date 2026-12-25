import { nearGain } from './nearZone';
import { E2_PER_S, type Prepared, type Source } from './prepare';

/** Closer than this the far-field formula has no meaning; it also avoids division by zero. */
const MIN_R2 = 1e-4;
const RAD = 180 / Math.PI;

export function interpolate(table: Float64Array, deg: number): number {
  let d = deg % 360;
  if (d < 0) d += 360;
  const i = Math.floor(d);
  // A tiny negative angle can round up to exactly 360.
  if (i >= 360) return table[0]!;
  const a = table[i]!;
  return a + (table[i + 1]! - a) * (d - i);
}

/** F^2 / r^2, where F is the normalized field pattern towards the point. */
export function patternFactor(s: Source, x: number, y: number, z: number): number {
  const dx = x - s.x;
  const dy = y - s.y;
  const dz = z - s.z;
  const r2 = dx * dx + dy * dy + dz * dz;
  if (r2 < MIN_R2) return ((s.hMax * s.vMax) ** 2 / MIN_R2) * nearGain(s.near, 0);
  const ahead = dx * s.sinAz + dy * s.cosAz;
  const right = dx * s.cosAz - dy * s.sinAz;
  const forward = ahead * s.cosTilt + dz * s.sinTilt;
  const up = dz * s.cosTilt - ahead * s.sinTilt;
  const azimuth = Math.atan2(right, forward) * RAD;
  const elevation = Math.asin(Math.max(-1, Math.min(1, up / Math.sqrt(r2)))) * RAD;
  const f = interpolate(s.h, azimuth) * interpolate(s.v, elevation);
  return ((f * f) / r2) * (s.near === 0 ? 1 : nearGain(s.near, Math.sqrt(r2)));
}

/** Sum of shares of the limits. 1 or more means that the limit is exceeded. */
export function ratioAt(p: Prepared, x: number, y: number, z: number): number {
  let sum = 0;
  for (const s of p.sources) sum += s.ratioCoef * patternFactor(s, x, y, z);
  return sum;
}

export interface BandResult {
  bandId: string;
  eVPerM: number;
  sUwPerCm2: number;
  ratio: number;
}

export interface PointResult {
  ratio: number;
  eVPerM: number;
  sUwPerCm2: number;
  bands: BandResult[];
  contributions: { installationId: string; ratio: number }[];
}

export function evaluatePoint(p: Prepared, x: number, y: number, z: number): PointResult {
  const e2 = p.profile.bands.map(() => 0);
  const ratios = p.profile.bands.map(() => 0);
  const contributions = p.sources.map((s) => {
    const f = patternFactor(s, x, y, z);
    s.bandE2.forEach((c, i) => (e2[i]! += c * f));
    s.bandRatio.forEach((c, i) => (ratios[i]! += c * f));
    return { installationId: s.id, ratio: s.ratioCoef * f };
  });
  const total = e2.reduce((a, b) => a + b, 0);
  return {
    ratio: ratios.reduce((a, b) => a + b, 0),
    eVPerM: Math.sqrt(total),
    sUwPerCm2: total / E2_PER_S,
    bands: p.profile.bands.map((b, i) => ({
      bandId: b.id,
      eVPerM: Math.sqrt(e2[i]!),
      sUwPerCm2: e2[i]! / E2_PER_S,
      ratio: ratios[i]!,
    })),
    contributions: contributions.sort((a, b) => b.ratio - a.ratio),
  };
}
