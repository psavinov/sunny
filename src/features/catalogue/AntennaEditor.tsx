import {
  Alert,
  Box,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { useState } from 'react';
import { parseLegacyNumber } from '../../data/ini';
import { beamwidthDeg } from '../../data/msi';
import {
  fromBeamwidth,
  mirror,
  normalize,
  omni,
  rotate,
  smooth,
  symmetric,
} from '../../domain/patterns';
import { antennaTypes, polarizations, type AntennaModel } from '../../domain/schema';
import { canEstimateGain, estimateDirectivityDbi } from '../../engine';
import { useT, type UiKey } from '../../i18n';
import { polarDrawing } from '../../report/drawing';
import { DrawingView } from '../../ui/DrawingView';
import { NumericInput, TextField } from '../../ui/fields';

/** The drawing and the values take the rest of the window, so that the dialog does not scroll. */
const DRAWING = 'clamp(180px, calc(96dvh - 530px), 448px)';
const VALUES = 'clamp(100px, calc(96dvh - 606px), 372px)';

type Plane = 'horizontalPattern' | 'verticalPattern';

export function parsePattern(text: string): { values: number[]; ok: boolean } {
  const values = text
    .split(/[\s;]+/)
    .filter(Boolean)
    .map((x) => parseLegacyNumber(x))
    .filter((v): v is number => v !== null && v >= 0 && v <= 1);
  return {
    values,
    ok: values.length === 360 && text.split(/[\s;]+/).filter(Boolean).length === 360,
  };
}

function PatternEditor({
  antenna,
  onChange,
}: {
  antenna: AntennaModel;
  onChange: (patch: Partial<AntennaModel>) => void;
}) {
  const { t, num } = useT();
  const [plane, setPlane] = useState<Plane>('horizontalPattern');
  const [scale, setScale] = useState<'linear' | 'log'>('linear');
  const [text, setText] = useState<string | null>(null);
  const pattern = antenna[plane];
  const width =
    plane === 'horizontalPattern' ? antenna.horizontalBeamwidthDeg : antenna.verticalBeamwidthDeg;
  const apply = (p: number[]) => {
    const w = beamwidthDeg(p);
    const rounded = w === null ? null : Math.round(w * 10) / 10;
    onChange({
      [plane]: p,
      [plane === 'horizontalPattern' ? 'horizontalBeamwidthDeg' : 'verticalBeamwidthDeg']: rounded,
    });
    setText(null);
  };
  const parsed = text === null ? null : parsePattern(text);
  const operations: [UiKey, () => number[]][] = [
    ['pat.normalize', () => normalize(pattern)],
    ['pat.mirror', () => mirror(pattern)],
    ['pat.rotate', () => rotate(pattern, 1)],
    ['pat.symmetric', () => symmetric(pattern)],
    ['pat.smooth', () => smooth(pattern)],
    ['pat.omni', omni],
  ];
  return (
    <SimpleGrid cols={{ base: 1, md: 2 }}>
      <Stack gap="xs">
        <SegmentedControl
          aria-label={t('pat.plane')}
          value={plane}
          onChange={(v) => {
            setPlane(v as Plane);
            setText(null);
          }}
          data={[
            { value: 'horizontalPattern', label: t('pat.h') },
            { value: 'verticalPattern', label: t('pat.v') },
          ]}
        />
        <Box w="100%" maw={DRAWING} mx="auto">
          <DrawingView
            label={t(plane === 'horizontalPattern' ? 'pat.h' : 'pat.v')}
            maxWidth="100%"
            drawing={polarDrawing(
              pattern,
              plane === 'horizontalPattern' ? 'horizontal' : 'vertical',
              scale,
            )}
          />
        </Box>
        <SegmentedControl
          aria-label={t('calc.log')}
          value={scale}
          onChange={(v) => setScale(v as 'linear' | 'log')}
          data={[
            { value: 'linear', label: t('pat.linear') },
            { value: 'log', label: t('pat.log') },
          ]}
        />
      </Stack>
      <Stack gap="xs">
        <Group gap="xs">
          {operations.map(([key, f]) => (
            <Button key={key} size="compact-sm" variant="default" onClick={() => apply(f())}>
              {t(key)}
            </Button>
          ))}
          <Button
            size="compact-sm"
            variant="default"
            disabled={!width}
            onClick={() => apply(fromBeamwidth(width!))}
          >
            {t('pat.fromWidth')}
          </Button>
        </Group>
        <Textarea
          label={t('pat.values')}
          styles={{ input: { height: VALUES } }}
          value={text ?? pattern.map((v) => num(v, 4)).join('\n')}
          onChange={(e) => setText(e.currentTarget.value)}
          error={parsed && !parsed.ok ? t('pat.count', { count: parsed.values.length }) : null}
        />
        <Button disabled={!parsed?.ok} onClick={() => parsed && apply(parsed.values)}>
          {t('pat.apply')}
        </Button>
      </Stack>
    </SimpleGrid>
  );
}

export function AntennaEditor({
  antenna,
  onClose,
  onSave,
}: {
  antenna: AntennaModel;
  onClose: () => void;
  onSave: (a: AntennaModel) => void;
}) {
  const { t, num } = useT();
  const [draft, setDraft] = useState(antenna);
  const set = (patch: Partial<AntennaModel>) => setDraft((d) => ({ ...d, ...patch }));
  const estimate = estimateDirectivityDbi(draft);
  return (
    <Modal
      opened
      onClose={onClose}
      size="80rem"
      yOffset="2dvh"
      title={draft.name || t('cat.new')}
      closeButtonProps={{ 'aria-label': t('common.close') }}
    >
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 3, md: 4 }}>
          <TextField
            label={t('common.name')}
            value={draft.name}
            onCommit={(name) => name.trim() && set({ name: name.trim() })}
          />
          <TextField
            label={t('cat.manufacturer')}
            value={draft.manufacturer}
            onCommit={(manufacturer) => set({ manufacturer })}
          />
          <Select
            label={t('cat.type')}
            allowDeselect={false}
            value={draft.type}
            data={antennaTypes.map((x) => ({ value: x, label: t(`type.${x}`) }))}
            onChange={(v) => set({ type: v as AntennaModel['type'] })}
          />
          <NumericInput
            label={t('cat.gain')}
            min={-30}
            max={80}
            value={draft.gainDbi}
            onCommit={(gainDbi) => set({ gainDbi })}
          />
          <NumericInput
            label={t('cat.hbw')}
            min={0}
            max={360}
            value={draft.horizontalBeamwidthDeg}
            onClear={() => set({ horizontalBeamwidthDeg: null })}
            onCommit={(horizontalBeamwidthDeg) => set({ horizontalBeamwidthDeg })}
          />
          <NumericInput
            label={t('cat.vbw')}
            min={0}
            max={360}
            value={draft.verticalBeamwidthDeg}
            onClear={() => set({ verticalBeamwidthDeg: null })}
            onCommit={(verticalBeamwidthDeg) => set({ verticalBeamwidthDeg })}
          />
          <NumericInput
            label={t('cat.size')}
            min={0.001}
            max={100}
            value={draft.largestDimensionM}
            onClear={() => set({ largestDimensionM: null })}
            onCommit={(largestDimensionM) => set({ largestDimensionM })}
          />
          <NumericInput
            label={t('cat.vswr')}
            min={1}
            max={100}
            value={draft.vswr}
            onCommit={(vswr) => set({ vswr })}
          />
          <Select
            label={t('cat.pol')}
            allowDeselect={false}
            value={draft.polarization}
            data={polarizations.map((x) => ({ value: x, label: t(`pol.${x}`) }))}
            onChange={(v) => set({ polarization: v as AntennaModel['polarization'] })}
          />
          <TextField
            label={t('cat.source')}
            value={draft.provenance.source}
            onCommit={(source) => set({ provenance: { ...draft.provenance, source } })}
          />
          <Select
            label={t('cat.status')}
            allowDeselect={false}
            value={draft.provenance.status}
            data={(['confirmed', 'unconfirmed', 'userEntered'] as const).map((x) => ({
              value: x,
              label: t(`prov.${x}`),
            }))}
            onChange={(v) =>
              set({
                provenance: {
                  ...draft.provenance,
                  status: v as AntennaModel['provenance']['status'],
                },
              })
            }
          />
        </SimpleGrid>
        {Number.isFinite(estimate) && canEstimateGain(draft) ? (
          Math.abs(draft.gainDbi - estimate) > 4 ? (
            <Alert color="yellow" py="xs">
              {t('cat.estimate', { value: num(estimate, 1) })}
            </Alert>
          ) : (
            <Text size="sm">{t('cat.estimate', { value: num(estimate, 1) })}</Text>
          )
        ) : null}
        <PatternEditor antenna={draft} onChange={set} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => onSave(draft)}>{t('common.save')}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
