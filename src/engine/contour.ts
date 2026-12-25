export type Point = [number, number];
/** The first ring is the outline (counter-clockwise), the others are holes (clockwise). */
export type Polygon = Point[][];

export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface Grid {
  box: Box;
  nx: number;
  ny: number;
  /** Row by row, (nx + 1) * (ny + 1) samples. */
  values: Float64Array;
  max: number;
  maxAt: Point;
}

export type Field = (x: number, y: number) => number;
export type Progress = (fraction: number) => void;

export function sampleGrid(f: Field, box: Box, step: number, onProgress?: Progress): Grid {
  const nx = Math.max(2, Math.ceil((box.maxX - box.minX) / step));
  const ny = Math.max(2, Math.ceil((box.maxY - box.minY) / step));
  const values = new Float64Array((nx + 1) * (ny + 1));
  let max = -Infinity;
  let maxAt: Point = [box.minX, box.minY];
  for (let j = 0; j <= ny; j++) {
    const y = box.minY + ((box.maxY - box.minY) * j) / ny;
    for (let i = 0; i <= nx; i++) {
      const x = box.minX + ((box.maxX - box.minX) * i) / nx;
      const v = f(x, y);
      values[j * (nx + 1) + i] = v;
      if (v > max) {
        max = v;
        maxAt = [x, y];
      }
    }
    onProgress?.((j + 1) / (ny + 1));
  }
  return { box, nx, ny, values, max, maxAt };
}

