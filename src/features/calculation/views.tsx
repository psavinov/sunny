import { Button, Card, Group, Loader, Select, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import { lazy, Suspense, useMemo, useState } from 'react';
import { polarToXY } from '../../domain/angles';
import { createControlPoint } from '../../domain/factory';
import { getProfile } from '../../domain/norms';
import type { Project } from '../../domain/schema';
import type {
  ChartResult,
  DistanceHeightTable,
  HorizontalResult,
  VerticalResult,
  ZonesResult,
} from '../../engine';
import { useT } from '../../i18n';
import { formatFrequencyRange } from '../../i18n/format';
import { collection, lonLatToPolar, polygonFeature, roundPolar } from '../../map/geo';
import { zoneCollection } from '../../map/layers';
import {
  chartDrawing,
  LINE_COLORS,
  outlineDrawing,
  toSvg,
  ZONE_COLORS,
  type Drawing,
} from '../../report/drawing';
import { projectStore } from '../../state/projectStore';
import { DrawingView } from '../../ui/DrawingView';
import { saveFile, toCsv } from '../../ui/files';

const SiteMap = lazy(() => import('../../map/SiteMap'));

const markersOf = (p: Project) =>
  p.installations.flatMap((i, k) =>
    i.enabled
      ? [
          {
            ...polarToXY(i.distanceM, i.positionAzimuthDeg),
            label: String(k + 1),
            azimuthDeg: i.radiationAzimuthDeg,
          },
        ]
      : [],
  );

function Figure({ drawing, label, name }: { drawing: Drawing; label: string; name: string }) {
  const { t } = useT();
  return (
    <Stack gap="xs">
      <DrawingView drawing={drawing} label={label} />
      <Group>
        <Button
          size="compact-sm"
          variant="default"
          onClick={() => saveFile(toSvg(drawing), `${name}.svg`, 'image/svg+xml')}
        >
          {t('calc.exportSvg')}
        </Button>
      </Group>
    </Stack>
  );
}

export function ZonesView({ project, zones }: { project: Project; zones: ZonesResult }) {
  const { t, num, sig, az, language } = useT();
  const { position } = project.site;
  const geo = useMemo(() => (position ? zoneCollection(position, zones) : null), [position, zones]);
  const extent = (z: ZonesResult['protectionZone']) =>
    z.exists
      ? t('zone.extent', { distance: num(z.maxDistanceM, 1), azimuth: az(z.maxAzimuthDeg) })
      : t('zone.absent');
  const h = zones.hazardHeights;
  const cards: [string, string, string | null][] = [
    [t('zone.spz'), extent(zones.protectionZone), ZONE_COLORS.protection],
    [t('zone.rdz'), extent(zones.restrictionZone), ZONE_COLORS.restriction],
    [
      t('zone.bhz'),
      h ? t('zone.heights', { min: num(h.minM, 1), max: num(h.maxM, 1) }) : t('zone.absent'),
      null,
    ],
    [
      t('zone.groundMax'),
      t('zone.groundValue', {
        s: sig(zones.groundMax.sUwPerCm2),
        percent: sig(zones.groundMax.ratio * 100),
      }),
      null,
    ],
  ];
  const drawing = useMemo(
    () =>
      outlineDrawing({
        layers: [
          {
            label: language === 'ru' ? 'ЗОЗ' : 'RDZ',
            polygons: zones.restrictionZone.polygons,
            color: ZONE_COLORS.restriction,
          },
          {
            label: language === 'ru' ? 'СЗЗ' : 'SPZ',
            polygons: zones.protectionZone.polygons,
            color: ZONE_COLORS.protection,
          },
        ],
        markers: markersOf(project),
        xLabel: 'X, m',
        yLabel: 'Y, m',
        format: (v) => num(v),
      }),
    [zones, project, num, language],
  );
  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
        {cards.map(([title, text, color]) => (
          <Card key={title} withBorder style={color ? { borderLeft: `6px solid ${color}` } : {}}>
            <Text size="sm" c="dimmed">
              {title}
            </Text>
            <Text fw={600}>{text}</Text>
          </Card>
        ))}
      </SimpleGrid>
      {position ? (
        <Suspense fallback={<Loader />}>
          <SiteMap
            position={position}
            zones={geo}
            installations={project.installations}
            controlPoints={project.controlPoints}
            radiusM={Math.max(50, zones.restrictionZone.maxDistanceM)}
            hint={t('map.clickPoint')}
            onPick={(p) =>
              projectStore.getState().addControlPoint({
                ...createControlPoint(),
                ...roundPolar(lonLatToPolar(position, [p.longitude, p.latitude])),
                description: t('cp.new', { n: project.controlPoints.length + 1 }),
              })
            }
            onMovePoint={(id, p) =>
              projectStore
                .getState()
                .updateControlPoint(
                  id,
                  roundPolar(lonLatToPolar(position, [p.longitude, p.latitude])),
                )
            }
          />
        </Suspense>
      ) : null}
      {geo ? (
        <Group>
          <Button
            size="compact-sm"
            variant="default"
            onClick={() => saveFile(JSON.stringify(geo), 'zones.geojson', 'application/geo+json')}
          >
            {t('calc.exportGeo')}
          </Button>
        </Group>
      ) : null}
      <Figure drawing={drawing} label={t('calc.zones')} name="zones" />
    </Stack>
  );
}

