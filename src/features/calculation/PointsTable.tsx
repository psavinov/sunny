import { ActionIcon, Badge, Button, Group, Stack, Table } from '@mantine/core';
import { createControlPoint } from '../../domain/factory';
import type { Project } from '../../domain/schema';
import type { ControlPointResult } from '../../engine';
import { useT } from '../../i18n';
import { projectStore } from '../../state/projectStore';
import { Empty, NumericInput, TextField } from '../../ui/fields';
import { saveFile, toCsv } from '../../ui/files';
import { Dishes } from './Dishes';
import { Measurements } from './Measurements';
import { SuggestPoints } from './SuggestPoints';

/** Results are shown only when they belong to the current points. */
export function PointsTable({
  project,
  results,
}: {
  project: Project;
  results: ControlPointResult[] | null;
}) {
  const { t, num, sig } = useT();
  const s = projectStore.getState();
  const points = project.controlPoints;
  const names = new Map(project.installations.map((i, k) => [i.id, `${k + 1}. ${i.antenna.name}`]));
  const main = (r: ControlPointResult) => {
    const c = r.contributions[0];
    return c ? (names.get(c.installationId) ?? '-') : '-';
  };
  const csv = () =>
    toCsv([
      [
        '№',
        t('cp.description'),
        t('cp.distance'),
        t('cp.azimuth'),
        t('cp.height'),
        t('calc.s'),
        t('calc.ratio'),
      ],
      ...points.map((p, i) => [
        String(i + 1),
        p.description,
        num(p.distanceM),
        num(p.azimuthDeg),
        num(p.heightM),
        ...(results ? [num(results[i]!.sUwPerCm2, 6), num(results[i]!.ratio, 6)] : ['', '']),
      ]),
    ]);
  return (
    <Stack>
      <Group>
        <Button
          onClick={() =>
            s.addControlPoint({
              ...createControlPoint(),
              description: t('cp.new', { n: points.length + 1 }),
              distanceM: 50,
            })
          }
        >
          {t('cp.add')}
        </Button>
        <Button
          variant="default"
          disabled={points.length === 0}
          onClick={() => saveFile(csv(), 'control-points.csv', 'text/csv')}
        >
          {t('calc.exportCsv')}
        </Button>
        <SuggestPoints project={project} />
      </Group>
      {points.length === 0 ? (
        <Empty>{t('cp.empty')}</Empty>
      ) : (
        <Table.ScrollContainer minWidth={950}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>№</Table.Th>
                <Table.Th>{t('cp.description')}</Table.Th>
                <Table.Th>{t('cp.distance')}</Table.Th>
                <Table.Th>{t('cp.azimuth')}</Table.Th>
                <Table.Th>{t('cp.height')}</Table.Th>
                <Table.Th>{t('calc.s')}</Table.Th>
                <Table.Th>{t('calc.ratio')}</Table.Th>
                <Table.Th>{t('cp.main')}</Table.Th>
                <Table.Th>{t('cp.measured')}</Table.Th>
                <Table.Th>{t('cp.difference')}</Table.Th>
                <Table.Th>{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {points.map((p, i) => {
                const r = results?.[i];
                const name = t('cp.new', { n: i + 1 });
                return (
                  <Table.Tr key={p.id}>
                    <Table.Td>{i + 1}</Table.Td>
                    <Table.Td>
                      <TextField
                        hideLabel
                        label={`${t('cp.description')}: ${name}`}
                        value={p.description}
                        onCommit={(description) => s.updateControlPoint(p.id, { description })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumericInput
                        hideLabel
                        label={`${t('cp.distance')}: ${name}`}
                        min={0}
                        value={p.distanceM}
                        onCommit={(distanceM) => s.updateControlPoint(p.id, { distanceM })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumericInput
                        hideLabel
                        label={`${t('cp.azimuth')}: ${name}`}
                        min={0}
                        max={359.999}
                        value={p.azimuthDeg}
                        onCommit={(azimuthDeg) => s.updateControlPoint(p.id, { azimuthDeg })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumericInput
                        hideLabel
                        label={`${t('cp.height')}: ${name}`}
                        min={0}
                        value={p.heightM}
                        onCommit={(heightM) => s.updateControlPoint(p.id, { heightM })}
                      />
                    </Table.Td>
                    <Table.Td>{r ? sig(r.sUwPerCm2) : '-'}</Table.Td>
                    <Table.Td>
                      {r ? (
                        <Group gap="xs" wrap="nowrap">
                          {sig(r.ratio)}
                          <Badge
                            color={r.ratio > 1 ? 'red' : 'green'}
                            variant="light"
                            miw="max-content"
                          >
                            {t(r.ratio > 1 ? 'calc.exceeds' : 'calc.within')}
                          </Badge>
                        </Group>
                      ) : (
                        '-'
                      )}
                    </Table.Td>
                    <Table.Td>{r ? main(r) : '-'}</Table.Td>
                    <Table.Td>
                      <NumericInput
                        hideLabel
                        label={`${t('cp.measured')}: ${name}`}
                        min={0}
                        value={p.measuredUwPerCm2}
                        onClear={() => s.updateControlPoint(p.id, { measuredUwPerCm2: null })}
                        onCommit={(measuredUwPerCm2) =>
                          s.updateControlPoint(p.id, { measuredUwPerCm2 })
                        }
                      />
                    </Table.Td>
                    <Table.Td>
                      {r && r.sUwPerCm2 > 0 && p.measuredUwPerCm2 !== null
                        ? sig(p.measuredUwPerCm2 / r.sUwPerCm2)
                        : '-'}
                    </Table.Td>
                    <Table.Td>
                      <ActionIcon
                        color="red"
                        variant="light"
                        aria-label={`${t('common.delete')}: ${name}`}
                        onClick={() => s.removeControlPoint(p.id)}
                      >
                        ×
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <Dishes project={project} results={results} />
      <Measurements project={project} results={results} />
    </Stack>
  );
}
