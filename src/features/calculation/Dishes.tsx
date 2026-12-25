import { Fieldset, Table, Text } from '@mantine/core';
import type { Project } from '../../domain/schema';
import type { ControlPointResult } from '../../engine';
import { useT } from '../../i18n';

/** Control points in front of dishes, by the separate method for aperture antennas. */
export function Dishes({
  project,
  results,
}: {
  project: Project;
  results: ControlPointResult[] | null;
}) {
  const { t, sig } = useT();
  const rows = (results ?? []).flatMap((r, k) => r.dishes.map((d) => ({ d, k })));
  if (rows.length === 0) return null;
  const name = (id: string) => project.installations.find((i) => i.id === id)?.antenna.name ?? '-';
  return (
    <Fieldset legend={t('dish.title')}>
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('dish.point')}</Table.Th>
            <Table.Th>{t('bundle.antenna')}</Table.Th>
            <Table.Th>{t('calc.s')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map(({ d, k }) => (
            <Table.Tr key={`${k} ${d.installationId}`}>
              <Table.Td>{k + 1}</Table.Td>
              <Table.Td>{name(d.installationId)}</Table.Td>
              <Table.Td>{d.sUwPerCm2 === null ? t('dish.outside') : sig(d.sUwPerCm2)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="sm" c="dimmed">
        {t('dish.note')}
      </Text>
    </Fieldset>
  );
}
