import { Button, Checkbox, Modal, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { xyToPolar } from '../../domain/angles';
import type { ControlPoint, Project } from '../../domain/schema';
import type { ZonesResult } from '../../engine';
import { useT, type UiKey } from '../../i18n';
import { roundPolar } from '../../map/geo';
import { projectStore } from '../../state/projectStore';
import { useResults } from '../../state/results';
import { showError } from '../../ui/toasts';

export interface Suggestion {
  key: UiKey;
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

export function SuggestPoints({ project }: { project: Project }) {
  const { t, num } = useT();
  const run = useResults((s) => s.run);
  const [items, setItems] = useState<(Suggestion & { use: boolean })[] | null>(null);
  const start = () =>
    void run(project, { kind: 'zones' }).then(
      (z) => z && setItems(suggestPoints(z).map((s) => ({ ...s, use: true }))),
      showError,
    );
  const accept = () => {
    for (const { key, use, ...p } of items ?? [])
      if (use)
        projectStore
          .getState()
          .addControlPoint({ ...p, description: t(key), measuredUwPerCm2: null } satisfies Omit<
            ControlPoint,
            'id'
          >);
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
          {items?.map((s) => (
            <Checkbox
              key={s.key}
              checked={s.use}
              label={`${t(s.key)}: R = ${num(s.distanceM, 1)}, ${num(s.azimuthDeg, 1)}°, H = ${num(s.heightM, 1)}`}
              onChange={(e) => {
                const use = e.currentTarget.checked;
                setItems((old) => old!.map((x) => (x.key === s.key ? { ...x, use } : x)));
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
