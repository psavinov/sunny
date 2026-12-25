import { Alert, Button, Group, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { profileOf } from '../../domain/norms';
import type { Project } from '../../domain/schema';
import { prepare, searchBounds } from '../../engine';
import { useT } from '../../i18n';
import { loadTerrain } from '../../map/terrain';
import { projectStore } from '../../state/projectStore';
import { hasTerrain } from '../../state/results';
import { NumericInput } from '../../ui/fields';
import { useToasts } from '../../ui/toasts';

/** Radius that the calculation can need, found without the terrain. */
export function neededRadius(project: Project): number {
  try {
    return searchBounds(prepare(project.installations, profileOf(project)))?.radiusM ?? 0;
  } catch {
    // Wrong source data is explained when the calculation is started.
    return 0;
  }
}

export function TerrainForm({ project }: { project: Project }) {
  const { t, num } = useT();
  const [busy, setBusy] = useState(false);
  const { terrain } = project;
  const { position } = project.site;
  const load = async () => {
    if (!position) return;
    setBusy(true);
    try {
      const loaded = await loadTerrain(position, Math.max(500, neededRadius(project)));
      // Another project can be open by now.
      if (projectStore.getState().project?.id === project.id)
        projectStore.getState().setTerrain(loaded);
    } catch (e) {
      console.warn('Terrain:', e);
      useToasts.getState().show('terrain.failed', {}, 'error');
    } finally {
      setBusy(false);
    }
  };
  const range = terrain?.heightsM.reduce(
    (a, h) => ({ min: Math.min(a.min, h), max: Math.max(a.max, h) }),
    { min: Infinity, max: -Infinity },
  );
  const moved = terrain !== null && !hasTerrain(project);
  return (
    // A warning must not stay hidden.
    <details open={moved || undefined}>
      <summary style={{ cursor: 'pointer' }}>
        {t('terrain.title')}
        {range && !moved ? (
          <Text span size="sm" c="dimmed" ml="xs">
            {t('terrain.range', { min: num(range.min, 1), max: num(range.max, 1) })}
          </Text>
        ) : null}
      </summary>
      <Stack gap="xs" mt="xs">
        <Text size="sm">{t('terrain.text')}</Text>
        <Group align="end">
          <Button variant="default" loading={busy} disabled={!position} onClick={() => void load()}>
            {t(terrain ? 'terrain.reload' : 'terrain.load')}
          </Button>
          {terrain ? (
            <>
              <NumericInput
                label={t('terrain.base')}
                min={-500}
                max={9000}
                value={terrain.baseM}
                onCommit={(baseM) => projectStore.getState().setTerrain({ ...terrain, baseM })}
              />
              <Button variant="default" onClick={() => projectStore.getState().setTerrain(null)}>
                {t('terrain.remove')}
              </Button>
            </>
          ) : null}
        </Group>
        {moved ? (
          <Alert color="red">{t('terrain.moved')}</Alert>
        ) : terrain ? (
          <Alert color="yellow">{t('terrain.surface')}</Alert>
        ) : null}
      </Stack>
    </details>
  );
}
