import { DEG, polarToXY, xyToPolar } from '../domain/angles';
import { searchBounds, type Bounds } from './bounds';
import {
  outline,
  type Box,
  type Outline,
  type Point,
  type Polygon,
  type Progress,
} from './contour';
import { ratioAt } from './field';
import { nearGain } from './nearZone';
import type { Prepared, Source } from './prepare';

const empty = (): Outline => ({ polygons: [], stepM: 0, max: 0, maxAt: [0, 0] });

function square(b: Bounds): Box {
  const r = b.radiusM;
  return { minX: -r, maxX: r, minY: -r, maxY: r };
}

/** Points along the main beam of each antenna, so that narrow beams are not missed. `z` is the height of the plane or ground. */
function beamSeeds(p: Prepared, z: ((x: number, y: number) => number) | null): Point[] {
  const seeds: Point[] = p.sources.map((s) => [s.x, s.y]);
  for (const s of p.sources) {
    const far = Math.sqrt(s.ratioCoef) * s.hMax * s.vMax;
    const reach = far * Math.sqrt(nearGain(s.near, far));
    const h0 = s.h.indexOf(s.hMax) * DEG;
    const sin = s.sinAz * Math.cos(h0) + s.cosAz * Math.sin(h0);
    const cos = s.cosAz * Math.cos(h0) - s.sinAz * Math.sin(h0);
    const distances = [0.05, 0.1, 0.2, 0.35, 0.5, 0.7, 0.9, 0.99].map((k) => k * reach);
    if (z !== null)
      for (const e of s.peaksDeg) {
        const slope = Math.tan((e + s.tiltDeg) * DEG);
        let d = (z(s.x, s.y) - s.z) / slope;
        // On uneven ground the beam meets it somewhere else.
        for (let k = 0; k < 4 && d > 0 && d < reach; k++)
          d = (z(s.x + d * sin, s.y + d * cos) - s.z) / slope;
        if (Number.isFinite(d) && d > 0 && d < reach) distances.push(d);
      }
    for (const d of distances) seeds.push([s.x + d * sin, s.y + d * cos]);
  }
  return seeds;
}

export function horizontalSection(
  p: Prepared,
  heightM: number,
  accuracyM: number,
  onProgress?: Progress,
): Outline {
  const b = searchBounds(p);
  if (!b) return empty();
  return outline(
    (x, y) => ratioAt(p, x, y, heightM),
    square(b),
    accuracyM,
    beamSeeds(p, () => heightM),
    onProgress,
  );
}

/** Height of the ground along the azimuth, as [distance, height]. */
export function groundLine(p: Prepared, azimuthDeg: number, reachM: number): Point[] {
  const sin = Math.sin(azimuthDeg * DEG);
  const cos = Math.cos(azimuthDeg * DEG);
  return Array.from({ length: 201 }, (_, i): Point => {
    const d = reachM * (i / 100 - 1);
    return [d, p.ground(d * sin, d * cos)];
  });
}

/** X of the result is the distance along the azimuth (negative is behind), Y is the height. */
export function verticalSection(
  p: Prepared,
  azimuthDeg: number,
  accuracyM: number,
  onProgress?: Progress,
): Outline {
  const b = searchBounds(p);
  if (!b) return empty();
  const sin = Math.sin(azimuthDeg * DEG);
  const cos = Math.cos(azimuthDeg * DEG);
  const ground = (d: number) => p.ground(d * sin, d * cos);
  const lowest = Math.min(...groundLine(p, azimuthDeg, b.radiusM).map((q) => q[1]));
  const box = {
    minX: -b.radiusM,
    maxX: b.radiusM,
    minY: Math.max(lowest, b.centreZ - b.radiusM),
    maxY: b.centreZ + b.radiusM,
  };
  const seeds: Point[] = p.sources.map((s) => [s.x * sin + s.y * cos, s.z]);
  return outline(
    (d, z) => (z < ground(d) ? 0 : ratioAt(p, d * sin, d * cos, z)),
    box,
    accuracyM,
    seeds,
    onProgress,
  );
}

export interface Zone {
  exists: boolean;
  polygons: Polygon[];
  /** Farthest point of the zone from the centre of the site. */
  maxDistanceM: number;
  maxAzimuthDeg: number;
  /** Height of the highest level at that point, above the ground there. */
  maxHeightM: number;
  stepM: number;
}

export interface ZonesResult {
  /** SZZ: the limit is exceeded at 2 m above ground. */
  protectionZone: Zone;
  /** ZOZ: the limit is exceeded somewhere above 2 m. */
  restrictionZone: Zone;
  /** Heights above the base of the site where the limit is exceeded, or null. */
  hazardHeights: { minM: number; maxM: number } | null;
  groundMax: { ratio: number; sUwPerCm2: number; eVPerM: number; x: number; y: number };
}

