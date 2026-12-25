import type { Point } from './contour';
import { ratioAt } from './field';
import type { Prepared } from './prepare';
import { columnMax } from './sections';

export interface BuildingInput {
  id: string;
  /** Outer outlines in metres from the centre of the site. */
  outlines: Point[][];
  /** Height of the roof above ground, null when unknown. */
  heightM: number | null;
}

export interface BuildingResult {
  id: string;
  heightM: number | null;
  /** The limit is exceeded at some height above the outline of the building. */
  inZone: boolean;
  /** Highest ratio from the ground to the roof. Attenuation by walls is not taken into account. */
  inside: number | null;
  /** Highest ratio from the roof to 2 m above it. */
  roof: number | null;
  /** Where the ratio is highest, up to 2 m above the roof, with the height above the ground there. Null when the height is unknown. */
  worst: { x: number; y: number; z: number } | null;
  /** Lowest height above the outline where the limit is exceeded, on the safe side. */
  exceedsFromM: number | null;
}

export interface BuildingsResult {
  items: BuildingResult[];
  /** Buildings have to be known up to this distance from the centre. */
  zoneRadiusM: number;
}

export type BuildingStatus = 'exceeds' | 'unknown' | 'within' | 'outside';

export function buildingStatus(b: BuildingResult): BuildingStatus {
  if (!b.inZone) return 'outside';
  if (b.inside === null || b.roof === null) return 'unknown';
  return b.inside >= 1 || b.roof >= 1 ? 'exceeds' : 'within';
}

/** A person on the roof, as at ground level. */
const PERSON_M = 2;

function contains(rings: Point[][], x: number, y: number): boolean {
  return rings.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

/** Points on the walls, a grid inside, and every antenna that stands on the building. */
function footprint(p: Prepared, rings: Point[][], accuracyM: number) {
  const points: Point[] = [];
  let step = accuracyM;
  for (const ring of rings) {
    const xs = ring.map((q) => q[0]);
    const ys = ring.map((q) => q[1]);
    const [minX, maxX, minY, maxY] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
    ];
    const grid = Math.max(accuracyM, Math.sqrt(((maxX - minX) * (maxY - minY)) / 250));
    step = Math.max(step, grid);
    ring.forEach(([x1, y1], i) => {
      const [x2, y2] = ring[(i + 1) % ring.length]!;
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / grid));
      for (let k = 0; k < n; k++) points.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n]);
    });
    for (let x = minX + grid / 2; x < maxX; x += grid)
      for (let y = minY + grid / 2; y < maxY; y += grid)
        if (contains([ring], x, y)) points.push([x, y]);
  }
  for (const s of p.sources) if (contains(rings, s.x, s.y)) points.push([s.x, s.y]);
  return { points, step };
}

export function buildingResult(p: Prepared, b: BuildingInput, accuracyM: number): BuildingResult {
  const none = { id: b.id, heightM: b.heightM, inside: null, roof: null };
  const outside = { ...none, inZone: false, worst: null, exceedsFromM: null };
  const { points, step } = footprint(p, b.outlines, accuracyM);
  if (points.length === 0 || p.sources.length === 0) return outside;
  // On a slope the cautious choice is the lowest ground for the entrance and the highest for the roof.
  const grounds = points.map(([x, y]) => p.ground(x, y));
  const floor = Math.min(...grounds);
  const base = Math.max(...grounds);
  const columns = points.map(([x, y]) => ({ x, y, ...columnMax(p, x, y, floor) }));

  // The strongest vertical line can lie between the points.
  let best = columns.reduce((a, c) => (c.ratio > a.ratio ? c : a));
  for (let d = step / 2; d > 0.05; d /= 2)
    for (const [dx, dy] of [
      [d, 0],
      [-d, 0],
      [0, d],
      [0, -d],
    ] as const) {
      const [x, y] = [best.x + dx, best.y + dy];
      if (!contains(b.outlines, x, y)) continue;
      const m = columnMax(p, x, y, floor);
      if (m.ratio > best.ratio) best = { x, y, ...m };
    }
  columns.push(best);
  if (best.ratio < 1) return outside;

  let low = Infinity;
  for (const c of columns) {
    if (c.ratio < 1) continue;
    let z = c.z;
    for (let k = floor; k < z && k < low; k += accuracyM) if (ratioAt(p, c.x, c.y, k) >= 1) z = k;
    while (z > floor && ratioAt(p, c.x, c.y, Math.max(floor, z - accuracyM)) >= 1)
      z = Math.max(floor, z - accuracyM);
    low = Math.min(low, z);
  }

  /** Highest ratio over the outline between two heights. */
  const highest = (from: number, to: number) => {
    let top = { ratio: 0, x: best.x, y: best.y, z: from };
    const test = (x: number, y: number, z: number) => {
      const ratio = ratioAt(p, x, y, z);
      if (ratio > top.ratio) top = { ratio, x, y, z };
    };
    const n = Math.max(1, Math.min(60, Math.ceil((to - from) / accuracyM)));
    for (const c of columns) {
      for (let k = 0; k <= n; k++) test(c.x, c.y, from + ((to - from) * k) / n);
      for (const z of [c.z, ...p.sources.map((s) => s.z)])
        if (z > from && z < to) test(c.x, c.y, z);
    }
    for (let d = Math.max(step, (to - from) / n) / 2; d > 0.05; d /= 2)
      for (const [dx, dy, dz] of [
        [d, 0, 0],
        [-d, 0, 0],
        [0, d, 0],
        [0, -d, 0],
        [0, 0, d],
        [0, 0, -d],
      ] as const) {
        const [x, y, z] = [top.x + dx, top.y + dy, top.z + dz];
        if (z >= from && z <= to && (dz !== 0 || contains(b.outlines, x, y))) test(x, y, z);
      }
    return top;
  };
  const exceedsFromM = Math.max(0, low - accuracyM - floor);
  if (b.heightM === null) return { ...none, inZone: true, worst: null, exceedsFromM };
  const inside = highest(floor, base + b.heightM);
  const roof = highest(base + b.heightM, base + b.heightM + PERSON_M);
  const { x, y, z } = roof.ratio > inside.ratio ? roof : inside;
  return {
    ...none,
    inZone: true,
    inside: inside.ratio,
    roof: roof.ratio,
    worst: { x, y, z: z - p.ground(x, y) },
    exceedsFromM,
  };
}
