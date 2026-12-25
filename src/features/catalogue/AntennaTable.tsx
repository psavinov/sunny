import { Badge, Stack, Table, Text, TextInput } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { isBuiltIn } from '../../data/catalogue';
import type { AntennaModel } from '../../domain/schema';
import { useT } from '../../i18n';
import { Empty } from '../../ui/fields';

/** More rows make the page slow and nobody reads them. */
const MAX_ROWS = 100;

export function AntennaTable({
  antennas,
  actions,
}: {
  antennas: AntennaModel[];
  actions: (a: AntennaModel) => ReactNode;
}) {
  const { t, num } = useT();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const found = antennas.filter((a) =>
    `${a.name} ${a.manufacturer} ${t(`type.${a.type}`)}`.toLowerCase().includes(q),
  );
  const shown = found.slice(0, MAX_ROWS);
  return (
    <Stack>
      <TextInput
        label={t('common.search')}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      {shown.length === 0 ? (
        <Empty>{t('cat.empty')}</Empty>
      ) : (
        <Table.ScrollContainer minWidth={700}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('common.name')}</Table.Th>
                <Table.Th>{t('cat.type')}</Table.Th>
                <Table.Th>{t('cat.gain')}</Table.Th>
                <Table.Th>{t('cat.hbw')}</Table.Th>
                <Table.Th>{t('cat.vbw')}</Table.Th>
                <Table.Th>{t('cat.status')}</Table.Th>
                <Table.Th>{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((a) => (
                <Table.Tr key={a.id}>
                  <Table.Td>
                    {a.name}
                    {isBuiltIn(a.id) ? (
                      <Badge ml="xs" size="xs" variant="light">
                        {t('cat.builtIn')}
                      </Badge>
                    ) : null}
                  </Table.Td>
                  <Table.Td>{t(`type.${a.type}`)}</Table.Td>
                  <Table.Td>{num(a.gainDbi)}</Table.Td>
                  <Table.Td>
                    {a.horizontalBeamwidthDeg === null ? '-' : num(a.horizontalBeamwidthDeg, 1)}
                  </Table.Td>
                  <Table.Td>
                    {a.verticalBeamwidthDeg === null ? '-' : num(a.verticalBeamwidthDeg, 1)}
                  </Table.Td>
                  <Table.Td>
                    <Badge
                      variant="light"
                      color={
                        a.provenance.status === 'unconfirmed'
                          ? 'yellow'
                          : a.provenance.status === 'confirmed'
                            ? 'green'
                            : 'gray'
                      }
                    >
                      {t(`prov.${a.provenance.status}`)}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{actions(a)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {found.length > shown.length ? (
        <Text size="sm">{t('cat.more', { shown: shown.length, total: found.length })}</Text>
      ) : null}
    </Stack>
  );
}
