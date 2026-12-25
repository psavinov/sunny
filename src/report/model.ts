import { polarToXY } from '../domain/angles';
import { DEFAULT_PROFILE, isPowerDensity, type NormProfile } from '../domain/norms';
import type { Project } from '../domain/schema';
import { coversZone } from '../map/buildings';
import { TERRAIN_ATTRIBUTION } from '../map/terrain';
import { OSM_ATTRIBUTION } from '../map/attribution';
import {
  averagingOf,
  buildingStatus,
  powerBudget,
  prepare,
  searchBounds,
  type ReportAnalysis,
} from '../engine';
import {
  formatAzimuth,
  formatDate,
  formatFrequencyRange,
  formatNumber,
  formatSignificant,
  type Language,
} from '../i18n/format';
import { chartDrawing, outlineDrawing, polarDrawing, ZONE_COLORS, type Drawing } from './drawing';
import { comparisonBlocks } from './comparison';
import { chartLimit, formatLimit, unitsOf } from './limits';
import { isUsKey, translate, type Edition, type TextKey, type UsKey } from './text';

export { translate, type TextKey };

export type Block =
  | { t: 'heading'; text: string; level: 0 | 1 | 2; align?: 'center' | 'right' }
  | { t: 'text'; text: string; bold?: string; align?: 'center'; indent?: boolean }
  | { t: 'table'; caption: string; head: string[]; rows: string[][] }
  | { t: 'figure'; caption: string; drawing: Drawing }
  /** Picture supplied by the map; the drawing is used when there is none. */
  | { t: 'map'; caption: string; image: MapImage }
  | { t: 'break' };

export interface MapImage {
  png: Uint8Array;
  widthMm: number;
  heightMm: number;
  scale: number;
  attribution: string;
}

export interface ReportModel {
  language: Language;
  title: string;
  blocks: Block[];
}

export interface ReportInput {
  project: Project;
  analysis: ReportAnalysis;
  profile: NormProfile;
  language: Language;
  year: number;
  map: MapImage | null;
}

