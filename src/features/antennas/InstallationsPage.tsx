import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  ColorSwatch,
  Group,
  List,
  Modal,
  Stack,
  Table,
  Title,
} from '@mantine/core';
import { lazy, Suspense, useMemo, useState } from 'react';
import { BUILT_IN_ANTENNAS } from '../../data/catalogue';
import { showError } from '../../ui/toasts';
import { useDishes } from '../../data/dishes';
import type { HelpTopic } from '../help/content';
import { HelpLink } from '../help/HelpPage';
import { db } from '../../data/db';
import { useLive } from '../../data/useLive';
import { createInstallation } from '../../domain/factory';
import { profileOf } from '../../domain/norms';
import type { AntennaModel, Project } from '../../domain/schema';
import { collectWarnings, powerBudget } from '../../engine';
import { codeKey, useT } from '../../i18n';
import { lonLatToPolar, roundPolar } from '../../map/geo';
import { projectStore } from '../../state/projectStore';
import { Empty, NumericInput, TextField } from '../../ui/fields';
import { AntennaTable } from '../catalogue/AntennaTable';
import { InstallationEditor } from './InstallationEditor';

const SiteMap = lazy(() => import('../../map/SiteMap'));
const COLORS = [
  '#c92a2a',
  '#1864ab',
  '#2b8a3e',
  '#862e9c',
  '#d9480f',
  '#0b7285',
  '#5c940d',
  '#a61e4d',
];

export function AntennaPicker({
  opened,
  onClose,
  onPick,
}: {
  opened: boolean;
  onClose: () => void;
  onPick: (a: AntennaModel) => void;
}) {
  const { t } = useT();
  const dishes = useDishes(showError);
  const own = useLive(() => db.antennas.orderBy('name').toArray());
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="xl"
      title={t('ant.choose')}
      closeButtonProps={{ 'aria-label': t('common.close') }}
    >
      <AntennaTable
        antennas={[...(own ?? []), ...BUILT_IN_ANTENNAS, ...dishes]}
        actions={(a) => (
          <Button size="compact-sm" onClick={() => onPick(a)}>
            {t('common.add')}
          </Button>
        )}
      />
    </Modal>
  );
}

/** Kept while the application is open, so that the section stays closed on the other tab too. */
let notesOpen = true;

export function Warnings({ project, topic }: { project: Project; topic: HelpTopic }) {
  const { t } = useT();
  const { installations, controlPoints } = project;
  const profile = profileOf(project);
  const warnings = useMemo(
    () => collectWarnings(installations, controlPoints, profile),
    [installations, controlPoints, profile],
  );
  if (warnings.length === 0) return <HelpLink topic={topic} />;
  return (
    <Alert color="yellow">
      <Group align="flex-start" justify="space-between" wrap="nowrap">
        <details
          open={notesOpen}
          onToggle={(e) => {
            notesOpen = e.currentTarget.open;
          }}
        >
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
            {t('calc.warnings')} ({warnings.length})
          </summary>
          <List size="sm" mt="xs">
            {warnings.map((w) => (
              <List.Item key={JSON.stringify(w)}>{t(codeKey('warn', w.code), w.params)}</List.Item>
            ))}
          </List>
        </details>
        <HelpLink topic={topic} />
      </Group>
    </Alert>
  );
}