export function HorizontalView({
  project,
  result,
}: {
  project: Project;
  result: HorizontalResult[];
}) {
  const { t, num } = useT();
  const { position } = project.site;
  const drawing = useMemo(
    () =>
      outlineDrawing({
        layers: result.map((r) => ({
          label: `H = ${num(r.heightM)}`,
          polygons: r.outline.polygons,
        })),
        markers: markersOf(project),
        xLabel: 'X, m',
        yLabel: 'Y, m',
        format: (v) => num(v),
      }),
    [result, project, num],
  );
  const geo = position
    ? collection(
        result.map((r, i) =>
          polygonFeature(position, r.outline.polygons, {
            heightM: r.heightM,
            color: LINE_COLORS[i % LINE_COLORS.length]!,
          }),
        ),
      )
    : null;
  return (
    <Stack>
      <Figure drawing={drawing} label={t('calc.horizontal')} name="horizontal" />
      {geo ? (
        <Group>
          <Button
            size="compact-sm"
            variant="default"
            onClick={() =>
              saveFile(JSON.stringify(geo), 'horizontal.geojson', 'application/geo+json')
            }
          >
            {t('calc.exportGeo')}
          </Button>
        </Group>
      ) : null}
    </Stack>
  );
}

export function VerticalView({ project, result }: { project: Project; result: VerticalResult }) {
  const { t, num } = useT();
  const level = getProfile(project.calculation.normProfileId).groundLevelHeightM;
  const drawing = useMemo(
    () =>
      outlineDrawing({
        layers: [{ label: `${num(result.azimuthDeg)}°`, polygons: result.outline.polygons }],
        ground: { levelM: level, label: `${num(level)} m` },
        xLabel: 'R, m',
        yLabel: 'H, m',
        format: (v) => num(v),
      }),
    [result, level, num],
  );
  return (
    <Figure drawing={drawing} label={t('calc.vertical')} name={`vertical-${result.azimuthDeg}`} />
  );
}

export function ChartsView({
  project,
  result,
  log,
}: {
  project: Project;
  result: ChartResult;
  log: boolean;
}) {
  const { t, num, sig, language } = useT();
  const bands = getProfile(project.calculation.normProfileId).bands;
  return (
    <Stack>
      {bands.map((b) => {
        const series = result.series.filter((s) => s.bandId === b.id);
        if (series.length === 0) return null;
        const label = t('calc.band', { range: formatFrequencyRange(b.fromMHz, b.toMHz, language) });
        const isS = b.limit.quantity === 'S';
        const drawing = chartDrawing({
          series,
          log,
          limit:
            b.limit.quantity === 'S'
              ? b.limit.limitUwPerCm2
              : b.limit.quantity === 'E'
                ? b.limit.limitVPerM
                : null,
          limitLabel: t('calc.limit'),
          xLabel: 'R, m',
          yLabel: t(isS ? 'calc.s' : 'calc.e'),
          heightLabel: (h) => `H = ${num(h)}`,
          format: sig,
        });
        return (
          <Stack key={b.id} gap="xs">
            <Text fw={600}>{label}</Text>
            <Figure drawing={drawing} label={label} name={`chart-${b.id}-${result.azimuthDeg}`} />
            <Group>
              <Button
                size="compact-sm"
                variant="default"
                onClick={() =>
                  saveFile(
                    toCsv([
                      ['R, m', ...series.map((s) => `H = ${num(s.heightM)} m, ${s.unit}`)],
                      ...series[0]!.distancesM.map((d, i) => [
                        num(d),
                        ...series.map((s) => num(s.values[i]!, 6)),
                      ]),
                    ]),
                    `chart-${b.id}.csv`,
                    'text/csv',
                  )
                }
              >
                {t('calc.exportCsv')}
              </Button>
            </Group>
          </Stack>
        );
      })}
    </Stack>
  );
}

export function TableView({ result }: { result: DistanceHeightTable }) {
  const { t, num, sig } = useT();
  const [quantity, setQuantity] = useState<'s' | 'ratio'>('s');
  const value = (c: DistanceHeightTable['rows'][number][number]) =>
    quantity === 's' ? c.sUwPerCm2 : c.ratio;
  const csv = () =>
    toCsv([
      ['R \\ H, m', ...result.heightsM.map((h) => num(h))],
      ...result.distancesM.map((d, i) => [num(d), ...result.rows[i]!.map((c) => num(value(c), 6))]),
    ]);
  return (
    <Stack>
      <Group align="end">
        <Select
          w={220}
          label={t('calc.quantity')}
          allowDeselect={false}
          value={quantity}
          onChange={(v) => setQuantity(v as 's' | 'ratio')}
          data={[
            { value: 's', label: t('calc.s') },
            { value: 'ratio', label: t('calc.ratio') },
          ]}
        />
        <Button
          variant="default"
          onClick={() => saveFile(csv(), `table-${result.azimuthDeg}.csv`, 'text/csv')}
        >
          {t('calc.exportCsv')}
        </Button>
      </Group>
      <Table.ScrollContainer
        minWidth={500}
        maxHeight={600}
        scrollAreaProps={{
          viewportProps: { tabIndex: 0, role: 'group', 'aria-label': t('calc.table') },
        }}
      >
        <Table striped stickyHeader>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>R \ H, m</Table.Th>
              {result.heightsM.map((h) => (
                <Table.Th key={h}>{num(h)}</Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {result.distancesM.map((d, i) => (
              <Table.Tr key={d}>
                <Table.Th>{num(d)}</Table.Th>
                {result.rows[i]!.map((c, k) => (
                  <Table.Td
                    key={result.heightsM[k]!}
                    {...(c.ratio > 1
                      ? { c: 'var(--sunny-danger)', fw: 700, title: t('calc.exceeds') }
                      : {})}
                  >
                    {sig(value(c))}
                    {c.ratio > 1 ? ' !' : ''}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
