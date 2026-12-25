import {
  Anchor,
  Button,
  FileButton,
  Group,
  Modal,
  Select,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { exportBundle, inspectBundle, type Bundle, type BundleItem } from '../../data/bundle';
import { Link, useNavigate } from 'react-router';
import { usePreferences } from '../../app/preferences';
import { db } from '../../data/db';
import type { ImportIssue } from '../../data/importTypes';
import { safeFileName, serializeProject } from '../../data/projectFile';
import { useLive } from '../../data/useLive';
import { createProject, newId } from '../../domain/factory';
import type { LegacyAngleConvention } from '../../domain/angles';
import type { Project } from '../../domain/schema';
import { useT } from '../../i18n';
import { HelpLink } from '../help/HelpPage';
import { formatDateTime } from '../../i18n/format';
import { Empty } from '../../ui/fields';
import { saveFile } from '../../ui/files';
import { ImportIssues } from '../../ui/ImportIssues';
import { showError } from '../../ui/toasts';
import { useConfirmDelete } from '../../ui/useConfirm';
import { BundleDialog } from './BundleDialog';
import { CompareProjects } from './CompareProjects';
import { isDelphiProject, openAnyFile, openDelphiProject } from './openFile';

export const exportProject = (p: Project, fallback: string) =>
  saveFile(
    serializeProject(p),
    `${safeFileName(p.site.name, fallback)}.sunny.json`,
    'application/json',
  );

function DelphiDialog({
  file,
  onClose,
  onGo,
}: {
  file: File | null;
  onClose: () => void;
  onGo: () => void;
}) {
  const { t } = useT();
  const { legacyAngles: a, set } = usePreferences();
  const pick = (key: keyof LegacyAngleConvention, label: string, options: string[]) => (
    <Select
      label={label}
      allowDeselect={false}
      value={String(a[key])}
      data={options.map((o, i) => ({ value: String(i), label: o }))}
      onChange={(v) => set({ legacyAngles: { ...a, [key]: Number(v) } })}
    />
  );
  return (
    <Modal
      opened={file !== null}
      onClose={onClose}
      title={t('kmp.title')}
      closeButtonProps={{ 'aria-label': t('common.close') }}
    >
      <Stack>
        <Text size="sm">{t('kmp.text')}</Text>
        {pick('azimuthZero', t('kmp.azZero'), [
          t('kmp.east'),
          t('kmp.north'),
          t('kmp.west'),
          t('kmp.south'),
        ])}
        {pick('azimuthDirection', t('kmp.azDir'), [t('kmp.ccw'), t('kmp.cw')])}
        {pick('elevationZero', t('kmp.elZero'), [
          t('kmp.ahead'),
          t('kmp.zenith'),
          t('kmp.behind'),
          t('kmp.nadir'),
        ])}
        {pick('elevationDirection', t('kmp.elDir'), [t('kmp.up'), t('kmp.down')])}
        <Button onClick={onGo}>{t('kmp.go')}</Button>
      </Stack>
    </Modal>
  );
}

export function ProjectList() {
  const { t, language } = useT();
  const navigate = useNavigate();
  const { legacyAngles, signatories } = usePreferences();
  const projects = useLive(() => db.projects.orderBy('updatedAt').reverse().toArray());
  const [delphi, setDelphi] = useState<File | null>(null);
  const [report, setReport] = useState<{ issues: ImportIssue[]; id: string } | null>(null);
  const [bundle, setBundle] = useState<{ bundle: Bundle; items: BundleItem[] } | null>(null);
  const [comparing, setComparing] = useState(false);
  const { ask, dialog } = useConfirmDelete();
  const go = (id: string) => void navigate(`/project/${id}/site`);
  const nameOf = (p: Project) => p.site?.name || t('projects.untitled');
  const guard = (action: () => Promise<void>) => void action().catch(showError);

  const create = () =>
    guard(async () => {
      const p = createProject(t('projects.newName'));
      p.report = { ...p.report, ...signatories };
      await db.projects.put(p);
      go(p.id);
    });
  const open = (file: File | null) => {
    if (!file) return;
    if (isDelphiProject(file.name)) setDelphi(file);
    else
      guard(async () => {
        const opened = await openAnyFile(file);
        if ('project' in opened) go(opened.project.id);
        else setBundle({ bundle: opened.bundle, items: await inspectBundle(opened.bundle, db) });
      });
  };
  const importDelphi = () =>
    guard(async () => {
      const file = delphi;
      setDelphi(null);
      if (!file) return;
      const { project, issues } = await openDelphiProject(file, legacyAngles);
      setReport({ issues, id: project.id });
    });
  const duplicate = (p: Project) =>
    guard(async () => {
      const now = new Date().toISOString();
      await db.projects.put({ ...structuredClone(p), id: newId(), createdAt: now, updatedAt: now });
    });
  const remove = (p: Project) =>
    ask(nameOf(p), () =>
      guard(async () => {
        await db.transaction('rw', db.projects, db.documents, async () => {
          await db.projects.delete(p.id);
          await db.documents.where('projectId').equals(p.id).delete();
        });
      }),
    );

  return (
    <Stack>
      <Group justify="space-between">
        <Group gap="xs">
          <Title order={1} size="h2">
            {t('projects.title')}
          </Title>
          <HelpLink topic="files" />
        </Group>
        <Group>
          {projects && projects.length > 1 ? (
            <Button variant="default" onClick={() => setComparing(true)}>
              {t('projects.compare')}
            </Button>
          ) : null}
          <Button
            variant="default"
            title={t('bundle.exportHint')}
            onClick={() =>
              guard(async () =>
                saveFile(
                  await exportBundle(db),
                  `sunny-${new Date().toISOString().slice(0, 10)}.sunny-bundle.json`,
                  'application/json',
                ),
              )
            }
          >
            {t('bundle.export')}
          </Button>
          <FileButton
            onChange={open}
            accept=".json,.kmp"
            inputProps={{ 'aria-label': t('projects.import') }}
          >
            {(props) => (
              <Button variant="default" title={t('projects.importHint')} {...props}>
                {t('projects.import')}
              </Button>
            )}
          </FileButton>
          <Button onClick={create}>{t('projects.new')}</Button>
        </Group>
      </Group>
      <Text size="sm" c="dimmed">
        {t('projects.storage')}
      </Text>
      {projects?.length === 0 ? <Empty>{t('projects.empty')}</Empty> : null}
      {projects && projects.length > 0 ? (
        <Table.ScrollContainer minWidth={600}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('common.name')}</Table.Th>
                <Table.Th>{t('projects.antennas')}</Table.Th>
                <Table.Th>{t('projects.updated')}</Table.Th>
                <Table.Th>{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {projects.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td>
                    <Anchor component={Link} to={`/project/${p.id}/site`}>
                      {nameOf(p)}
                    </Anchor>
                  </Table.Td>
                  <Table.Td>{p.installations?.length ?? 0}</Table.Td>
                  <Table.Td>{formatDateTime(p.updatedAt, language)}</Table.Td>
                  <Table.Td>
                    <Group gap="xs">
                      <Button
                        size="compact-sm"
                        variant="default"
                        onClick={() => exportProject(p, t('projects.untitled'))}
                      >
                        {t('projects.export')}
                      </Button>
                      <Button size="compact-sm" variant="default" onClick={() => duplicate(p)}>
                        {t('common.duplicate')}
                      </Button>
                      <Button
                        size="compact-sm"
                        variant="light"
                        color="red"
                        onClick={() => remove(p)}
                      >
                        {t('common.delete')}
                      </Button>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : null}
      <DelphiDialog file={delphi} onClose={() => setDelphi(null)} onGo={importDelphi} />
      <ImportIssues
        issues={report?.issues ?? null}
        onClose={() => {
          if (report) go(report.id);
          setReport(null);
        }}
      />
      {comparing && projects ? (
        <CompareProjects projects={projects} onClose={() => setComparing(false)} />
      ) : null}
      {bundle ? <BundleDialog {...bundle} onClose={() => setBundle(null)} /> : null}
      {dialog}
    </Stack>
  );
}
