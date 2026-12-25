import type { Outline, Polygon, Series } from '../engine';

export type Shape =
  | {
      t: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      w?: number;
      dash?: string;
    }
  | {
      t: 'path';
      d: string;
      stroke: string;
      fill?: string;
      opacity?: number;
      w?: number;
      dash?: string;
    }
  | { t: 'circle'; x: number; y: number; r: number; stroke: string; fill?: string; w?: number }
  | {
      t: 'text';
      x: number;
      y: number;
      text: string;
      size?: number;
      anchor?: 'start' | 'middle' | 'end';
      fill?: string;
      rotate?: number;
    };

/** Resolution-independent picture. The same object is shown on screen and put into documents. */
export interface Drawing {
  width: number;
  height: number;
  shapes: Shape[];
}

const INK = '#1a1b1e';
const GRID = '#ced4da';
/** Lines differ by dash as well as by colour, so they survive black-and-white printing. */
export const LINE_COLORS = [
  '#c92a2a',
  '#1864ab',
  '#2b8a3e',
  '#862e9c',
  '#d9480f',
  '#0b7285',
  '#5c940d',
  '#a61e4d',
  '#364fc7',
  '#495057',
];
export const DASHES = [
  '',
  '8 4',
  '2 3',
  '10 3 2 3',
  '14 4',
  '4 2',
  '1 2',
  '12 2 2 2 2 2',
  '6 6',
  '3 6',
];
export const ZONE_COLORS = { restriction: '#e03131', protection: '#1c7ed6' };

export const escapeXml = (s: string) =>
  Array.from(s)
    .filter((c) => c >= ' ' || c === '\n' || c === '\t')
    .join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const n = (v: number) => String(Math.round(v * 100) / 100);

