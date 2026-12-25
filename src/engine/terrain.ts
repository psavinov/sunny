/** Ground heights in metres above the base of the site. Rows run from south to north, points from west to east. */
export interface TerrainInput {
  spacingM: number;
  size: number;
  heightsM: number[];
}

/** Height of the ground above the base of the site at (x, y). */
export type Ground = (x: number, y: number) => number;
export const FLAT: Ground = () => 0;

/** Bilinear between the points of the grid. Beyond the grid the height at its edge is used. */
export function groundOf(t: TerrainInput | undefined): Ground {
  if (!t) return FLAT;
  const { spacingM, size, heightsM } = t;
  const middle = (size - 1) / 2;
  const clamp = (v: number) => Math.min(size - 1, Math.max(0, v));
  return (x, y) => {
    const u = clamp(x / spacingM + middle);
    const v = clamp(y / spacingM + middle);
    const i = Math.min(size - 2, Math.floor(u));
    const j = Math.min(size - 2, Math.floor(v));
    const a = heightsM[j * size + i]!;
    const b = heightsM[j * size + i + 1]!;
    const c = heightsM[(j + 1) * size + i]!;
    const d = heightsM[(j + 1) * size + i + 1]!;
    const s = u - i;
    const w = v - j;
    return (a + (b - a) * s) * (1 - w) + (c + (d - c) * s) * w;
  };
}
