import { Loader, Stack, Text } from '@mantine/core';
import { lazy, Suspense, useMemo } from 'react';
import type { Project } from '../../domain/schema';
import type { VolumeResult } from '../../engine';
import { useT } from '../../i18n';
import { volumeCollection } from '../../map/layers';
import { Empty } from '../../ui/fields';

const SiteMap = lazy(() => import('../../map/SiteMap'));

export function VolumeView({ project, result }: { project: Project; result: VolumeResult }) {
  const { t, num } = useT();
  const { position } = project.site;
  const { buildings } = project;
  const volume = useMemo(
    () => (position ? volumeCollection(position, result, buildings) : null),
    [position, result, buildings],
  );
  if (!position) return <Empty>{t('bld.noPosition')}</Empty>;
  const [low, high] = [result.slabs[0], result.slabs.at(-1)];
  if (!low || !high) return <Text>{t('zone.absent')}</Text>;
  const radiusM = result.slabs
    .flatMap((s) => s.polygons.flatMap((p) => p[0]!))
    .reduce((a, [x, y]) => Math.max(a, Math.hypot(x, y)), 50);
  return (
    <Stack>
      <Text>{t('volume.text', { min: num(low.fromM, 1), max: num(high.toM, 1) })}</Text>
      <Suspense fallback={<Loader />}>
        <SiteMap
          position={position}
          installations={project.installations}
          volume={volume}
          radiusM={radiusM}
        />
      </Suspense>
      <Text size="sm" c="dimmed">
        {t('volume.note')}
      </Text>
    </Stack>
  );
}
