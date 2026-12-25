import { Alert, Button, Modal, Select, Stack, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { importBundle, type Bundle, type BundleItem, type Choice } from '../../data/bundle';
import { db } from '../../data/db';
import { useT } from '../../i18n';
import { formatDateTime } from '../../i18n/format';
import { showError, useToasts } from '../../ui/toasts';

/** Shows what is in the file and asks about everything that differs from the data in this browser. */
export function BundleDialog({
  bundle,
  items,
  onClose,
}: {
  bundle: Bundle;
  items: BundleItem[];
  onClose: () => void;
}) {
  const { t, language } = useT();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const choiceOf = (i: BundleItem): Choice => choices[`${i.kind}/${i.id}`] ?? 'both';
  const store = () =>
    void importBundle(bundle, items, choiceOf, db).then(() => {
      useToasts.getState().show('bundle.done');
      onClose();
    }, showError);
  const date = (i: BundleItem) =>
    i.overlap === 'different' && i.mine && i.theirs
      ? t('bundle.dates', {
          mine: formatDateTime(i.mine, language),
          theirs: formatDateTime(i.theirs, language),
        })
      : '';
  return (
    <Modal
      opened
      onClose={onClose}
      size="xl"
      title={t('bundle.title')}
      closeButtonProps={{ 'aria-label': t('common.close') }}
    >
      <Stack>
        <Text size="sm">
          {t('bundle.text', {
            references: bundle.references.length,
            documents: bundle.documents.length,
          })}
        </Text>
        {items.some((i) => i.overlap === 'different') ? (
          <Alert color="yellow">{t('bundle.overlap')}</Alert>
        ) : null}
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('bundle.kind')}</Table.Th>
              <Table.Th>{t('common.name')}</Table.Th>
              <Table.Th>{t('bundle.state')}</Table.Th>
              <Table.Th>{t('bundle.choice')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {items.map((i) => {
              const name = i.name || t('projects.untitled');
              return (
                <Table.Tr key={`${i.kind}/${i.id}`}>
                  <Table.Td>{t(`bundle.${i.kind}`)}</Table.Td>
                  <Table.Td>{name}</Table.Td>
                  <Table.Td>
                    {t(`bundle.${i.overlap}`)}
                    <Text size="xs" c="dimmed">
                      {date(i)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {i.overlap === 'different' ? (
                      <Select
                        aria-label={`${t('bundle.choice')}: ${name}`}
                        allowDeselect={false}
                        value={choiceOf(i)}
                        data={(['both', 'mine', 'theirs'] as const).map((c) => ({
                          value: c,
                          label: t(`bundle.${c}`),
                        }))}
                        onChange={(v) =>
                          setChoices((old) => ({ ...old, [`${i.kind}/${i.id}`]: v as Choice }))
                        }
                      />
                    ) : (
                      '-'
                    )}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
        <Button onClick={store}>{t('bundle.store')}</Button>
      </Stack>
    </Modal>
  );
}
