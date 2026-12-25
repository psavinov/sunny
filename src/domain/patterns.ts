/** Operations on patterns of 360 field amplitudes. They return new arrays. */
export type Pattern = readonly number[];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function normalize(p: Pattern): number[] {
  const max = Math.max(...p);
  return max > 0 ? p.map((v) => clamp(v / max)) : [...p];
}
export const rotate = (p: Pattern, deg: number) =>
  p.map((_, i) => p[(((i - deg) % 360) + 360) % 360]!);
export const mirror = (p: Pattern) => p.map((_, i) => p[(360 - i) % 360]!);
export const symmetric = (p: Pattern) => {
  const m = mirror(p);
  return p.map((v, i) => (v + m[i]!) / 2);
};
export const smooth = (p: Pattern) =>
  p.map((v, i) => (p[(i + 359) % 360]! + 2 * v + p[(i + 1) % 360]!) / 4);
export const omni = () => new Array<number>(360).fill(1);

/** Gaussian main lobe that falls to half power at half the beamwidth, with a constant back level. */
export function fromBeamwidth(widthDeg: number, floor = 0.03): number[] {
  if (!(widthDeg > 0) || widthDeg >= 360) return omni();
  return Array.from({ length: 360 }, (_, i) => {
    const d = i > 180 ? 360 - i : i;
    return Math.max(floor, 2 ** (-0.5 * ((2 * d) / widthDeg) ** 2));
  });
}
