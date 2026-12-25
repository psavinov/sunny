import { Anchor, Button, FileButton, Group, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { BUILT_IN_ANTENNAS, isBuiltIn } from '../../data/catalogue';
import { db } from '../../data/db';
import type { ImportIssue } from '../../data/importTypes';
import { REGISTER_LICENCE, REGISTER_URL, useDishes } from '../../data/dishes';
import { decodeCp1251 } from '../../data/ini';
import { importAnt } from '../../data/legacyImport';
import { importMsi } from '../../data/msi';
import { assertSize } from '../../data/projectFile';
import { useLive } from '../../data/useLive';
import { createAntenna, newId } from '../../domain/factory';
import type { AntennaModel } from '../../domain/schema';
import { useT } from '../../i18n';
import { HelpLink } from '../help/HelpPage';
import { ImportIssues } from '../../ui/ImportIssues';
import { showError } from '../../ui/toasts';
import { useConfirmDelete } from '../../ui/useConfirm';
import { AntennaEditor } from './AntennaEditor';
import { AntennaTable } from './AntennaTable';

export async function readAntennaFile(
  file: File,
): Promise<{ antenna: AntennaModel; issues: ImportIssue[] }> {
  assertSize(file.size);
  const text = decodeCp1251(await file.arrayBuffer());
  return /\.ant$/i.test(file.name) ? importAnt(text) : importMsi(text);
}

export function CataloguePage() {
  const { t } = useT();
  const dishes = useDishes(showError);
  const own = useLive(() => db.antennas.orderBy('name').toArray());
  const [editing, setEditing] = useState<AntennaModel | null>(null);
  const [issues, setIssues] = useState<ImportIssue[] | null>(null);
  const { ask, dialog } = useConfirmDelete();
  const save = (a: AntennaModel) => void db.antennas.put(a).then(() => setEditing(null), showError);
  const importFiles = async (files: File[]) => {
    const found: ImportIssue[] = [];
    for (const f of files) {
      try {
        const r = await readAntennaFile(f);
        await db.antennas.put(r.antenna);
        found.push(...r.issues);
      } catch (e) {
        showError(e);
        return;
      }
    }
    if (files.length > 0) setIssues(found);
  };
  return (
    <Stack>
      <Group justify="space-between">
        <Group gap="xs">
          <Title order={1} size="h2">
            {t('cat.title')}
          </Title>
          <HelpLink topic="limits" />
        </Group>
        <Group>
          <FileButton
            multiple
            accept=".ant,.msi,.pln,.txt"
            inputProps={{ 'aria-label': t('cat.import') }}
            onChange={(f) => void importFiles(f)}
          >
            {(props) => (
              <Button variant="default" {...props}>
                {t('cat.import')}
              </Button>
            )}
          </FileButton>
          <Button onClick={() => setEditing(createAntenna({ name: t('cat.new') }))}>
            {t('cat.new')}
          </Button>
        </Group>
      </Group>
      <Text size="sm" c="dimmed">
        {t('cat.copyToEdit')}
      </Text>
      <AntennaTable
        antennas={[...(own ?? []), ...BUILT_IN_ANTENNAS, ...dishes]}
        actions={(a) => (
          <Group gap="xs" wrap="nowrap">
            <Button
              size="compact-sm"
              variant="default"
              aria-label={`${t('common.duplicate')}: ${a.name}`}
              onClick={() => setEditing({ ...structuredClone(a), id: newId() })}
            >
              {t('common.duplicate')}
            </Button>
            {isBuiltIn(a.id) ? null : (
              <>
                <Button
                  size="compact-sm"
                  aria-label={`${t('common.edit')}: ${a.name}`}
                  onClick={() => setEditing(a)}
                >
                  {t('common.edit')}
                </Button>
                <Button
                  size="compact-sm"
                  color="red"
                  variant="light"
                  aria-label={`${t('common.delete')}: ${a.name}`}
                  onClick={() => ask(a.name, () => void db.antennas.delete(a.id).catch(showError))}
                >
                  {t('common.delete')}
                </Button>
              </>
            )}
          </Group>
        )}
      />
      <Text size="sm" c="dimmed">
        {t('cat.register')}{' '}
        <Anchor underline="always" href={REGISTER_URL} target="_blank" rel="noreferrer">
          {t('cat.registerSource')}
        </Anchor>
        {'. '}
        <Anchor underline="always" href={REGISTER_LICENCE} target="_blank" rel="noreferrer">
          Open Government Licence - Canada
        </Anchor>
      </Text>
      {editing ? (
        <AntennaEditor
          key={editing.id}
          antenna={editing}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      ) : null}
      <ImportIssues issues={issues} onClose={() => setIssues(null)} />
      {dialog}
    </Stack>
  );
}