export function buildReport({
  project,
  analysis,
  profile,
  language,
  year,
  map,
}: ReportInput): ReportModel {
  const edition: Edition = language === 'en' && profile.report === 'us' ? 'us' : language;
  const t = (key: TextKey | UsKey, params?: Record<string, string | number>) =>
    translate(edition, key, params);
  const num = (v: number, digits = 2) => formatNumber(v, language, digits);
  const sig = (v: number) => formatSignificant(v, language);
  const on = project.report.sections;
  const { site, terrain } = project;
  const rep = project.report;
  const active = project.installations.filter(
    (i) => i.enabled && i.channels.some((c) => c.enabled),
  );
  const blocks: Block[] = [];
  const add = (...b: Block[]) => blocks.push(...b);
  const item = (label: string, value: string) =>
    add({ t: 'text', bold: label, text: value || '-' });

  // Figures and tables are collected first, so that the text can refer to their real numbers.
  let figure = 0;
  let table = 0;
  const span = (from: number, to: number) => (from === to ? String(from) : `${from} - ${to}`);

  const patternFigures: Block[] = [];
  if (on.patterns) {
    const seen = new Set<string>();
    for (const { antenna } of active) {
      if (seen.has(antenna.id)) continue;
      seen.add(antenna.id);
      patternFigures.push(
        {
          t: 'figure',
          caption: t('a1.hlin', { n: ++figure, antenna: antenna.name }),
          drawing: polarDrawing(antenna.horizontalPattern, 'horizontal', 'linear'),
        },
        {
          t: 'figure',
          caption: t('a1.vlin', { n: ++figure, antenna: antenna.name }),
          drawing: polarDrawing(antenna.verticalPattern, 'vertical', 'linear'),
        },
      );
    }
  }
  const patternRange = figure > 0 ? span(1, figure) : null;

  const units = unitsOf(language);
  const markers = active.map((i, k) => ({
    ...polarToXY(i.distanceM, i.positionAzimuthDeg),
    label: String(k + 1),
    azimuthDeg: i.radiationAzimuthDeg,
  }));
  const figures = (make: () => Block[]): { blocks: Block[]; range: string | null } => {
    const from = figure + 1;
    const out = make();
    return { blocks: out, range: figure >= from ? span(from, figure) : null };
  };
  const horizontal = figures(() => {
    if (!on.horizontalSections) return [];
    const out: Block[] = [];
    for (let i = 0; i < analysis.horizontal.length; i += 3) {
      const group = analysis.horizontal.slice(i, i + 3);
      out.push({
        t: 'figure',
        caption: t('f.hs', { n: ++figure, heights: group.map((g) => num(g.heightM)).join('; ') }),
        drawing: outlineDrawing({
          layers: group.map((g) => ({
            label: `H = ${num(g.heightM)} ${units.m}`,
            polygons: g.outline.polygons,
          })),
          markers,
          xLabel: `X, ${units.m}`,
          yLabel: `Y, ${units.m}`,
          format: num,
        }),
      });
    }
    return out;
  });
  const vertical = figures(() =>
    on.verticalSections
      ? analysis.vertical.map((v) => ({
          t: 'figure',
          caption: t('f.vs', { n: ++figure, azimuth: num(v.azimuthDeg) }),
          drawing: outlineDrawing({
            layers: [{ label: t('zone.bhz'), polygons: v.outline.polygons }],
            ground: {
              levelM: profile.groundLevelHeightM,
              label: `${num(profile.groundLevelHeightM)} ${units.m}`,
              line: v.ground,
            },
            xLabel: `R, ${units.m}`,
            yLabel: `H, ${units.m}`,
            format: num,
          }),
        }))
      : [],
  );
  const chartHeights = [...new Set(analysis.charts.flatMap((c) => c.series.map((s) => s.heightM)))];
  const charts = figures(() =>
    on.charts
      ? analysis.charts.flatMap((c) =>
          profile.bands.flatMap((band): Block[] => {
            const series = c.series.filter((s) => s.bandId === band.id);
            if (series.length === 0) return [];
            const unit = isPowerDensity(band.limit) ? units.s : units.v;
            return [
              {
                t: 'figure',
                caption: `${t('f.chart', { n: ++figure, azimuth: num(c.azimuthDeg) })}. ${t('f.band', { range: formatFrequencyRange(band.fromMHz, band.toMHz, language) })}`,
                drawing: chartDrawing({
                  series,
                  limit: chartLimit(band.limit),
                  limitLabel: t('zone.limit'),
                  xLabel: `R, ${units.m}`,
                  yLabel: unit,
                  heightLabel: (h) => `H=${num(h)} ${units.m}`,
                  format: sig,
                }),
              },
            ];
          }),
        )
      : [],
  );

  const freqs = (i: (typeof active)[number]) =>
    [...new Set(i.channels.filter((c) => c.enabled).map((c) => num(c.frequencyMHz, 4)))].join('; ');
  const powers = (i: (typeof active)[number]) =>
    [...new Set(i.channels.filter((c) => c.enabled).map((c) => num(c.powerW, 3)))].join('; ');
  const count = (i: (typeof active)[number]) => String(i.channels.filter((c) => c.enabled).length);
  const transmitters = () => {
    if (active.length === 0) add({ t: 'text', text: t('item10.none') });
    else
      add({
        t: 'table',
        caption: '',
        head: [
          '№',
          t('item10.name'),
          t('item10.power'),
          t('item10.count'),
          t('item10.freq'),
          t('item10.mod'),
          t('item10.owner'),
        ],
        rows: active.map((i, k) => [
          String(k + 1),
          i.transmitterName || '-',
          powers(i),
          count(i),
          freqs(i),
          [
            ...new Set(
              i.channels.filter((c) => c.enabled).map((c) => c.modulation || t('item10.unset')),
            ),
          ].join('; '),
          site.ownership || '-',
        ]),
      });
  };
  const antennas = () => {
    if (active.length === 0) add({ t: 'text', text: t('item11.none') });
    else
      add({
        t: 'table',
        caption: '',
        head: [
          '№',
          t('item11.name'),
          t('item11.gain'),
          t('item11.hbw'),
          t('item11.vbw'),
          t('item11.az'),
          t('item11.tx'),
        ],
        rows: active.map((i, k) => [
          String(k + 1),
          i.antenna.name,
          num(i.antenna.gainDbi),
          i.antenna.horizontalBeamwidthDeg === null
            ? '-'
            : num(i.antenna.horizontalBeamwidthDeg, 1),
          i.antenna.verticalBeamwidthDeg === null ? '-' : num(i.antenna.verticalBeamwidthDeg, 1),
          num(i.radiationAzimuthDeg, 1),
          i.transmitterName || '-',
        ]),
      });
    const unconfirmed = [
      ...new Set(
        active
          .filter((i) => i.antenna.provenance.status === 'unconfirmed')
          .map((i) => i.antenna.name),
      ),
    ];
    if (unconfirmed.length > 0)
      add({
        t: 'text',
        indent: true,
        text: t('item11.unconfirmed', { names: unconfirmed.join('; ') }),
      });
    if (patternRange)
      add({ t: 'text', indent: true, text: t('item11.patterns', { range: patternRange }) });
  };
  const limits = () => {
    for (const b of [...profile.bands].reverse())
      add({
        t: 'text',
        indent: true,
        text: t('limit', {
          limit: formatLimit(b, language),
          range: formatFrequencyRange(b.fromMHz, b.toMHz, language),
        }),
      });
  };
  const z = analysis.zones;
  const size = (zone: typeof z.protectionZone) => ({
    distance: num(zone.maxDistanceM, 1),
    azimuth: formatAzimuth(zone.maxAzimuthDeg, language),
  });
  const h = z.hazardHeights;

  const passportFront = () => {
    // Title page
    add(
      { t: 'heading', level: 0, text: t('title'), align: 'center' },
      { t: 'heading', level: 1, text: site.name, align: 'center' },
      { t: 'text', text: String(year), align: 'center' },
      { t: 'break' },
      { t: 'heading', level: 1, text: t('heading'), align: 'center' },
    );
    item(t('item1'), site.owner);
    item(t('item2'), site.ownership);
    item(t('item3'), site.ownerAddress);
    item(t('item4'), site.name);
    item(t('item5'), site.location);
    item(t('item6'), site.commissioningYear);
    item(t('item7'), site.reconstruction);
    item(t('item8'), site.operatingHours);
    item(t('item9'), on.sitePlan ? t('item9.ref') : '-');

    add({ t: 'text', bold: t('item10'), text: '' });
    transmitters();
    add({ t: 'text', bold: t('item11'), text: '' });
    antennas();
    add({
      t: 'text',
      text:
        profile.id === DEFAULT_PROFILE.id
          ? t('item12')
          : t('item12.other', { profile: profile.name[language] }),
    });
    limits();
    add(
      { t: 'text', text: t('item13') },
      { t: 'text', text: t('item13.lead') },
      {
        t: 'text',
        indent: true,
        text: t('item13.r1', { maxAt2m: sig(Math.max(0.001, z.groundMax.sUwPerCm2)) }),
      },
    );
    if (z.protectionZone.exists)
      add({
        t: 'text',
        indent: true,
        text: `${t('item13.r2yes')} ${t('item13.r2size', size(z.protectionZone))}`,
      });
    else add({ t: 'text', indent: true, text: t('item13.r2no') });
    add({
      t: 'text',
      indent: true,
      text: h ? t('item13.r3', { zMin: num(h.minM, 1), zMax: num(h.maxM, 1) }) : t('item13.r3no'),
    });
    add({
      t: 'text',
      indent: true,
      text:
        !z.restrictionZone.exists || !h
          ? t('item13.r4no')
          : h.minM > profile.groundLevelHeightM
            ? t('item13.r4', { zMin: num(h.minM, 1), ...size(z.restrictionZone) })
            : t('item13.r4low', size(z.restrictionZone)),
    });
    if (on.sitePlan) add({ t: 'text', text: t('item13.plan') });

    add({ t: 'heading', level: 2, text: t('protect.title'), align: 'center' });
    for (const k of ['protect.p1', 'protect.p2', 'protect.p3', 'protect.p4', 'protect.p5'] as const)
      add({ t: 'text', indent: true, text: t(k) });
    add({ t: 'text', bold: t('apps'), text: '' });
    for (const k of ['apps.1', 'apps.2', 'apps.3'] as const)
      add({ t: 'text', indent: true, text: t(k) });
  };

  const usFront = () => {
    const level = num(profile.groundLevelHeightM);
    const name = profile.name.en;
    const percent = (ratio: number) => sig(ratio * 100);
    const reach = (zone: typeof z.protectionZone) => num(zone.exists ? zone.maxDistanceM : 0, 1);
    const title = (key: UsKey) => add({ t: 'heading', level: 2, text: t(key) });
    const text = (key: UsKey, params?: Record<string, string | number>) =>
      add({ t: 'text', text: t(key, params) });
    add(
      { t: 'heading', level: 0, text: t('heading'), align: 'center' },
      { t: 'heading', level: 1, text: site.name, align: 'center' },
      { t: 'text', text: t('us.prepared', { owner: site.owner || '-', year }), align: 'center' },
      { t: 'break' },
    );
    title('us.s1');
    if (z.protectionZone.exists)
      text('us.s1.over', {
        level,
        percent: percent(z.groundMax.ratio),
        profile: name,
        ...size(z.protectionZone),
      });
    else text('us.s1.ok', { level, percent: percent(z.groundMax.ratio), profile: name });
    if (h)
      text('us.s1.volume', {
        zMin: num(h.minM, 1),
        zMax: num(h.maxM, 1),
        distance: reach(z.restrictionZone),
      });
    else text('us.s1.none');
    if (analysis.points.length > 0)
      text('us.s1.points', {
        count: analysis.points.length,
        percent: percent(Math.max(...analysis.points.map((p) => p.ratio))),
      });
    title('us.s2');
    item(t('us.name'), site.name);
    item(t('us.location'), site.location);
    item(
      t('us.position'),
      site.position ? `${site.position.latitude}, ${site.position.longitude}` : '',
    );
    item(t('us.owner'), site.owner);
    item(t('us.address'), site.ownerAddress);
    item(t('us.hours'), site.operatingHours);
    title('us.s3');
    transmitters();
    antennas();
    title('us.s4');
    text('us.s4.text', { profile: name });
    limits();
    for (const c of profile.citations.en) add({ t: 'text', indent: true, text: `- ${c}` });
    title('us.s5');
    text('us.s5.formula', { k: num(profile.fieldFactorK) });
    const reflection = `us.s5.k${profile.fieldFactorK}`;
    if (isUsKey(reflection)) text(reflection);
    text('us.s5.sum');
    text('us.s5.near');
    title('us.s6');
    add({
      t: 'table',
      caption: '',
      head: [t('us.s6.quantity'), t('us.s6.value')],
      rows: [
        [t('us.s6.max', { level }), sig(z.groundMax.sUwPerCm2)],
        [t('us.s6.percent', { level }), percent(z.groundMax.ratio)],
        [t('us.s6.ground', { level }), reach(z.protectionZone)],
        [t('us.s6.any'), reach(z.restrictionZone)],
        [t('us.s6.heights'), h ? `${num(h.minM, 1)} - ${num(h.maxM, 1)}` : '-'],
      ],
    });
    text('us.s6.more');
    title('us.s7');
    text(z.protectionZone.exists ? 'us.s7.over' : 'us.s7.none');
    if (h) text('us.s7.work');
  };

  if (edition === 'us') usFront();
  else passportFront();
  const line = '____________________';
  const company = rep.company || line;
  add(
    {
      t: 'text',
      text: t('sign.by', {
        company,
        city: rep.city || line,
        registration: rep.registration || line,
      }),
    },
    { t: 'text', bold: t('sign.lead'), text: `${line} ${rep.projectManager}` },
    { t: 'text', bold: t('sign.engineer'), text: `${line} ${rep.leadEngineer}` },
    { t: 'text', bold: t('sign.director', { company }), text: `${line} ${rep.director}` },
  );

  if (patternFigures.length > 0) {
    add(
      { t: 'break' },
      { t: 'heading', level: 2, text: t('appendix1'), align: 'right' },
      { t: 'heading', level: 1, text: t('a1.title'), align: 'center' },
      ...patternFigures,
    );
  }

  add(
    { t: 'break' },
    { t: 'heading', level: 2, text: t('appendix2'), align: 'right' },
    { t: 'heading', level: 1, text: t('a2.title'), align: 'center' },
  );
  if (on.sourceData) add({ t: 'text', text: t('a2.input') });
  add({ t: 'text', text: t('a2.method') });
  if (edition !== 'us')
    for (const c of profile.citations[language]) add({ t: 'text', indent: true, text: `- ${c}` });
  if (terrain && analysis.vertical.some((v) => v.ground))
    add({
      t: 'text',
      text: `${t('terrain.note', { base: num(terrain.baseM, 1) })} ${TERRAIN_ATTRIBUTION}`,
    });
  if (horizontal.range) add({ t: 'text', text: t('a2.hs', { range: horizontal.range }) });
  if (vertical.range)
    add({
      t: 'text',
      text: t('a2.vs', {
        azimuths: analysis.vertical.map((v) => num(v.azimuthDeg)).join(', '),
        range: vertical.range,
      }),
    });
  if (charts.range)
    add({
      t: 'text',
      text: t('a2.charts', {
        heights: chartHeights.map((v) => num(v)).join(', '),
        range: charts.range,
      }),
    });
  if (on.tables && analysis.tables.length > 0)
    add({
      t: 'text',
      text:
        analysis.tables.length > 1
          ? t('a2.tables', { last: analysis.tables.length + 1 })
          : t('a2.table'),
    });

  table = 1;
  if (on.sourceData) {
    const data = active.map((i) => ({ i, b: powerBudget(i) }));
    add(
      {
        t: 'table',
        caption: `${t('t1.no')} ${t('t1.title')}`,
        head: [
          t('t1.antenna'),
          t('t1.tx'),
          t('t1.count'),
          t('item10.power'),
          t('item10.freq'),
          t('item11.gain'),
          t('t1.az'),
          t('t1.tilt'),
          t('t1.height'),
        ],
        rows: data.map(({ i }) => [
          i.antenna.name,
          i.transmitterName || '-',
          count(i),
          powers(i),
          freqs(i),
          num(i.antenna.gainDbi),
          num(i.radiationAzimuthDeg, 1),
          num(i.mechanicalTiltDeg, 1),
          num(i.heightM),
        ]),
      },
      {
        t: 'table',
        caption: t('t1.cont'),
        head: [
          t('t1.antenna'),
          t('t1.feeder'),
          t('t1.length'),
          t('t1.att'),
          t('t1.eff'),
          t('t1.extra'),
          t('t1.lossdb'),
          t('t1.losstimes'),
          t('t1.input'),
          t('t1.bhz'),
        ],
        rows: data.map(({ i, b }) => [
          i.antenna.name,
          i.feederName || '-',
          num(i.feederLengthM),
          num(i.feederLossDbPerM, 4),
          num(10 ** (-b.mismatchLossDb / 10), 3),
          num(i.additionalLossDb + i.combinerLossDb + i.jumperCount * i.jumperLossDb),
          num(b.totalLossDb, 3),
          num(1 / b.efficiency, 3),
          num(b.antennaInputPowerW, 3),
          num(searchBounds(prepare([i], profile))?.radiusM ?? 0, 1),
        ]),
      },
    );
  }
  if (analysis.fullPower) {
    const reach = (zone: typeof z.protectionZone) => num(zone.exists ? zone.maxDistanceM : 0, 1);
    add(
      {
        t: 'table',
        caption: t('avg.title'),
        head: [t('t1.antenna'), t('avg.freq'), t('avg.duty'), t('avg.reduction'), t('avg.basis')],
        rows: active.flatMap((i) =>
          i.channels
            .filter((c) => c.enabled && averagingOf(c, profile) < 1)
            .map((c) => [
              i.antenna.name,
              num(c.frequencyMHz, 4),
              num(c.dutyCycle, 3),
              profile.averaging === 'full' ? num(c.powerReduction, 3) : '-',
              c.averagingBasis,
            ]),
        ),
      },
      {
        t: 'text',
        text: t('avg.zones', {
          spz: reach(analysis.fullPower.protectionZone),
          rdz: reach(analysis.fullPower.restrictionZone),
        }),
      },
    );
  }
  add(...horizontal.blocks, ...vertical.blocks, ...charts.blocks);
  if (on.tables && analysis.tables.length > 0) {
    add({ t: 'heading', level: 2, text: t('t2.title'), align: 'center' });
    for (const tab of analysis.tables)
      add({
        t: 'table',
        caption: t('t2.caption', { n: ++table, azimuth: num(tab.azimuthDeg) }),
        head: ['R \\ H', ...tab.heightsM.map((v) => num(v))],
        rows: tab.distancesM.map((d, k) => [num(d), ...tab.rows[k]!.map((c) => sig(c.sUwPerCm2))]),
      });
  }
  const measured = project.controlPoints.some((c) => c.measuredUwPerCm2 !== null);
  if (on.controlPoints && project.controlPoints.length > 0)
    add(
      { t: 'heading', level: 2, text: t('cp.title'), align: 'center' },
      {
        t: 'table',
        caption: t('cp.table', { n: ++table }),
        head: [
          '№',
          t('cp.desc'),
          t('cp.r'),
          t('cp.h'),
          t('cp.az'),
          t('cp.s'),
          t('cp.ratio'),
          ...(measured ? [t('cp.measured'), t('cp.difference')] : []),
        ],
        rows: project.controlPoints.map((c, k) => {
          const r = analysis.points[k]!;
          return [
            String(k + 1),
            c.description || '-',
            num(c.distanceM),
            num(c.heightM),
            num(c.azimuthDeg, 1),
            sig(r.sUwPerCm2),
            sig(r.ratio),
            ...(measured
              ? c.measuredUwPerCm2 === null
                ? ['-', '-']
                : [
                    sig(c.measuredUwPerCm2),
                    r.sUwPerCm2 > 0 ? sig(c.measuredUwPerCm2 / r.sUwPerCm2) : '-',
                  ]
              : []),
          ];
        }),
      },
    );

  const dishRows = analysis.points.flatMap((p, k) =>
    p.dishes.map((d) => [
      String(k + 1),
      project.installations.find((i) => i.id === d.installationId)?.antenna.name ?? '-',
      d.sUwPerCm2 === null ? t('dish.outside') : sig(d.sUwPerCm2),
    ]),
  );
  if (on.controlPoints && dishRows.length > 0)
    add(
      {
        t: 'table',
        caption: t('dish.table', { n: ++table }),
        head: [t('dish.point'), t('t1.antenna'), t('cp.s')],
        rows: dishRows,
      },
      { t: 'text', text: t('dish.note') },
    );

  const records = project.controlPoints
    .map((c, k) => ({ c, k }))
    .filter(({ c }) => c.measuredUwPerCm2 !== null);
  if (on.controlPoints && records.length > 0)
    add(
      {
        t: 'table',
        caption: t('ms.table', { n: ++table }),
        head: ['№', t('cp.desc'), t('ms.instrument'), t('ms.date'), t('ms.value'), t('ms.change')],
        rows: records.map(({ c, k }) => {
          const s = analysis.points[k]!.sUwPerCm2;
          const change = s > 0 ? (c.measuredUwPerCm2! / s - 1) * 100 : null;
          const spread = c.uncertaintyPercent === null ? '' : ` ± ${num(c.uncertaintyPercent)} %`;
          return [
            String(k + 1),
            c.description || '-',
            c.instrument || '-',
            c.measuredOn ? formatDate(c.measuredOn, language) : '-',
            `${sig(c.measuredUwPerCm2!)}${spread}`,
            change === null ? '-' : `${change > 0 ? '+' : ''}${num(change, 0)} %`,
          ];
        }),
      },
      { t: 'text', text: t('ms.note') },
    );
  const search = project.buildingSearch;
  if (on.buildings && search && site.position) {
    const byId = new Map(project.buildings.map((b) => [b.id, b]));
    const found = analysis.buildings.items.map((r) => ({
      r,
      b: byId.get(r.id)!,
      status: buildingStatus(r),
    }));
    const above = found.filter((x) => x.status === 'exceeds');
    const unknown = found.filter((x) => x.status === 'unknown');
    const within = found.filter((x) => x.status === 'within').length;
    add(
      { t: 'heading', level: 2, text: t('bld.title'), align: 'center' },
      {
        t: 'text',
        text: t('bld.summary', {
          radius: num(search.radiusM, 0),
          total: found.length,
          above: above.length,
          unknown: unknown.length,
          within,
        }),
      },
    );
    if (!coversZone(search, site.position, analysis.buildings.zoneRadiusM))
      add({ t: 'text', text: t('bld.incomplete') });
    const name = (b: { name: string; id: string }) => b.name || `OSM ${b.id}`;
    if (above.length > 0)
      add({
        t: 'table',
        caption: t('bld.above', { n: ++table }),
        head: ['№', t('bld.name'), t('bld.h'), t('bld.inside'), t('bld.roof'), t('bld.from')],
        rows: above.map(({ b, r }, k) => [
          String(k + 1),
          name(b),
          `${b.heightSource === 'levels' ? '≈ ' : ''}${num(b.heightM!, 1)}`,
          sig(r.inside!),
          sig(r.roof!),
          num(r.exceedsFromM!, 1),
        ]),
      });
    if (unknown.length > 0)
      add({
        t: 'table',
        caption: t('bld.unknown', { n: ++table }),
        head: ['№', t('bld.name'), t('bld.from')],
        rows: unknown.map(({ b, r }, k) => [String(k + 1), name(b), num(r.exceedsFromM!, 1)]),
      });
    add({ t: 'text', text: `${t('bld.note')} ${OSM_ATTRIBUTION}` });
  }

  if (on.comparison && analysis.baseline)
    add(
      ...comparisonBlocks(project, analysis.zones, analysis.baseline, edition, {
        table: () => ++table,
        figure: () => ++figure,
      }),
    );

  if (on.sitePlan) {
    add(
      { t: 'break' },
      { t: 'heading', level: 2, text: t('a3.no'), align: 'right' },
      { t: 'heading', level: 1, text: t('a3.title', { site: site.name }), align: 'center' },
    );
    if (map)
      add(
        { t: 'text', text: t('a3.scale', { scale: map.scale }), align: 'center' },
        { t: 'map', caption: map.attribution, image: map },
      );
    else
      add({
        t: 'figure',
        caption: '',
        drawing: outlineDrawing({
          layers: [
            {
              label: t('zone.rdz'),
              polygons: z.restrictionZone.polygons,
              color: ZONE_COLORS.restriction,
            },
            {
              label: t('zone.spz'),
              polygons: z.protectionZone.polygons,
              color: ZONE_COLORS.protection,
            },
          ],
          markers: [
            ...markers,
            ...project.controlPoints.map((c, k) => ({
              ...polarToXY(c.distanceM, c.azimuthDeg),
              label: `${t('cp.short')} ${k + 1}`,
            })),
          ],
          xLabel: `X, ${units.m}`,
          yLabel: `Y, ${units.m}`,
          format: num,
        }),
      });
    add({ t: 'text', text: `${t('a3.red')} ${t('a3.blue')}` });
  }
  return { language, title: `${t('title')} - ${site.name}`, blocks };
}