function signedArea(ring: Point[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

export function pointInRing([x, y]: Point, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Marching squares for f = 1. Each crossing is refined by bisection on the real function,
 * so vertices lie on the limit line and not on an interpolated one.
 * Samples outside the grid count as "below the limit", so every ring is closed.
 */
export function limitPolygons(f: Field, grid: Grid): Polygon[] {
  const { box, nx, ny, values } = grid;
  const dx = (box.maxX - box.minX) / nx;
  const dy = (box.maxY - box.minY) / ny;
  const isIn = (i: number, j: number) =>
    i >= 0 && j >= 0 && i <= nx && j <= ny && values[j * (nx + 1) + i]! >= 1;
  const pos = (i: number, j: number): Point => [box.minX + i * dx, box.minY + j * dy];
  const stride = nx + 5;
  const key = (i: number, j: number, vertical: number) => ((j + 2) * stride + i + 2) * 2 + vertical;
  const crossings = new Map<number, Point>();
  const next = new Map<number, number>();

  const cross = (ai: number, aj: number, bi: number, bj: number): number => {
    const k = key(Math.min(ai, bi), Math.min(aj, bj), ai === bi ? 1 : 0);
    if (!crossings.has(k)) {
      let inner = isIn(ai, aj) ? pos(ai, aj) : pos(bi, bj);
      let outer = isIn(ai, aj) ? pos(bi, bj) : pos(ai, aj);
      for (let n = 0; n < 20; n++) {
        const mid: Point = [(inner[0] + outer[0]) / 2, (inner[1] + outer[1]) / 2];
        if (f(mid[0], mid[1]) >= 1) inner = mid;
        else outer = mid;
      }
      crossings.set(k, inner);
    }
    return k;
  };

  for (let j = -1; j <= ny; j++) {
    for (let i = -1; i <= nx; i++) {
      const c = [isIn(i, j), isIn(i + 1, j), isIn(i + 1, j + 1), isIn(i, j + 1)];
      const code = (c[0] ? 1 : 0) | (c[1] ? 2 : 0) | (c[2] ? 4 : 0) | (c[3] ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const edge = [
        () => cross(i, j, i + 1, j),
        () => cross(i + 1, j, i + 1, j + 1),
        () => cross(i, j + 1, i + 1, j + 1),
        () => cross(i, j, i, j + 1),
      ];
      const link = (from: number, to: number) => next.set(edge[from]!(), edge[to]!());
      // Walking the cell counter-clockwise, the inside is left at `exit` and re-entered at `entry`.
      const exits: number[] = [];
      const entries: number[] = [];
      for (let e = 0; e < 4; e++) {
        const a = c[e]!;
        const b = c[(e + 1) % 4]!;
        if (a && !b) exits.push(e);
        if (!a && b) entries.push(e);
      }
      if (exits.length === 1) link(exits[0]!, entries[0]!);
      else {
        const [mx, my] = pos(i + 0.5, j + 0.5);
        const joined = f(mx, my) >= 1;
        for (const e of exits) {
          const after = entries.find((n) => n === (e + 1) % 4)!;
          const before = entries.find((n) => n === (e + 3) % 4)!;
          link(e, joined ? after : before);
        }
      }
    }
  }

  const rings: Point[][] = [];
  while (next.size > 0) {
    const start = next.keys().next().value!;
    const ring: Point[] = [];
    let k: number | undefined = start;
    while (k !== undefined && next.has(k)) {
      ring.push(crossings.get(k)!);
      const n: number = next.get(k)!;
      next.delete(k);
      k = n;
    }
    if (ring.length >= 3) rings.push(ring);
  }
  const outer = rings.filter((r) => signedArea(r) > 0).map((r): Polygon => [r]);
  outer.sort((a, b) => signedArea(a[0]!) - signedArea(b[0]!));
  for (const hole of rings.filter((r) => signedArea(r) < 0))
    outer.find((p) => pointInRing(hole[0]!, p[0]!))?.push(hole);
  return outer.reverse();
}

const COARSE_CELLS = 160;
const MAX_CELLS = 500;

export interface Outline {
  polygons: Polygon[];
  /** Grid step that was used. */
  stepM: number;
  max: number;
  maxAt: Point;
}

/** Finds the occupied part of `box` with a coarse pass, then outlines it with a fine one. */
export function outline(
  f: Field,
  box: Box,
  accuracyM: number,
  seeds: Point[] = [],
  onProgress?: Progress,
): Outline {
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const coarseStep = Math.max(w, h) / COARSE_CELLS;
  const coarse = sampleGrid(f, box, coarseStep, (v) => onProgress?.(v * 0.3));
  let occ: Box | null = null;
  let max = coarse.max;
  let maxAt = coarse.maxAt;
  const add = (x: number, y: number) => {
    occ = occ
      ? {
          minX: Math.min(occ.minX, x),
          maxX: Math.max(occ.maxX, x),
          minY: Math.min(occ.minY, y),
          maxY: Math.max(occ.maxY, y),
        }
      : { minX: x, maxX: x, minY: y, maxY: y };
  };
  for (let j = 0; j <= coarse.ny; j++)
    for (let i = 0; i <= coarse.nx; i++)
      if (coarse.values[j * (coarse.nx + 1) + i]! >= 1)
        add(box.minX + (w * i) / coarse.nx, box.minY + (h * j) / coarse.ny);
  for (const [x, y] of seeds) {
    const v = f(x, y);
    if (v > max) {
      max = v;
      maxAt = [x, y];
    }
    if (v >= 1) add(x, y);
  }
  // Look for a small zone around the strongest sample before reporting that there is none.
  const around = (step: number): Grid => {
    const [x, y] = maxAt;
    const b = { minX: x - step, maxX: x + step, minY: y - step, maxY: y + step };
    return sampleGrid(f, b, step / 20);
  };
  for (let step = coarseStep * 1.5; step > accuracyM / 4; step /= 8) {
    const g = around(step);
    if (g.max > max) {
      max = g.max;
      maxAt = g.maxAt;
    }
  }
  if (max >= 1) add(maxAt[0], maxAt[1]);
  if (!occ) {
    onProgress?.(1);
    return { polygons: [], stepM: coarseStep, max, maxAt };
  }
  const o: Box = occ;
  const m = coarseStep * 1.5;
  const fineBox = {
    minX: Math.max(box.minX, o.minX - m),
    maxX: Math.min(box.maxX, o.maxX + m),
    minY: Math.max(box.minY, o.minY - m),
    maxY: Math.min(box.maxY, o.maxY + m),
  };
  const size = Math.max(fineBox.maxX - fineBox.minX, fineBox.maxY - fineBox.minY);
  const stepM = Math.max(accuracyM, size / MAX_CELLS);
  const grid = sampleGrid(f, fineBox, stepM, (v) => onProgress?.(0.3 + v * 0.7));
  return { polygons: limitPolygons(f, grid), stepM, max, maxAt };
}
