import { DEG, polarToXY } from '../domain/angles';
import type { NormProfile } from '../domain/norms';
import type { ControlPoint, Installation } from '../domain/schema';
import { averagingOf, powerBudget } from './power';
import type { Ground } from './terrain';
import table from './dishTable.json';

/** Edge illumination of the reflector, -10 dB. */
const EDGE = 0.316;
/** Highest directivity of the feeder in the guideline. It is used because the opening angle is not known. */
const FEEDER_DB = 10;

export type DishRegion = 'beam' | 'column';
export interface DishInput {
  powerW: number;
  diameterM: number;
  wavelengthM: number;
  gainDb: number;
  distanceM: number;
  /** Angle from the axis of the dish. */
  thetaDeg: number;
  feederDb?: number;
}

/**
 * Level near the axis by distance, 20 lg(B(x) / x), with x in units of 2d² / λ (MUK 4.3.1167-02, 2.10).
 * The online copy of the formula contradicts its own graph and example. With the root and b2 = α + b0²c²
 * it gives 13.22 dB for x = 0.182, as printed in example 1, and -20 lg x far away.
 */
function formula(x: number): number {
  const c2 = (1 - EDGE) ** 2;
  const b0 = (8 * x) / Math.PI;
  const angle = Math.PI / (8 * x);
  const b1 = 1 + EDGE ** 2 + 2 * b0 ** 2 * c2;
  const b2 = EDGE + b0 ** 2 * c2;
  const inner = b1 - 2 * b0 * c2 * Math.sin(angle) - 2 * b2 * Math.cos(angle);
  return 20 * Math.log10(((2 * b0) / (x * (1 + EDGE))) * Math.sqrt(Math.max(0, inner)));
}
/** The last maximum. Closer to the dish the level swings below it, so the maximum is kept. */
const PEAK_X = 0.11681;
const PEAK_DB = formula(PEAK_X);
export const axisLevelDb = (x: number): number =>
  x <= PEAK_X ? PEAK_DB : x > 1 ? -20 * Math.log10(x) : formula(x);

/** Envelope of the pattern in dB, linear between the rows (u) and columns (x) of the guideline. */
export function envelopeDb(u: number, x: number): number {
  const { x: xs, rows } = table;
  const place = (list: number[], v: number): [number, number] => {
    if (v <= list[0]!) return [0, 0];
    for (let i = 1; i < list.length; i++)
      if (v <= list[i]!) return [i - 1, (v - list[i - 1]!) / (list[i]! - list[i - 1]!)];
    return [list.length - 2, 1];
  };
  const [i, s] = place(
    rows.map((r) => r[0]!),
    u,
  );
  const [j, w] = place(xs, x);
  const at = (row: number) => {
    const r = rows[row]!;
    return r[j + 1]! * (1 - w) + r[j + 2]! * w;
  };
  return at(i) * (1 - s) + at(i + 1) * s;
}

const times = (db: number) => 10 ** (db / 10);

/** Only where the guideline adds the main field and the feeder, and its examples can be repeated. */
export function dishRegion(d: DishInput): DishRegion | null {
  const z = d.distanceM * Math.cos(d.thetaDeg * DEG);
  const side = d.distanceM * Math.sin(d.thetaDeg * DEG);
  if (z > 2 * d.diameterM) return side <= 0.25 * z ? 'beam' : null;
  return z >= 0 && side < d.diameterM / 2 ? 'column' : null;
}

/** Power flux density in µW/cm² in front of a round dish. Null outside the supported regions. */
export function dishDensity(d: DishInput): number | null {
  if (!dishRegion(d)) return null;
  const { powerW: p, diameterM: a, wavelengthM: w, distanceM: r } = d;
  const u = ((Math.PI * a) / w) * Math.sin(d.thetaDeg * DEG);
  // Right in front of the dish the field does not fall towards the edge, as in example 3.
  const flat = (x: number) => x < table.x[0]! && dishRegion(d) === 'column';
  const main = (x: number) =>
    10 * Math.log10((p * w ** 2) / a ** 4) +
    d.gainDb +
    axisLevelDb(x) +
    (flat(x) ? 0 : envelopeDb(u, Math.min(1, x))) +
    3;
  const x = (r * w) / (2 * a ** 2);
  const edge = w / (4 * a);
  let mainDb = main(Math.max(x, edge));
  if (x < edge) {
    const surface = 10 * Math.log10((400 * p) / (Math.PI * a ** 2 * 0.65));
    mainDb += ((surface - mainDb) / edge) * (edge - x);
  }
  const feeder = times(
    10 * Math.log10(p / (4 * Math.PI * r ** 2)) + (d.feederDb ?? FEEDER_DB) + 10,
  );
  return times(mainDb) + feeder;
}

export interface DishResult {
  installationId: string;
  /** µW/cm² with the reflection from the ground, or null where the method cannot be used. */
  sUwPerCm2: number | null;
}

/** Level of every round dish at a control point, by the method for aperture antennas. */
export function dishResults(
  installations: readonly Installation[],
  profile: NormProfile,
  cp: ControlPoint,
  ground: Ground,
): DishResult[] {
  const { x, y } = polarToXY(cp.distanceM, cp.azimuthDeg);
  const level = ground(x, y);
  return installations.flatMap((i): DishResult[] => {
    const channels = i.channels.filter((c) => c.enabled && c.powerW > 0);
    const diameterM = i.antenna.largestDimensionM;
    if (!i.enabled || i.antenna.type !== 'parabolic' || diameterM === null || !channels.length)
      return [];
    const at = polarToXY(i.distanceM, i.positionAzimuthDeg);
    const [dx, dy] = [x - at.x, y - at.y];
    const [az, tilt] = [i.radiationAzimuthDeg * DEG, i.mechanicalTiltDeg * DEG];
    const { efficiency } = powerBudget(i);
    const density = (dz: number): number | null => {
      const distanceM = Math.max(0.01, Math.hypot(dx, dy, dz));
      const along = (dx * Math.sin(az) + dy * Math.cos(az)) * Math.cos(tilt) + dz * Math.sin(tilt);
      const thetaDeg = Math.acos(Math.max(-1, Math.min(1, along / distanceM))) / DEG;
      let sum = 0;
      for (const c of channels) {
        const s = dishDensity({
          powerW: c.powerW * averagingOf(c, profile) * efficiency,
          diameterM,
          wavelengthM: 299.792458 / c.frequencyMHz,
          gainDb: i.antenna.gainDbi,
          distanceM,
          thetaDeg,
        });
        if (s === null) return null;
        sum += s;
      }
      return sum;
    };
    const direct = density(level + cp.heightM - i.heightM);
    if (direct === null) return [{ installationId: i.id, sUwPerCm2: null }];
    // An ideal reflector: the powers are added (8.1). An unknown reflected part counts as the direct one.
    const reflected = density(level - cp.heightM - i.heightM) ?? direct;
    return [{ installationId: i.id, sUwPerCm2: direct + reflected }];
  });
}
