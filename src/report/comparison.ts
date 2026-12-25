import { polarToXY } from '../domain/angles';
import type { Installation, Project } from '../domain/schema';
import { powerBudget, type Zone, type ZonesResult } from '../engine';
import { formatNumber, formatSignificant, type Language } from '../i18n/format';
import { outlineDrawing, ZONE_COLORS } from './drawing';
import type { Block } from './model';
import { translate, type Edition, type TextKey } from './text';

type Row = [string, string, string, string];

/** What changed between two sets of antennas. Antennas are matched by their identity, not by their place in the list. */
export function changedAntennas(
  before: Installation[],
  after: Installation[],
  edition: Edition,
): Row[] {
  const language: Language = edition === 'ru' ? 'ru' : 'en';
  const t = (key: TextKey) => translate(edition, key);
  const num = (v: number) => formatNumber(v, language, 3);
  const onOff = (i: Installation) => t(i.enabled ? 'cmp.on' : 'cmp.off');
  const fields: [TextKey, (i: Installation) => string][] = [
    ['cmp.state', onOff],
    ['item11.name', (i) => i.antenna.name],
    ['cmp.eirp', (i) => num(powerBudget({ ...i, enabled: true }).eirpW)],
    [
      'cmp.averaging',
      (i) => [...new Set(i.channels.map((c) => num(c.dutyCycle * c.powerReduction)))].join('; '),
    ],
    ['cmp.height', (i) => num(i.heightM)],
    ['cmp.azimuth', (i) => num(i.radiationAzimuthDeg)],
    ['cmp.tilt', (i) => num(i.mechanicalTiltDeg)],
    ['cmp.place', (i) => `${num(i.distanceM)} / ${num(i.positionAzimuthDeg)}`],
  ];
  const old = new Map(before.map((i) => [i.id, i]));
  const now = new Set(after.map((i) => i.id));
  const label = (i: Installation, k: number) => `${k + 1}. ${i.antenna.name}`;
  return [
    ...after.flatMap((i, k): Row[] => {
      const o = old.get(i.id);
      if (!o) return [[label(i, k), t('cmp.state'), '-', t('cmp.added')]];
      return fields.flatMap(([key, f]): Row[] =>
        f(o) === f(i) ? [] : [[label(i, k), t(key), f(o), f(i)]],
      );
    }),
    ...before.flatMap((i, k): Row[] =>
      now.has(i.id) ? [] : [[label(i, k), t('cmp.state'), onOff(i), t('cmp.removed')]],
    ),
  ];
}

/** Table and plan with two variants of one site. `n` gives the next numbers of a table and a figure. */
export function comparisonBlocks(
  project: Project,
  current: ZonesResult,
  baseline: ZonesResult,
  edition: Edition,
  n: { table: () => number; figure: () => number },
): Block[] {
  const language: Language = edition === 'ru' ? 'ru' : 'en';
  const t = (key: TextKey, params?: Record<string, string | number>) =>
    translate(edition, key, params);
  const num = (v: number) => formatNumber(v, language, 1);
  const sig = (v: number) => formatSignificant(v, language);
  const signed = (v: number, f: (x: number) => string) =>
    Math.abs(v) < 1e-9 ? '0' : `${v > 0 ? '+' : '-'}${f(Math.abs(v))}`;
  const name = project.baseline?.name || t('cmp.before');
  const reach = (z: Zone) => (z.exists ? z.maxDistanceM : 0);
  const line = (label: string, a: number, b: number, f = num) => [
    label,
    f(a),
    f(b),
    signed(b - a, f),
  ];
  const heights = (z: ZonesResult) =>
    z.hazardHeights ? `${num(z.hazardHeights.minM)} - ${num(z.hazardHeights.maxM)}` : '-';
  const changes = changedAntennas(
    project.baseline?.installations ?? [],
    project.installations,
    edition,
  );
  const m = language === 'ru' ? 'м' : 'm';
  return [
    { t: 'heading', level: 2, text: t('cmp.title'), align: 'center' },
    {
      t: 'table',
      caption: t('cmp.zones', { n: n.table() }),
      head: [t('cmp.value'), name, t('cmp.after'), t('cmp.difference')],
      rows: [
        line(t('cmp.spz'), reach(baseline.protectionZone), reach(current.protectionZone)),
        line(t('cmp.rdz'), reach(baseline.restrictionZone), reach(current.restrictionZone)),
        [t('cmp.bhz'), heights(baseline), heights(current), '-'],
        line(t('cmp.max'), baseline.groundMax.sUwPerCm2, current.groundMax.sUwPerCm2, sig),
      ],
    },
    changes.length > 0
      ? {
          t: 'table',
          caption: t('cmp.changes', { n: n.table() }),
          head: [t('t1.antenna'), t('cmp.value'), name, t('cmp.after')],
          rows: changes,
        }
      : { t: 'text', text: t('cmp.same') },
    {
      t: 'figure',
      caption: t('cmp.figure', { n: n.figure(), name }),
      drawing: outlineDrawing({
        layers: [
          {
            label: `${t('zone.rdz')}: ${name}`,
            polygons: baseline.restrictionZone.polygons,
            color: '#e8590c',
          },
          {
            label: `${t('zone.spz')}: ${name}`,
            polygons: baseline.protectionZone.polygons,
            color: '#7048e8',
          },
          {
            label: `${t('zone.rdz')}: ${t('cmp.after')}`,
            polygons: current.restrictionZone.polygons,
            color: ZONE_COLORS.restriction,
          },
          {
            label: `${t('zone.spz')}: ${t('cmp.after')}`,
            polygons: current.protectionZone.polygons,
            color: ZONE_COLORS.protection,
          },
        ],
        markers: project.installations
          .filter((i) => i.enabled)
          .map((i, k) => ({
            ...polarToXY(i.distanceM, i.positionAzimuthDeg),
            label: String(k + 1),
          })),
        xLabel: `X, ${m}`,
        yLabel: `Y, ${m}`,
        format: (v) => formatNumber(v, language, 2),
      }),
    },
  ];
}
