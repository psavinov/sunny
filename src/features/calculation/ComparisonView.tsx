import { Button, Group, Stack, Text } from '@mantine/core';
import { useMemo } from 'react';
import type { Project } from '../../domain/schema';
import type { ComparisonResult } from '../../engine';
import { useT } from '../../i18n';
import { comparisonBlocks } from '../../report/comparison';
import { projectStore } from '../../state/projectStore';
import { TextField } from '../../ui/fields';
import { ReportView } from '../document/ReportView';

/** Compares the current antennas with a remembered variant. The document prints the same tables and plan. */
export function ComparisonView({
  project,
  result,
}: {
  project: Project;
  result: ComparisonResult | null;
}) {
  const { t, language } = useT();
  const { baseline } = project;
  const s = projectStore.getState();
  const model = useMemo(() => {
    if (!result?.baseline || !project.baseline) return null;
    let table = 0;
    const blocks = comparisonBlocks(project, result.current, result.baseline, language, {
      table: () => ++table,
      figure: () => 1,
    });
    return { language, title: '', blocks };
  }, [project, result, language]);
  return (
    <Stack>
      <Text size="sm">{t('cmp.text')}</Text>
      <Group align="end">
        {baseline ? (
          <TextField
            label={t('cmp.name')}
            value={baseline.name}
            onCommit={(name) => s.updateBaseline({ ...baseline, name })}
          />
        ) : null}
        <Button variant="default" onClick={() => s.rememberBaseline(t('cmp.default'))}>
          {t(baseline ? 'cmp.again' : 'cmp.remember')}
        </Button>
        {baseline ? (
          <>
            <Button variant="default" onClick={() => s.swapBaseline()}>
              {t('cmp.swap')}
            </Button>
            <Button variant="light" color="red" onClick={() => s.updateBaseline(null)}>
              {t('cmp.forget')}
            </Button>
          </>
        ) : null}
      </Group>
      {model ? <ReportView model={model} /> : null}
    </Stack>
  );
}
