import { DEG, polarToXY } from '../domain/angles';
import { findBand, limitFor, type Limit, type NormProfile } from '../domain/norms';
import type { Installation } from '../domain/schema';
import { EngineError } from './errors';
import { nearFactor } from './nearZone';
import { averagingOf, powerBudget } from './power';
import { FLAT, type Ground } from './terrain';

/** S [uW/cm2] = E^2 / 3.77 for E in V/m. */
export const E2_PER_S = 3.77;
/** E / H of a plane wave, ohm. */
const WAVE_IMPEDANCE = 377;

export interface Source {
  id: string;
  x: number;
  y: number;
  z: number;
  sinAz: number;
  cosAz: number;
  sinTilt: number;
  cosTilt: number;
  tiltDeg: number;
  /** 361 values, the last repeats the first. */
  h: Float64Array;
  v: Float64Array;
  hMax: number;
  vMax: number;
  /** Elevations (deg, antenna frame) of the local maxima of the vertical pattern. */
  peaksDeg: number[];
  /** ratio = ratioCoef * F^2 / r^2. */
  ratioCoef: number;
  /** E^2 = bandE2[i] * F^2 / r^2 for band i of the profile. */
  bandE2: number[];
  bandRatio: number[];
  /** Near zone correction, see nearGain. */
  near: number;
}

export interface Prepared {
  sources: Source[];
  profile: NormProfile;
  /** All heights in the calculation are measured from the base of the site, where the ground is 0. */
  ground: Ground;
}

export function limitAsE2(limit: Limit, frequencyMHz: number): number {
  switch (limit.quantity) {
    case 'E':
      return limit.limitVPerM ** 2;
    case 'H':
      return (limit.limitAPerM * WAVE_IMPEDANCE) ** 2;
    case 'S':
      return limit.limitUwPerCm2 * E2_PER_S;
    case 'EPower':
      return (limit.a * frequencyMHz ** limit.b) ** 2;
    case 'SPower':
      return limit.a * frequencyMHz ** limit.b * E2_PER_S;
    case 'Sum': {
      const e = limit.electric.a * frequencyMHz ** limit.electric.b;
      const h = limit.magnetic.a * frequencyMHz ** limit.magnetic.b * WAVE_IMPEDANCE;
      return 1 / (1 / e ** 2 + 1 / h ** 2);
    }
  }
}

function closePattern(pattern: readonly number[], id: string): Float64Array {
  if (pattern.length !== 360 || pattern.some((v) => !(v >= 0 && v <= 1)))
    throw new EngineError('invalidPattern', { installation: id });
  const out = new Float64Array(361);
  out.set(pattern);
  out[360] = pattern[0]!;
  return out;
}

function forwardPeaks(v: Float64Array): number[] {
  const at = (deg: number) => v[(deg + 360) % 360]!;
  const max = v.reduce((a, b) => Math.max(a, b), 0);
  const peaks: number[] = [];
  for (let e = -90; e <= 90; e++) {
    const c = at(e);
    if (c < max * 0.02) continue;
    const left = e === -90 ? -1 : at(e - 1);
    const right = e === 90 ? -1 : at(e + 1);
    if (c >= left && c >= right && (c > left || c > right || e % 10 === 0)) peaks.push(e);
  }
  return peaks;
}

export function prepare(
  installations: readonly Installation[],
  profile: NormProfile,
  ground: Ground = FLAT,
): Prepared {
  const sources: Source[] = [];
  for (const inst of installations) {
    if (!inst.enabled) continue;
    const active = inst.channels.filter((c) => c.enabled);
    if (active.length === 0) continue;
    const budget = powerBudget(inst);
    const bandE2 = profile.bands.map(() => 0);
    const bandRatio = profile.bands.map(() => 0);
    for (const c of active) {
      const band = findBand(profile, c.frequencyMHz);
      if (!band)
        throw new EngineError('frequencyOutOfRange', {
          installation: inst.antenna.name,
          frequencyMHz: c.frequencyMHz,
        });
      const i = profile.bands.indexOf(band);
      const e2 =
        30 *
        c.powerW *
        averagingOf(c, profile) *
        budget.gainLinear *
        budget.efficiency *
        profile.fieldFactorK ** 2;
      bandE2[i]! += e2;
      bandRatio[i]! += e2 / limitAsE2(limitFor(band, c.signalType), c.frequencyMHz);
    }
    const ratioCoef = bandRatio.reduce((a, b) => a + b, 0);
    if (!Number.isFinite(ratioCoef))
      throw new EngineError('invalidNumber', { installation: inst.antenna.name });
    if (ratioCoef === 0) continue;
    const h = closePattern(inst.antenna.horizontalPattern, inst.antenna.name);
    const v = closePattern(inst.antenna.verticalPattern, inst.antenna.name);
    const pos = polarToXY(inst.distanceM, inst.positionAzimuthDeg);
    const az = inst.radiationAzimuthDeg * DEG;
    const tilt = inst.mechanicalTiltDeg * DEG;
    sources.push({
      id: inst.id,
      x: pos.x,
      y: pos.y,
      z: inst.heightM,
      sinAz: Math.sin(az),
      cosAz: Math.cos(az),
      sinTilt: Math.sin(tilt),
      cosTilt: Math.cos(tilt),
      tiltDeg: inst.mechanicalTiltDeg,
      h,
      v,
      hMax: h.reduce((a, b) => Math.max(a, b), 0),
      vMax: v.reduce((a, b) => Math.max(a, b), 0),
      peaksDeg: forwardPeaks(v),
      ratioCoef,
      bandE2,
      bandRatio,
      near: profile.nearZoneCorrection
        ? nearFactor(inst.antenna, Math.max(...active.map((c) => c.frequencyMHz)))
        : 0,
    });
  }
  return { sources, profile, ground };
}
