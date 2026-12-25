import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Stack,
  Table,
  Tabs,
  TextInput,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { builtInReferences, feederSource, feederPoints } from '../../data/catalogue';
import { db, type ReferenceItem } from '../../data/db';
import { feederLossDbPerM } from '../../data/feeders';
import { useLive } from '../../data/useLive';
import { newId } from '../../domain/factory';
import { useT } from '../../i18n';
import { HelpLink } from '../help/HelpPage';
import { Empty, TextField } from '../../ui/fields';
import { showError } from '../../ui/toasts';

const KINDS = ['owner', 'ownership', 'transmitter', 'feeder'] as const;

function FeederSource({ name }: { name: string }) {
  const { source, url } = feederSource(name) ?? {};
  return source ? (
    <Anchor size="sm" href={url} target="_blank" rel="noreferrer">
      {source}
    </Anchor>
  ) : null;
}

function ReferenceTable({ kind }: { kind: ReferenceItem['kind'] }) {
  const { t, language, num } = useT();
  const own = useLive(() => db.references.where('kind').equals(kind).sortBy('name'));
  const [name, setName] = useState('');
  const builtIn = builtInReferences(kind, language);
  const run = (p: PromiseLike<unknown>) => void p.then(undefined, showError);
  const add = () => {
    if (!name.trim()) return;
    run(db.references.put({ id: newId(), kind, name: name.trim() }));
    setName('');
  };
  const loss = (n: string) => {
    const v = feederLossDbPerM(feederPoints(n), 900);
    return v === null ? t('ref.noLoss') : num(v * 100, 2);
  };
  const extra = kind === 'owner' || kind === 'feeder';
  return (
    <Stack>
      <Group align="end">
        <TextInput
          label={t('common.name')}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <Button onClick={add} disabled={!name.trim()}>
          {t('common.add')}
        </Button>
      </Group>
      {own?.length === 0 && builtIn.length === 0 ? (
        <Empty>{t('ref.empty')}</Empty>
      ) : (
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('common.name')}</Table.Th>
              {extra ? (
                <Table.Th>{t(kind === 'owner' ? 'ref.address' : 'ref.loss900')}</Table.Th>
              ) : null}
              {kind === 'feeder' ? <Table.Th>{t('ref.sourceColumn')}</Table.Th> : null}
              <Table.Th>{t('common.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {own?.map((r) => (
              <Table.Tr key={r.id}>
                <Table.Td>
                  <TextField
                    hideLabel
                    label={`${t('common.name')}: ${r.name}`}
                    value={r.name}
                    onCommit={(v) =>
                      v.trim() && run(db.references.update(r.id, { name: v.trim() }))
                    }
                  />
                </Table.Td>
                {kind === 'owner' ? (
                  <Table.Td>
                    <TextField
                      hideLabel
                      label={`${t('ref.address')}: ${r.name}`}
                      value={r.address ?? ''}
                      onCommit={(address) => run(db.references.update(r.id, { address }))}
                    />
                  </Table.Td>
                ) : null}
                {kind === 'feeder' ? (
                  <>
                    <Table.Td>{loss(r.name)}</Table.Td>
                    <Table.Td />
                  </>
                ) : null}
                <Table.Td>
                  <ActionIcon
                    color="red"
                    variant="light"
                    aria-label={`${t('common.delete')}: ${r.name}`}
                    onClick={() => run(db.references.delete(r.id))}
                  >
                    ×
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
            {builtIn.map((n) => (
              <Table.Tr key={n}>
                <Table.Td>{n}</Table.Td>
                {extra ? <Table.Td>{loss(n)}</Table.Td> : null}
                {kind === 'feeder' ? (
                  <Table.Td>
                    <FeederSource name={n} />
                  </Table.Td>
                ) : null}
                <Table.Td>{t('cat.builtIn')}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}

export function ReferencesPage() {
  const { t } = useT();
  return (
    <Stack>
      <Group gap="xs">
        <Title order={1} size="h2">
          {t('ref.title')}
        </Title>
        <HelpLink topic="files" />
      </Group>
      <Tabs defaultValue="owner" keepMounted={false}>
        <Tabs.List mb="md">
          {KINDS.map((k) => (
            <Tabs.Tab key={k} value={k}>
              {t(`ref.${k}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {KINDS.map((k) => (
          <Tabs.Panel key={k} value={k}>
            <ReferenceTable kind={k} />
          </Tabs.Panel>
        ))}
      </Tabs>
    </Stack>
  );
}
