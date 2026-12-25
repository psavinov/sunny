import {
  ActionIcon,
  Button,
  Card,
  Checkbox,
  ColorInput,
  Fieldset,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { builtInReferences, feederPoints } from '../../data/catalogue';
import { db } from '../../data/db';
import { feederLossDbPerM } from '../../data/feeders';
import { useLive } from '../../data/useLive';
import { createChannel, newId } from '../../domain/factory';
import { signalTypes, type Channel, type Installation, type SignalType } from '../../domain/schema';
import { powerBudget } from '../../engine';
import { useT } from '../../i18n';
import { polarDrawing } from '../../report/drawing';
import { projectStore } from '../../state/projectStore';
import { DrawingView } from '../../ui/DrawingView';
import { NumericInput, TextField } from '../../ui/fields';
import { AntennaPicker } from './InstallationsPage';

export function useNames(kind: 'feeder' | 'transmitter' | 'owner' | 'ownership'): string[] {
  const { language } = useT();
  const own = useLive(() => db.references.where('kind').equals(kind).toArray());
  return [...new Set([...(own ?? []).map((r) => r.name), ...builtInReferences(kind, language)])];
}

function Channels({
  installation: i,
  averaging,
}: {
  installation: Installation;
  averaging: boolean;
}) {
  const { t } = useT();
  const setAll = (channels: Channel[]) =>
    projectStore.getState().updateInstallation(i.id, { channels });
  const set = (id: string, patch: Partial<Channel>) =>
    setAll(i.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const shown = averaging || i.channels.some((c) => c.dutyCycle < 1 || c.powerReduction < 1);
  return (
    <Fieldset legend={t('ant.channels')}>
      <Table.ScrollContainer minWidth={700}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>№</Table.Th>
              <Table.Th>{t('ant.on')}</Table.Th>
              <Table.Th>{t('ch.freq')}</Table.Th>
              <Table.Th>{t('ch.power')}</Table.Th>
              <Table.Th>{t('ch.signal')}</Table.Th>
              <Table.Th>{t('ch.mod')}</Table.Th>
              {shown ? (
                <>
                  <Table.Th>{t('ch.duty')}</Table.Th>
                  <Table.Th>{t('ch.reduction')}</Table.Th>
                  <Table.Th>{t('ch.basis')}</Table.Th>
                </>
              ) : null}
              <Table.Th>{t('common.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {i.channels.map((c, k) => {
              const ch = t('ch.label', { n: k + 1 });
              return (
                <Table.Tr key={c.id}>
                  <Table.Td>{k + 1}</Table.Td>
                  <Table.Td>
                    <Checkbox
                      aria-label={`${t('common.enabled')}: ${ch}`}
                      checked={c.enabled}
                      onChange={(e) => set(c.id, { enabled: e.currentTarget.checked })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <NumericInput
                      hideLabel
                      label={`${t('ch.freq')}: ${ch}`}
                      min={0.03}
                      max={300000}
                      value={c.frequencyMHz}
                      onCommit={(frequencyMHz) => set(c.id, { frequencyMHz })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <NumericInput
                      hideLabel
                      label={`${t('ch.power')}: ${ch}`}
                      min={0}
                      value={c.powerW}
                      onCommit={(powerW) => set(c.id, { powerW })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <Select
                      aria-label={`${t('ch.signal')}: ${ch}`}
                      allowDeselect={false}
                      value={c.signalType}
                      data={signalTypes.map((s) => ({ value: s, label: t(`signal.${s}`) }))}
                      onChange={(v) => set(c.id, { signalType: v as SignalType })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <TextField
                      hideLabel
                      label={`${t('ch.mod')}: ${ch}`}
                      value={c.modulation}
                      onCommit={(modulation) => set(c.id, { modulation })}
                    />
                  </Table.Td>
                  {shown ? (
                    <>
                      <Table.Td>
                        <NumericInput
                          hideLabel
                          label={`${t('ch.duty')}: ${ch}`}
                          min={0.01}
                          max={1}
                          value={c.dutyCycle}
                          onCommit={(dutyCycle) => set(c.id, { dutyCycle })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <NumericInput
                          hideLabel
                          label={`${t('ch.reduction')}: ${ch}`}
                          min={0.01}
                          max={1}
                          value={c.powerReduction}
                          onCommit={(powerReduction) => set(c.id, { powerReduction })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <TextField
                          hideLabel
                          label={`${t('ch.basis')}: ${ch}`}
                          value={c.averagingBasis}
                          onCommit={(averagingBasis) => set(c.id, { averagingBasis })}
                        />
                      </Table.Td>
                    </>
                  ) : null}
                  <Table.Td>
                    <ActionIcon
                      variant="light"
                      color="red"
                      aria-label={`${t('common.delete')}: ${ch}`}
                      onClick={() => setAll(i.channels.filter((x) => x.id !== c.id))}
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
      {shown ? (
        <Text size="sm" c="dimmed">
          {t('ch.averagingNote')}
        </Text>
      ) : null}
      <Button
        size="compact-md"
        variant="default"
        mt="xs"
        onClick={() => {
          const last = i.channels.at(-1);
          setAll([...i.channels, last ? { ...last, id: newId() } : createChannel()]);
        }}
      >
        {t('ch.add')}
      </Button>
    </Fieldset>
  );
}

export function InstallationEditor({
  installation: i,
  averaging,
}: {
  installation: Installation;
  /** The limits in use allow reductions of the power. */
  averaging: boolean;
}) {
  const { t, num } = useT();
  const [changing, setChanging] = useState(false);
  const feeders = useNames('feeder');
  const transmitters = useNames('transmitter');
  const [original] = useState(i);
  const set = (patch: Partial<Installation>) =>
    projectStore.getState().updateInstallation(i.id, patch);
  const budget = powerBudget(i);
  const frequency = Math.max(0, ...i.channels.filter((c) => c.enabled).map((c) => c.frequencyMHz));
  const catalogueLoss =
    frequency > 0 ? feederLossDbPerM(feederPoints(i.feederName), frequency) : null;
  const number = (
    key:
      | 'distanceM'
      | 'heightM'
      | 'feederLossDbPerM'
      | 'feederLengthM'
      | 'combinerLossDb'
      | 'jumperLossDb'
      | 'additionalLossDb'
      | 'jumperCount',
    label: string,
  ) => (
    <NumericInput
      label={label}
      min={0}
      integer={key === 'jumperCount'}
      value={i[key]}
      onCommit={(v) => set({ [key]: v })}
    />
  );
  return (
    <Card withBorder>
      <Stack>
        <Group justify="space-between">
          <Title order={3} size="h4">
            {i.antenna.name}
          </Title>
          <Group gap="xs">
            <Button variant="default" disabled={i === original} onClick={() => set(original)}>
              {t('ant.revert')}
            </Button>
            <Button variant="default" onClick={() => setChanging(true)}>
              {t('ant.change')}
            </Button>
          </Group>
        </Group>
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          <Fieldset legend={t('ant.place')}>
            <SimpleGrid cols={2}>
              {number('distanceM', t('ant.distance'))}
              <NumericInput
                label={t('ant.posAz')}
                min={0}
                max={359.999}
                value={i.positionAzimuthDeg}
                onCommit={(positionAzimuthDeg) => set({ positionAzimuthDeg })}
              />
              {number('heightM', t('ant.height'))}
              <NumericInput
                label={t('ant.radAz')}
                min={0}
                max={359.999}
                value={i.radiationAzimuthDeg}
                onCommit={(radiationAzimuthDeg) => set({ radiationAzimuthDeg })}
              />
              <NumericInput
                label={t('ant.tilt')}
                min={-90}
                max={90}
                value={i.mechanicalTiltDeg}
                onCommit={(mechanicalTiltDeg) => set({ mechanicalTiltDeg })}
              />
              <ColorInput
                label={t('ant.color')}
                value={i.color}
                format="hex"
                eyeDropperButtonProps={{ 'aria-label': t('ant.color') }}
                onChangeEnd={(color) => /^#[0-9a-f]{6}$/i.test(color) && set({ color })}
              />
            </SimpleGrid>
          </Fieldset>
          <Fieldset legend={t('ant.line')}>
            <SimpleGrid cols={2}>
              <TextField
                label={t('ant.tx')}
                value={i.transmitterName}
                suggestions={transmitters}
                onCommit={(transmitterName) => set({ transmitterName })}
              />
              <TextField
                label={t('ant.feeder')}
                value={i.feederName}
                suggestions={feeders}
                onCommit={(feederName) => set({ feederName })}
              />
              {number('feederLossDbPerM', t('ant.feederLoss'))}
              {number('feederLengthM', t('ant.feederLength'))}
              {number('combinerLossDb', t('ant.combiner'))}
              {number('additionalLossDb', t('ant.misc'))}
              {number('jumperCount', t('ant.jumpers'))}
              {number('jumperLossDb', t('ant.jumperLoss'))}
            </SimpleGrid>
            {catalogueLoss !== null && Math.abs(catalogueLoss - i.feederLossDbPerM) > 5e-5 ? (
              <Button
                mt="xs"
                size="compact-sm"
                variant="light"
                onClick={() => set({ feederLossDbPerM: Math.round(catalogueLoss * 1e4) / 1e4 })}
              >
                {t('ant.feederFill', { value: num(catalogueLoss, 4), f: num(frequency) })}
              </Button>
            ) : null}
          </Fieldset>
        </SimpleGrid>
        <Channels installation={i} averaging={averaging} />
        <Fieldset legend={t('ant.budget')}>
          <Group gap="xl">
            {(
              [
                ['ant.power', budget.transmitterPowerW],
                ['ant.loss', budget.totalLossDb],
                ['ant.input', budget.antennaInputPowerW],
                ['cat.gain', i.antenna.gainDbi],
                ['ant.eirp', budget.eirpW],
              ] as const
            ).map(([key, v]) => (
              <div key={key}>
                <Text size="xs" c="dimmed">
                  {t(key)}
                </Text>
                <Text fw={600}>{num(v, 2)}</Text>
              </div>
            ))}
          </Group>
        </Fieldset>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <DrawingView
            label={t('pat.h')}
            drawing={polarDrawing(i.antenna.horizontalPattern, 'horizontal', 'linear')}
          />
          <DrawingView
            label={t('pat.v')}
            drawing={polarDrawing(i.antenna.verticalPattern, 'vertical', 'linear')}
          />
        </SimpleGrid>
      </Stack>
      <AntennaPicker
        opened={changing}
        onClose={() => setChanging(false)}
        onPick={(antenna) => {
          set({ antenna: structuredClone(antenna) });
          setChanging(false);
        }}
      />
    </Card>
  );
}