function toZone(o: Outline, heightAt: (x: number, y: number) => number): Zone {
  let best = { distanceM: 0, azimuthDeg: 0 };
  for (const poly of o.polygons)
    for (const [x, y] of poly[0]!) {
      const pol = xyToPolar(x, y);
      if (pol.distanceM > best.distanceM) best = pol;
    }
  const at = polarToXY(best.distanceM, best.azimuthDeg);
  return {
    exists: o.max >= 1,
    polygons: o.polygons,
    maxDistanceM: best.distanceM,
    maxAzimuthDeg: best.azimuthDeg,
    maxHeightM: heightAt(at.x, at.y),
    stepM: o.stepM,
  };
}

/** Upper bound of the ratio in the vertical line through (x, y). */
function columnBound(sources: Source[], x: number, y: number): number {
  let sum = 0;
  for (const s of sources) {
    const d2 = Math.max(1e-4, (x - s.x) ** 2 + (y - s.y) ** 2);
    sum += (s.ratioCoef * (s.hMax * s.vMax) ** 2 * nearGain(s.near, Math.sqrt(d2))) / d2;
  }
  return sum;
}

/** Highest ratio over all heights above `zMin`, with the height where it occurs. */
export function columnMax(
  p: Prepared,
  x: number,
  y: number,
  zMin: number,
  stopAtLimit = false,
): { ratio: number; z: number } {
  let ratio = 0;
  let z = zMin;
  const test = (candidate: number) => {
    if (candidate < zMin) return;
    const r = ratioAt(p, x, y, candidate);
    if (r > ratio) {
      ratio = r;
      z = candidate;
    }
  };
  test(zMin);
  let nearest = Infinity;
  for (const s of p.sources) {
    if (stopAtLimit && ratio >= 1) return { ratio, z };
    test(s.z);
    const dx = x - s.x;
    const dy = y - s.y;
    const d = Math.hypot(dx, dy);
    nearest = Math.min(nearest, d);
    // The tilt changes the elevation by this much towards the point.
    const towards = d > 0 ? (dx * s.sinAz + dy * s.cosAz) / d : 0;
    const shift = Math.atan(Math.tan(s.tiltDeg * DEG) * towards) / DEG;
    for (const e of s.peaksDeg) {
      const el = e + shift;
      if (Math.abs(el) < 89.5) test(s.z + d * Math.tan(el * DEG));
      if (stopAtLimit && ratio >= 1) return { ratio, z };
    }
  }
  for (
    let step = Math.max(0.5, nearest * 0.04);
    step > Math.max(0.05, nearest * 0.002);
    step /= 2
  ) {
    for (let k = 0; k < 8; k++) {
      const before = z;
      test(z + step);
      test(z - step);
      if (z === before) break;
      if (stopAtLimit && ratio >= 1) return { ratio, z };
    }
  }
  return { ratio, z };
}

export function calculateZones(p: Prepared, accuracyM: number, onProgress?: Progress): ZonesResult {
  const level = p.profile.groundLevelHeightM;
  const ground = (x: number, y: number) => p.ground(x, y) + level;
  const b = searchBounds(p);
  if (!b) {
    onProgress?.(1);
    return {
      protectionZone: toZone(empty(), () => level),
      restrictionZone: toZone(empty(), () => level),
      hazardHeights: null,
      groundMax: { ratio: 0, sUwPerCm2: 0, eVPerM: 0, x: 0, y: 0 },
    };
  }
  const atGround = outline(
    (x, y) => ratioAt(p, x, y, ground(x, y)),
    square(b),
    accuracyM,
    beamSeeds(p, ground),
    (v) => onProgress?.(v * 0.3),
  );
  let low = Infinity;
  let high = -Infinity;
  let lowest = 0;
  const above = outline(
    (x, y) => {
      const bound = columnBound(p.sources, x, y);
      if (bound < 1) return bound;
      const best = columnMax(p, x, y, ground(x, y), true);
      if (best.ratio >= 1) {
        low = Math.min(low, best.z);
        high = Math.max(high, best.z);
        const floor = p.ground(x, y);
        lowest = Math.min(lowest, floor);
        while (low > floor && ratioAt(p, x, y, Math.max(floor, low - accuracyM)) >= 1)
          low = Math.max(floor, low - accuracyM);
        while (ratioAt(p, x, y, high + accuracyM) >= 1) high += accuracyM;
      }
      return best.ratio;
    },
    square(b),
    accuracyM,
    beamSeeds(p, null),
    (v) => onProgress?.(0.3 + v * 0.7),
  );
  const [x, y] = atGround.maxAt;
  let e2 = 0;
  for (const s of p.sources) {
    const f = ratioAt({ ...p, sources: [s] }, x, y, ground(x, y)) / s.ratioCoef;
    e2 += s.bandE2.reduce((a, c) => a + c, 0) * f;
  }
  return {
    protectionZone: toZone(atGround, () => level),
    restrictionZone: toZone(above, (x, y) => columnMax(p, x, y, ground(x, y)).z - p.ground(x, y)),
    // The edges are known to one accuracy step; they are reported on the safe side.
    hazardHeights:
      high >= low ? { minM: Math.max(lowest, low - accuracyM), maxM: high + accuracyM } : null,
    groundMax: { ratio: atGround.max, sUwPerCm2: e2 / 3.77, eVPerM: Math.sqrt(e2), x, y },
  };
}
