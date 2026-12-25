import { Fieldset, Table, Text } from '@mantine/core';
import type { Project } from '../../domain/schema';
import type { ControlPointResult } from '../../engine';
import { useT } from '../../i18n';
import { projectStore } from '../../state/projectStore';
import { NumericInput, TextField } from '../../ui/fields';

/** Instrument, date and uncertainty of every measured control point. */
export function Measurements({
  project,
  results,
}: {
  project: Project;
  results: ControlPointResult[] | null;
}) {
  const { t, num } = useT();
  const s = projectStore.getState();
  const measured = project.controlPoints
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.measuredUwPerCm2 !== null);
  if (measured.length === 0) return null;
  return (
    <Fieldset legend={t('ms.title')}>
      <Table.ScrollContainer minWidth={700}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>№</Table.Th>
              <Table.Th>{t('cp.description')}</Table.Th>
              <Table.Th>{t('ms.instrument')}</Table.Th>
              <Table.Th>{t('ms.date')}</Table.Th>
              <Table.Th>{t('ms.uncertainty')}</Table.Th>
              <Table.Th>{t('ms.change')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {measured.map(({ p, i }) => {
              const name = t('cp.new', { n: i + 1 });
              const calculated = results?.[i]?.sUwPerCm2 ?? 0;
              const change = calculated > 0 ? (p.measuredUwPerCm2! / calculated - 1) * 100 : null;
              return (
                <Table.Tr key={p.id}>
                  <Table.Td>{i + 1}</Table.Td>
                  <Table.Td>{p.description}</Table.Td>
                  <Table.Td>
                    <TextField
                      hideLabel
                      label={`${t('ms.instrument')}: ${name}`}
                      value={p.instrument}
                      onCommit={(instrument) => s.updateControlPoint(p.id, { instrument })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <TextField
                      hideLabel
                      type="date"
                      label={`${t('ms.date')}: ${name}`}
                      value={p.measuredOn}
                      onCommit={(measuredOn) => s.updateControlPoint(p.id, { measuredOn })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <NumericInput
                      hideLabel
                      label={`${t('ms.uncertainty')}: ${name}`}
                      min={0}
                      max={1000}
                      value={p.uncertaintyPercent}
                      onClear={() => s.updateControlPoint(p.id, { uncertaintyPercent: null })}
                      onCommit={(uncertaintyPercent) =>
                        s.updateControlPoint(p.id, { uncertaintyPercent })
                      }
                    />
                  </Table.Td>
                  <Table.Td>
                    {change === null ? '-' : `${change > 0 ? '+' : ''}${num(change, 0)} %`}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="sm" c="dimmed">
        {t('ms.note')}
      </Text>
    </Fieldset>
  );
}
