import { Alert, Badge, Button, Group, Loader, Stack, Table, Text } from '@mantine/core';
import { lazy, Suspense, useMemo, useState } from 'react';
import type { Project } from '../../domain/schema';
import { buildingStatus, type BuildingsResult, type BuildingStatus } from '../../engine';
import { useT, type UiKey } from '../../i18n';
import { BusyError, coversZone, findBuildings, MAX_SEARCH_RADIUS_M } from '../../map/buildings';
import { buildingCollection } from '../../map/layers';
import { projectStore } from '../../state/projectStore';
import { useResults } from '../../state/results';
import { Empty, NumericInput } from '../../ui/fields';
import { showError, useToasts } from '../../ui/toasts';

const SiteMap = lazy(() => import('../../map/SiteMap'));

const ORDER: BuildingStatus[] = ['exceeds', 'unknown', 'within', 'outside'];
const LOOK: Record<BuildingStatus, { badge: string; line: string; key: UiKey }> = {
  exceeds: { badge: 'red', line: '#e03131', key: 'calc.exceeds' },
  unknown: { badge: 'yellow', line: '#e67700', key: 'bld.unknown' },
  within: { badge: 'green', line: '#2f9e44', key: 'calc.within' },
  outside: { badge: 'gray', line: '#868e96', key: 'bld.outside' },
};

export function BuildingsView({
  project,
  result,
  outdated,
}: {
  project: Project;
  result: BuildingsResult | null;
  outdated: boolean;
}) {
  const { t, num, sig } = useT();
  const run = useResults((s) => s.run);
  const [busy, setBusy] = useState(false);
  const { buildings, buildingSearch: search } = project;
  const { position } = project.site;

  const load = async () => {
    if (!position) return;
    const { show } = useToasts.getState();
    setBusy(true);
    try {
      const zones = await run(project, { kind: 'zones' });
      if (!zones) return;
      if (!zones.restrictionZone.exists) return show('bld.noZone');
      const radiusM = Math.min(
        MAX_SEARCH_RADIUS_M,
        Math.ceil(zones.restrictionZone.maxDistanceM + 2 * project.calculation.accuracyM),
      );
      let found;
      try {
        found = await findBuildings(position, radiusM);
      } catch (e) {
        console.warn('Buildings:', e);
        return show(e instanceof BusyError ? 'bld.busy' : 'bld.failed', {}, 'error');
      }
      const store = projectStore.getState();
      // Another project can be open by now, or the centre can have moved.
      if (store.project?.id !== project.id) return;
      store.setBuildings(found, { ...position, radiusM, loadedOn: new Date().toISOString() });
      const updated = projectStore.getState().project;
      if (updated) await run(updated, { kind: 'buildings' });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const rows = useMemo(() => {
    const byId = new Map(result?.items.map((r) => [r.id, r]));
    return buildings
      .flatMap((b) => {
        const r = byId.get(b.id);
        return r ? [{ b, r, status: buildingStatus(r) }] : [];
      })
      .sort(
        (a, c) =>
          ORDER.indexOf(a.status) - ORDER.indexOf(c.status) ||
          (a.r.exceedsFromM ?? 0) - (c.r.exceedsFromM ?? 0),
      );
  }, [buildings, result]);
  const shown = rows.filter((x) => x.status !== 'outside');
  const geo = useMemo(
    () => buildingCollection(rows.map(({ b, status }) => ({ b, color: LOOK[status].line }))),
    [rows],
  );
  const label = (name: string, i: number) => name || t('bld.unnamed', { n: i + 1 });

  if (!position) return <Empty>{t('bld.noPosition')}</Empty>;
  return (
    <Stack>
      <Group>
        <Button variant="default" loading={busy} onClick={() => void load()}>
          {t(search ? 'bld.reload' : 'bld.load')}
        </Button>
        <Text size="sm" c="dimmed">
          {t('bld.hint')}
        </Text>
      </Group>
      {search && result && !coversZone(search, position, result.zoneRadiusM) ? (
        <Alert color="red">{t('bld.incomplete', { radius: num(search.radiusM, 0) })}</Alert>
      ) : null}
      {search ? (
        <Text>
          {t('bld.count', {
            total: buildings.length,
            radius: num(search.radiusM, 0),
            zone: result ? shown.length : '-',
          })}
        </Text>
      ) : null}
      {result && rows.length > 0 ? (
        <Suspense fallback={<Loader />}>
          <SiteMap
            position={position}
            zones={geo}
            installations={project.installations}
            radiusM={Math.max(50, result.zoneRadiusM)}
          />
        </Suspense>
      ) : null}
      {shown.length > 0 ? (
        <Table.ScrollContainer minWidth={900}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>№</Table.Th>
                <Table.Th>{t('bld.name')}</Table.Th>
                <Table.Th>{t('bld.height')}</Table.Th>
                <Table.Th>{t('bld.source')}</Table.Th>
                <Table.Th>{t('bld.inside')}</Table.Th>
                <Table.Th>{t('bld.roof')}</Table.Th>
                <Table.Th>{t('bld.from')}</Table.Th>
                <Table.Th>{t('bld.status')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map(({ b, r, status }, i) => (
                <Table.Tr key={b.id}>
                  <Table.Td>{i + 1}</Table.Td>
                  <Table.Td>{label(b.name, i)}</Table.Td>
                  <Table.Td>
                    <NumericInput
                      hideLabel
                      label={`${t('bld.height')}: ${label(b.name, i)}`}
                      min={0.1}
                      max={1000}
                      value={b.heightM}
                      onClear={() => projectStore.getState().setBuildingHeight(b.id, null)}
                      onCommit={(v) => projectStore.getState().setBuildingHeight(b.id, v)}
                    />
                  </Table.Td>
                  <Table.Td>{b.heightM === null ? '-' : t(`bld.${b.heightSource}`)}</Table.Td>
                  <Table.Td>{outdated || r.inside === null ? '-' : sig(r.inside)}</Table.Td>
                  <Table.Td>{outdated || r.roof === null ? '-' : sig(r.roof)}</Table.Td>
                  <Table.Td>
                    {outdated || r.exceedsFromM === null ? '-' : num(r.exceedsFromM, 1)}
                  </Table.Td>
                  <Table.Td>
                    {outdated ? (
                      '-'
                    ) : (
                      <Badge color={LOOK[status].badge} variant="light" miw="max-content">
                        {t(LOOK[status].key)}
                      </Badge>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : null}
      {search ? (
        <Text size="sm" c="dimmed">
          {t('bld.note')}
        </Text>
      ) : null}
    </Stack>
  );
}