export function toSvg(d: Drawing): string {
  const body = d.shapes
    .map((s) => {
      const dash = 'dash' in s && s.dash ? ` stroke-dasharray="${s.dash}"` : '';
      switch (s.t) {
        case 'line':
          return `<line x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(s.x2)}" y2="${n(s.y2)}" stroke="${s.stroke}" stroke-width="${s.w ?? 1}"${dash}/>`;
        case 'path':
          return `<path d="${s.d}" stroke="${s.stroke}" stroke-width="${s.w ?? 1.5}" fill="${s.fill ?? 'none'}" fill-opacity="${s.opacity ?? 1}" fill-rule="evenodd"${dash}/>`;
        case 'circle':
          return `<circle cx="${n(s.x)}" cy="${n(s.y)}" r="${n(s.r)}" stroke="${s.stroke}" stroke-width="${s.w ?? 1}" fill="${s.fill ?? 'none'}"/>`;
        case 'text':
          return `<text x="${n(s.x)}" y="${n(s.y)}" font-size="${s.size ?? 11}" font-family="Arial, 'DejaVu Sans', sans-serif" text-anchor="${s.anchor ?? 'start'}" fill="${s.fill ?? INK}"${s.rotate ? ` transform="rotate(${s.rotate} ${n(s.x)} ${n(s.y)})"` : ''}>${escapeXml(s.text)}</text>`;
      }
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.width} ${d.height}" width="${d.width}" height="${d.height}"><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>`;
}

/** Round step of 1, 2 or 5 times a power of ten. */
export function niceStep(span: number, target = 6): number {
  if (!(span > 0)) return 1;
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

export function ticks(min: number, max: number, target = 6): number[] {
  const step = niceStep(max - min, target);
  const out: number[] = [];
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++)
    out.push(Math.round(k * step * 1e9) / 1e9 + 0);
  return out;
}

const pathOf = (pts: readonly (readonly [number, number])[], close: boolean) =>
  pts.length === 0 ? '' : `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}${close ? 'Z' : ''}`;

export interface OutlineLayer {
  label: string;
  polygons: Polygon[];
  color?: string;
}

export interface PlanOptions {
  layers: OutlineLayer[];
  markers?: { x: number; y: number; label: string; azimuthDeg?: number }[];
  xLabel: string;
  yLabel: string;
  /** Vertical section: draw the ground and a level line. */
  ground?: {
    levelM: number;
    label: string;
    /** Uneven ground as [distance, height]. */
    line?: [number, number][] | null;
  };
  format: (v: number) => string;
  width?: number;
  height?: number;
}

/** Equal scales on both axes. */
export function outlineDrawing(o: PlanOptions): Drawing {
  const width = o.width ?? 640;
  const height = o.height ?? 560;
  const m = { l: 58, r: 14, t: 14, b: 46 + 16 * Math.ceil(o.layers.length / 3) };
  const reach = o.layers
    .flatMap((l) => l.polygons.flatMap((p) => p[0]!))
    .reduce((a, [x]) => Math.max(a, Math.abs(x) * 1.1), 20);
  const uneven = o.ground?.line?.filter(([x]) => Math.abs(x) <= reach);
  const pts = [
    ...o.layers.flatMap((l) => l.polygons.flatMap((p) => p[0]!)),
    ...(o.markers ?? []).map((k): [number, number] => [k.x, k.y]),
    ...(uneven ?? []),
    ...(o.ground ? [[0, 0] as [number, number], [0, o.ground.levelM * 2] as [number, number]] : []),
  ];
  const lim = pts.reduce(
    (a, [x, y]) => ({
      x0: Math.min(a.x0, x),
      x1: Math.max(a.x1, x),
      y0: Math.min(a.y0, y),
      y1: Math.max(a.y1, y),
    }),
    { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity },
  );
  if (!Number.isFinite(lim.x0)) Object.assign(lim, { x0: -10, x1: 10, y0: -10, y1: 10 });
  const pw = width - m.l - m.r;
  const ph = height - m.t - m.b;
  const scale = Math.min(
    pw / Math.max(5, (lim.x1 - lim.x0) * 1.1),
    ph / Math.max(5, (lim.y1 - lim.y0) * 1.1),
  );
  const cx = (lim.x0 + lim.x1) / 2;
  const cy =
    o.ground && !uneven
      ? Math.max((lim.y0 + lim.y1) / 2, (ph / scale) * 0.47)
      : (lim.y0 + lim.y1) / 2;
  const X = (x: number) => m.l + pw / 2 + (x - cx) * scale;
  const Y = (y: number) => m.t + ph / 2 - (y - cy) * scale;
  const shapes: Shape[] = [];
  const halfW = pw / 2 / scale;
  const halfH = ph / 2 / scale;
  for (const x of ticks(cx - halfW, cx + halfW)) {
    shapes.push({ t: 'line', x1: X(x), y1: m.t, x2: X(x), y2: m.t + ph, stroke: GRID, w: 0.7 });
    shapes.push({
      t: 'text',
      x: X(x),
      y: m.t + ph + 14,
      text: o.format(x),
      anchor: 'middle',
      size: 10,
    });
  }
  for (const y of ticks(cy - halfH, cy + halfH)) {
    shapes.push({ t: 'line', x1: m.l, y1: Y(y), x2: m.l + pw, y2: Y(y), stroke: GRID, w: 0.7 });
    shapes.push({ t: 'text', x: m.l - 6, y: Y(y) + 3, text: o.format(y), anchor: 'end', size: 10 });
  }
  if (o.ground && uneven) {
    const right = X(cx + halfW);
    const left = X(cx - halfW);
    const line = (level: number) =>
      pathOf(
        uneven.map(([x, y]) => [Math.min(right, Math.max(left, X(x))), Y(y + level)] as const),
        false,
      );
    shapes.push({ t: 'path', d: line(0), stroke: INK, w: 2 });
    shapes.push({ t: 'path', d: line(o.ground.levelM), stroke: INK, w: 1, dash: '4 3' });
  } else if (o.ground) {
    shapes.push({ t: 'line', x1: m.l, y1: Y(0), x2: m.l + pw, y2: Y(0), stroke: INK, w: 2 });
    shapes.push({
      t: 'line',
      x1: m.l,
      y1: Y(o.ground.levelM),
      x2: m.l + pw,
      y2: Y(o.ground.levelM),
      stroke: INK,
      w: 1,
      dash: '4 3',
    });
    shapes.push({
      t: 'text',
      x: m.l + pw - 4,
      y: Y(o.ground.levelM) - 4,
      text: o.ground.label,
      anchor: 'end',
      size: 10,
    });
  }
  o.layers.forEach((l, i) => {
    const color = l.color ?? LINE_COLORS[i % LINE_COLORS.length]!;
    const dash = DASHES[i % DASHES.length]!;
    const d = l.polygons
      .flatMap((p) =>
        p.map((r) =>
          pathOf(
            r.map(([x, y]) => [X(x), Y(y)] as const),
            true,
          ),
        ),
      )
      .join('');
    if (d) shapes.push({ t: 'path', d, stroke: color, fill: color, opacity: 0.1, dash, w: 1.8 });
    const lx = m.l + (i % 3) * (pw / 3);
    const ly = m.t + ph + 44 + Math.floor(i / 3) * 16;
    shapes.push({
      t: 'line',
      x1: lx,
      y1: ly - 4,
      x2: lx + 26,
      y2: ly - 4,
      stroke: color,
      dash,
      w: 2,
    });
    shapes.push({ t: 'text', x: lx + 32, y: ly, text: l.label, size: 10 });
  });
  for (const k of o.markers ?? []) {
    if (k.azimuthDeg !== undefined) {
      const a = (k.azimuthDeg * Math.PI) / 180;
      shapes.push({
        t: 'line',
        x1: X(k.x),
        y1: Y(k.y),
        x2: X(k.x) + 22 * Math.sin(a),
        y2: Y(k.y) - 22 * Math.cos(a),
        stroke: INK,
        w: 1.5,
      });
    }
    shapes.push({ t: 'circle', x: X(k.x), y: Y(k.y), r: 3.5, stroke: '#ffffff', fill: INK });
    shapes.push({ t: 'text', x: X(k.x) + 6, y: Y(k.y) - 6, text: k.label, size: 10 });
  }
  shapes.push({ t: 'text', x: m.l + pw / 2, y: m.t + ph + 28, text: o.xLabel, anchor: 'middle' });
  shapes.push({ t: 'text', x: 14, y: m.t + ph / 2, text: o.yLabel, anchor: 'middle', rotate: -90 });
  return { width, height, shapes };
}

export interface ChartOptions {
  series: Series[];
  limit: number | null;
  limitLabel: string;
  xLabel: string;
  yLabel: string;
  heightLabel: (h: number) => string;
  format: (v: number) => string;
  log?: boolean;
}

export function chartDrawing(o: ChartOptions): Drawing {
  const width = 640;
  const m = { l: 62, r: 14, t: 14, b: 46 + 16 * Math.ceil((o.series.length + 1) / 5) };
  const height = 380 + m.b;
  const pw = width - m.l - m.r;
  const ph = height - m.t - m.b;
  const xMax = Math.max(1, ...o.series.map((s) => s.distancesM.at(-1) ?? 0));
  const peak =
    Math.max(
      1e-6,
      o.limit ?? 0,
      ...o.series.map((s) => s.values.reduce((a, b) => Math.max(a, b), 0)),
    ) * 1.05;
  // Next to an antenna the value is thousands of limits: a linear axis ends at 5 limits so that the rest stays readable.
  const top = o.log || !o.limit ? peak : Math.min(peak, o.limit * 5);
  const hi = Math.ceil(Math.log10(top));
  const X = (x: number) => m.l + (x / xMax) * pw;
  const Y = (y: number) =>
    m.t +
    ph -
    (o.log ? Math.max(0, (Math.log10(Math.max(y, 1e-30)) - hi + 5) / 5) : Math.min(1, y / top)) *
      ph;
  const shapes: Shape[] = [];
  for (const x of ticks(0, xMax)) {
    shapes.push({ t: 'line', x1: X(x), y1: m.t, x2: X(x), y2: m.t + ph, stroke: GRID, w: 0.7 });
    shapes.push({
      t: 'text',
      x: X(x),
      y: m.t + ph + 14,
      text: o.format(x),
      anchor: 'middle',
      size: 10,
    });
  }
  const yTicks = o.log ? [0, 1, 2, 3, 4, 5].map((k) => 10 ** (hi - k)) : ticks(0, top);
  for (const y of yTicks) {
    shapes.push({ t: 'line', x1: m.l, y1: Y(y), x2: m.l + pw, y2: Y(y), stroke: GRID, w: 0.7 });
    shapes.push({ t: 'text', x: m.l - 6, y: Y(y) + 3, text: o.format(y), anchor: 'end', size: 10 });
  }
  const legend = (i: number, label: string, stroke: string, dash: string) => {
    const lx = m.l + (i % 5) * (pw / 5);
    const ly = m.t + ph + 44 + Math.floor(i / 5) * 16;
    shapes.push({ t: 'line', x1: lx, y1: ly - 4, x2: lx + 24, y2: ly - 4, stroke, dash, w: 2 });
    shapes.push({ t: 'text', x: lx + 29, y: ly, text: label, size: 10 });
  };
  o.series.forEach((s, i) => {
    const stroke = LINE_COLORS[i % LINE_COLORS.length]!;
    const dash = DASHES[i % DASHES.length]!;
    shapes.push({
      t: 'path',
      d: pathOf(
        s.values.map((v, k) => [X(s.distancesM[k]!), Y(v)] as const),
        false,
      ),
      stroke,
      dash,
    });
    legend(i, o.heightLabel(s.heightM), stroke, dash);
  });
  if (o.limit !== null) {
    shapes.push({
      t: 'line',
      x1: m.l,
      y1: Y(o.limit),
      x2: m.l + pw,
      y2: Y(o.limit),
      stroke: INK,
      w: 2,
    });
    legend(o.series.length, o.limitLabel, INK, '');
  }
  shapes.push({ t: 'text', x: m.l + pw / 2, y: m.t + ph + 28, text: o.xLabel, anchor: 'middle' });
  shapes.push({ t: 'text', x: 14, y: m.t + ph / 2, text: o.yLabel, anchor: 'middle', rotate: -90 });
  return { width, height, shapes };
}

/** Horizontal: 0 is up and angles grow clockwise. Vertical: 0 is to the right and angles grow upwards. */
export function polarDrawing(
  pattern: readonly number[],
  plane: 'horizontal' | 'vertical',
  scale: 'linear' | 'log',
  rangeDb = 40,
): Drawing {
  const size = 320;
  const c = size / 2;
  const R = c - 26;
  const shapes: Shape[] = [];
  const pos = (deg: number, r: number): [number, number] => {
    const a = (deg * Math.PI) / 180;
    return plane === 'horizontal'
      ? [c + r * Math.sin(a), c - r * Math.cos(a)]
      : [c + r * Math.cos(a), c - r * Math.sin(a)];
  };
  for (let k = 1; k <= 4; k++) {
    shapes.push({ t: 'circle', x: c, y: c, r: (R * k) / 4, stroke: GRID, w: 0.8 });
    shapes.push({
      t: 'text',
      x: c + 3,
      y: c - (R * k) / 4 + 10,
      size: 8,
      fill: '#495057',
      text: scale === 'linear' ? String(k / 4) : `${Math.round((rangeDb * k) / 4 - rangeDb)}`,
    });
  }
  for (let a = 0; a < 360; a += 30) {
    const [x, y] = pos(a, R);
    const [tx, ty] = pos(a, R + 13);
    shapes.push({ t: 'line', x1: c, y1: c, x2: x, y2: y, stroke: GRID, w: 0.8 });
    shapes.push({ t: 'text', x: tx, y: ty + 3, text: `${a}°`, anchor: 'middle', size: 9 });
  }
  const radius = (v: number) =>
    R * (scale === 'linear' ? v : Math.max(0, 1 + (20 * Math.log10(Math.max(v, 1e-9))) / rangeDb));
  shapes.push({
    t: 'path',
    d: pathOf(
      pattern.map((v, i) => pos(i, radius(v))),
      true,
    ),
    stroke: LINE_COLORS[1]!,
    fill: LINE_COLORS[1]!,
    opacity: 0.12,
  });
  return { width: size, height: size, shapes };
}

export type { Outline };
