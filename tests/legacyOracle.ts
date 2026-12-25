/**
 * Line-by-line port of `Calculation` (Calc.pas:1219-1277), including its defects.
 * For tests only. It is a port, not the compiled original, which needs a Delphi or Free Pascal compiler.
 */
export interface LegacySets {
  DHA: 0 | 1;
  CHU: number;
  DVA: 0 | 1;
  CVU: number;
}
export interface LegacyAntenna {
  distance: number;
  antAngle: number;
  radAngle: number;
  placeAngle: number;
  height: number;
  ampDb: number;
  kpd: number;
  Q: number[];
  G: number[];
  channels: { state: boolean; frequency: number; power: number; modulation: string }[];
}
const rad = Math.PI / 180;
const roundTo5 = (v: number) => Math.round(v * 1e5) / 1e5;

export function legacyCalculation(
  ants: LegacyAntenna[],
  sets: LegacySets,
  x0: number,
  y0: number,
  z0: number,
): { epo: number[]; epp: number[] } {
  const epo = [0, 0, 0, 0, 0];
  const epp = [0, 0, 0, 0, 0];
  const [x, y, z] = [roundTo5(x0), roundTo5(y0), roundTo5(z0)];
  const h = (-1) ** sets.DHA;
  const v = (-1) ** sets.DVA;
  const H0 = (Math.PI / 2) * sets.CHU;
  const V0 = (Math.PI / 2) * sets.CVU;
  for (const a of ants)
    for (const c of a.channels) {
      if (!c.state) continue;
      const dx = x - a.distance * Math.cos(h * a.antAngle * rad + H0);
      const dy = y - a.distance * Math.sin(h * a.antAngle * rad + H0);
      const dz = z - a.height;
      const rp = Math.hypot(dx, dy, dz);
      let psi = Math.hypot(dx, dy);
      const ra = h * a.radAngle * rad + H0;
      let y1 = dy * Math.cos(ra) - dx * Math.sin(ra);
      let x1 = dx * Math.cos(ra) + dy * Math.sin(ra);
      if (x1 < 0) psi = -psi;
      const u = v * a.placeAngle * rad + V0;
      const uWrong = h * a.placeAngle * rad + V0;
      const z1 = dz * Math.cos(u) - psi * Math.sin(u);
      if (psi !== 0) y1 = (y1 * (psi * Math.cos(u) + dz * Math.sin(u))) / psi;
      if (psi !== 0) x1 = (x1 * (psi * Math.cos(u) + dz * Math.sin(uWrong))) / psi;
      let q = 0;
      let g = 0;
      if (x1 !== 0) {
        q = Math.asin(z1 / rp);
        g = Math.atan(y1 / x1) + (x1 > 0 ? 0 : Math.PI);
      } else {
        g = y1 >= 0 ? Math.PI / 2 : (3 * Math.PI) / 2;
        q = -Math.asin(z1 / rp) + Math.PI;
      }
      const wrap = (r: number) => {
        const d = r / rad + 360;
        return d - Math.trunc(d / 360) * 360;
      };
      const lerp = (t: number[], d: number) => {
        const i = Math.trunc(d);
        return t[i]! + (t[(i + 1) % 360]! - t[i]!) * (d - i);
      };
      const f = lerp(a.Q, wrap(g)) * lerp(a.G, wrap(q));
      const ep = (Math.sqrt(30 * c.power * a.ampDb * a.kpd) * 1.3 * f) / rp;
      const band = [0.3, 3, 30, 300, 300000].findIndex((t) => c.frequency <= t);
      epp[band]! += ep ** 2;
      epo[band]! +=
        band === 4
          ? ep ** 2 / 37.7
          : band === 3 && c.modulation.startsWith('#')
            ? ((ep / 21) * c.frequency ** -0.37) ** 2
            : (ep / [25, 15, 10, 3][band]!) ** 2;
    }
  return { epo, epp };
}
