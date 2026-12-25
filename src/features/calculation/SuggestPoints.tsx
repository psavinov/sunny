import { Button, Checkbox, Modal, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { xyToPolar } from '../../domain/angles';
import type { ControlPoint, Project } from '../../domain/schema';
import { buildingStatus, type BuildingsResult, type ZonesResult } from '../../engine';
import { useT, type UiKey } from '../../i18n';
import { roundPolar } from '../../map/geo';
import { projectStore } from '../../state/projectStore';
import { useResults } from '../../state/results';
import { showError } from '../../ui/toasts';

export interface Suggestion {
  key: UiKey;
  /** Address of the building. */
  name?: string;
  distanceM: number;
  azimuthDeg: number;
  heightM: number;
}

/** The strongest point at 2 m and the farthest points of both zones. */
export function suggestPoints(z: ZonesResult): Suggestion[] {
  const out: Suggestion[] = [];
  if (z.groundMax.ratio > 0)
    out.push({
      key: 'cp.suggestMax',
      ...roundPolar(xyToPolar(z.groundMax.x, z.groundMax.y)),
      heightM: 2,
    });
  if (z.protectionZone.exists)
    out.push({
      key: 'cp.suggestSpz',
      ...roundPolar({
        distanceM: z.protectionZone.maxDistanceM,
        azimuthDeg: z.protectionZone.maxAzimuthDeg,
      }),
      heightM: 2,
    });
  if (z.restrictionZone.exists && z.hazardHeights)
    out.push({
      key: 'cp.suggestRdz',
      ...roundPolar({
        distanceM: z.restrictionZone.maxDistanceM,
        azimuthDeg: z.restrictionZone.maxAzimuthDeg,
      }),
      heightM: Math.round(Math.max(2, z.restrictionZone.maxHeightM) * 10) / 10,
    });
  return out;
}

const MAX_BUILDINGS = 10;

/** The strongest point of each building above the limit, the worst buildings first. */
export function suggestBuildingPoints(
  r: BuildingsResult,
  names: Map<string, string>,
): Suggestion[] {
  const top = (b: BuildingsResult['items'][number]) => Math.max(b.inside ?? 0, b.roof ?? 0);
  return r.items
    .filter((b) => buildingStatus(b) === 'exceeds')
    .sort((a, b) => top(b) - top(a))
    .slice(0, MAX_BUILDINGS)
    .flatMap((b) =>
      b.worst
        ? [
            {
              key: 'cp.suggestBuilding' as const,
              name: names.get(b.id) || `OSM ${b.id}`,
              ...roundPolar(xyToPolar(b.worst.x, b.worst.y)),
              heightM: Math.round(b.worst.z * 10) / 10,
            },
          ]
        : [],
    );
}

export function SuggestPoints({ project }: { project: Project }) {
  const { t, num } = useT();
  const run = useResults((s) => s.run);
  const [items, setItems] = useState<(Suggestion & { use: boolean })[] | null>(null);
  const text = (s: Suggestion) => t(s.key, s.name ? { name: s.name } : {});
  const find = async () => {
    const zones = await run(project, { kind: 'zones' });
    if (!zones) return;
    const found = suggestPoints(zones);
    if (project.buildings.length > 0) {
      const buildings = await run(project, { kind: 'buildings' });
      if (!buildings) return;
      const names = new Map(project.buildings.map((b) => [b.id, b.name]));
      found.push(...suggestBuildingPoints(buildings, names));
    }
    setItems(found.map((s) => ({ ...s, use: true })));
  };
  const start = () => void find().catch(showError);
  const accept = () => {
    for (const { use, ...s } of items ?? [])
      if (use) {
        const { key: _k, name: _n, ...p } = s;
        projectStore
          .getState()
          .addControlPoint({ ...p, description: text(s), measuredUwPerCm2: null } satisfies Omit<
            ControlPoint,
            'id'
          >);
      }
    setItems(null);
  };
  return (
    <>
      <Button variant="default" onClick={start}>
        {t('cp.suggest')}
      </Button>
      <Modal
        opened={items !== null}
        onClose={() => setItems(null)}
        title={t('cp.suggest')}
        closeButtonProps={{ 'aria-label': t('common.close') }}
      >
        <Stack>
          <Text size="sm">{t(items?.length === 0 ? 'zone.absent' : 'cp.suggestText')}</Text>
          {items?.map((s, k) => (
            <Checkbox
              key={k}
              checked={s.use}
              label={`${text(s)}: R = ${num(s.distanceM, 1)}, ${num(s.azimuthDeg, 1)}°, H = ${num(s.heightM, 1)}`}
              onChange={(e) => {
                const use = e.currentTarget.checked;
                setItems((old) => old!.map((x) => (x === s ? { ...x, use } : x)));
              }}
            />
          ))}
          <Button onClick={accept} disabled={!items?.some((s) => s.use)}>
            {t('common.add')}
          </Button>
        </Stack>
      </Modal>
    </>
  );
}
