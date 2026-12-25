import { Alert, Loader, Modal, Select, Stack, Table } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { calculate } from '../../calc/client';
import { getProfile } from '../../domain/norms';
import type { Project } from '../../domain/schema';
import type { ZonesResult } from '../../engine';
import { useT } from '../../i18n';
import { describeError } from '../../ui/toasts';

type Outcome = { zones: ZonesResult } | { error: unknown } | null;

function useZones(project: Project | undefined): Outcome {
  const [state, setState] = useState<{ project: Project; outcome: Outcome } | null>(null);
  useEffect(() => {
    if (!project) return;
    const run = calculate(
      {
        installations: project.installations,
        controlPoints: [],
        profile: getProfile(project.calculation.normProfileId),
        accuracyM: project.calculation.accuracyM,
      },
      { kind: 'zones' },
    );
    let active = true;
    run.result.then(
      (zones) => active && setState({ project, outcome: { zones } }),
      (error: unknown) => active && setState({ project, outcome: { error } }),
    );
    return () => {
      active = false;
      run.cancel();
    };
  }, [project]);
  return state && state.project === project ? state.outcome : null;
}

/** Shows the zones of two stored projects side by side, for example before and after a change. */
export function CompareProjects({
  projects,
  onClose,
}: {
  projects: Project[];
  onClose: () => void;
}) {
  const { t, num, sig, az } = useT();
  const [ids, setIds] = useState([projects[0]!.id, projects[1]!.id]);
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const results = [useZones(byId.get(ids[0]!)), useZones(byId.get(ids[1]!))];
  const data = projects.map((p) => ({ value: p.id, label: p.site.name || t('projects.untitled') }));
  const row = (label: string, f: (z: ZonesResult) => string) => (
    <Table.Tr>
      <Table.Th>{label}</Table.Th>
      {results.map((r, i) => (
        // oxlint-disable-next-line react/no-array-index-key
        <Table.Td key={i}>
          {r === null ? <Loader size="xs" /> : 'zones' in r ? f(r.zones) : '-'}
        </Table.Td>
      ))}
    </Table.Tr>
  );
  const extent = (z: ZonesResult['protectionZone']) =>
    z.exists
      ? t('zone.extent', { distance: num(z.maxDistanceM, 1), azimuth: az(z.maxAzimuthDeg) })
      : t('zone.absent');
  return (
    <Modal
      opened
      onClose={onClose}
      size="xl"
      title={t('projects.compare')}
      closeButtonProps={{ 'aria-label': t('common.close') }}
    >
      <Stack>
        {results.map((r, i) => {
          if (!r || !('error' in r)) return null;
          const { key, params } = describeError(r.error);
          // oxlint-disable-next-line react/no-array-index-key
          return (
            <Alert key={i} color="red">
              {t(key, params)}
            </Alert>
          );
        })}
        <Table>
          <Table.Tbody>
            <Table.Tr>
              <Table.Th>{t('nav.projects')}</Table.Th>
              {[0, 1].map((i) => (
                <Table.Td key={i}>
                  <Select
                    aria-label={`${t('nav.projects')} ${i + 1}`}
                    allowDeselect={false}
                    data={data}
                    value={ids[i]!}
                    onChange={(v) => setIds((old) => old.map((x, k) => (k === i && v ? v : x)))}
                  />
                </Table.Td>
              ))}
            </Table.Tr>
            {row(t('zone.spz'), (z) => extent(z.protectionZone))}
            {row(t('zone.rdz'), (z) => extent(z.restrictionZone))}
            {row(t('zone.bhz'), (z) =>
              z.hazardHeights
                ? t('zone.heights', {
                    min: num(z.hazardHeights.minM, 1),
                    max: num(z.hazardHeights.maxM, 1),
                  })
                : t('zone.absent'),
            )}
            {row(t('zone.groundMax'), (z) =>
              t('zone.groundValue', {
                s: sig(z.groundMax.sUwPerCm2),
                percent: sig(z.groundMax.ratio * 100),
              }),
            )}
          </Table.Tbody>
        </Table>
      </Stack>
    </Modal>
  );
}