export function InstallationsPage({ project }: { project: Project }) {
  const { t, num } = useT();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const s = projectStore.getState();
  const list = project.installations;
  const selected = list.find((i) => i.id === editing);
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2} size="h3">
          {t('ant.title')}
        </Title>
        <Button onClick={() => setPicking(true)}>{t('ant.add')}</Button>
      </Group>
      {list.length === 0 ? (
        <Empty>{t('ant.empty')}</Empty>
      ) : (
        <Table.ScrollContainer minWidth={1050}>
          <Table striped verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>№</Table.Th>
                <Table.Th>{t('ant.on')}</Table.Th>
                <Table.Th>{t('ant.model')}</Table.Th>
                <Table.Th>{t('ant.tx')}</Table.Th>
                <Table.Th>{t('ant.channels')}</Table.Th>
                <Table.Th>{t('ant.eirp')}</Table.Th>
                <Table.Th>{t('ant.height')}</Table.Th>
                <Table.Th>{t('ant.radAz')}</Table.Th>
                <Table.Th>{t('ant.tilt')}</Table.Th>
                <Table.Th>{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.map((i, k) => {
                const name = `${k + 1}. ${i.antenna.name}`;
                const set = (patch: Partial<typeof i>) => s.updateInstallation(i.id, patch);
                return (
                  <Table.Tr
                    key={i.id}
                    {...(i.id === editing ? { bg: 'var(--mantine-primary-color-light)' } : {})}
                  >
                    <Table.Td>
                      <Group gap={6} wrap="nowrap">
                        <ColorSwatch color={i.color} size={14} />
                        {k + 1}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Checkbox
                        aria-label={`${t('common.enabled')}: ${name}`}
                        checked={i.enabled}
                        onChange={(e) => set({ enabled: e.currentTarget.checked })}
                      />
                    </Table.Td>
                    <Table.Td>{i.antenna.name}</Table.Td>
                    <Table.Td>
                      <TextField
                        hideLabel
                        label={`${t('ant.tx')}: ${name}`}
                        value={i.transmitterName}
                        onCommit={(transmitterName) => set({ transmitterName })}
                      />
                    </Table.Td>
                    <Table.Td>
                      {i.channels.filter((c) => c.enabled).length} / {i.channels.length}
                    </Table.Td>
                    <Table.Td>{num(powerBudget(i).eirpW, 1)}</Table.Td>
                    <Table.Td>
                      <NumericInput
                        hideLabel
                        w={80}
                        label={`${t('ant.height')}: ${name}`}
                        min={0}
                        value={i.heightM}
                        onCommit={(heightM) => set({ heightM })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumericInput
                        hideLabel
                        w={80}
                        label={`${t('ant.radAz')}: ${name}`}
                        min={0}
                        max={359.999}
                        value={i.radiationAzimuthDeg}
                        onCommit={(radiationAzimuthDeg) => set({ radiationAzimuthDeg })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumericInput
                        hideLabel
                        w={80}
                        label={`${t('ant.tilt')}: ${name}`}
                        min={-90}
                        max={90}
                        value={i.mechanicalTiltDeg}
                        onCommit={(mechanicalTiltDeg) => set({ mechanicalTiltDeg })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Button
                          size="compact-sm"
                          aria-label={`${t('common.edit')}: ${name}`}
                          onClick={() => setEditing(i.id === editing ? null : i.id)}
                        >
                          {t('common.edit')}
                        </Button>
                        <ActionIcon
                          variant="default"
                          aria-label={`${t('common.up')}: ${name}`}
                          disabled={k === 0}
                          onClick={() => s.moveInstallation(i.id, -1)}
                        >
                          ↑
                        </ActionIcon>
                        <ActionIcon
                          variant="default"
                          aria-label={`${t('common.down')}: ${name}`}
                          disabled={k === list.length - 1}
                          onClick={() => s.moveInstallation(i.id, 1)}
                        >
                          ↓
                        </ActionIcon>
                        <ActionIcon
                          variant="default"
                          aria-label={`${t('common.duplicate')}: ${name}`}
                          onClick={() => s.duplicateInstallation(i.id)}
                        >
                          ⧉
                        </ActionIcon>
                        <ActionIcon
                          variant="light"
                          color="red"
                          aria-label={`${t('common.delete')}: ${name}`}
                          onClick={() => s.removeInstallation(i.id)}
                        >
                          ×
                        </ActionIcon>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <Warnings project={project} topic="angles" />
      {selected ? (
        <InstallationEditor
          averaging={profileOf(project).averaging !== 'none'}
          key={selected.id}
          installation={selected}
        />
      ) : null}
      {project.site.position && list.length > 0 ? (
        <Suspense fallback={null}>
          <SiteMap
            position={project.site.position}
            installations={list}
            radiusM={Math.max(40, ...list.map((i) => i.distanceM))}
            hint={t('map.dragAntenna')}
            onMoveAntenna={(id, p) => {
              const { distanceM, azimuthDeg } = roundPolar(
                lonLatToPolar(project.site.position!, [p.longitude, p.latitude]),
              );
              s.updateInstallation(id, { distanceM, positionAzimuthDeg: azimuthDeg });
            }}
          />
        </Suspense>
      ) : null}
      <AntennaPicker
        opened={picking}
        onClose={() => setPicking(false)}
        onPick={(antenna) => {
          // The project keeps its own copy, so later catalogue changes do not alter it.
          const created = createInstallation({
            antenna: structuredClone(antenna),
            color: COLORS[list.length % COLORS.length]!,
          });
          s.addInstallation(created);
          setPicking(false);
          setEditing(created.id);
        }}
      />
    </Stack>
  );
}
