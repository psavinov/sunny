import {
  Alert,
  Button,
  Group,
  Progress,
  Select,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { isExpired, PROFILES, profileOf } from '../../domain/norms';
import type { Project } from '../../domain/schema';
import { DEFAULT_DISTANCES, defaultHeights, type Task } from '../../engine';
import { useT, type UiKey } from '../../i18n';
import { parseNumber } from '../../i18n/format';
import { projectStore } from '../../state/projectStore';
import { neededRadius } from '../site/TerrainForm';
import { terrainReach } from '../../map/terrain';
import { hasTerrain, useResult, useResults } from '../../state/results';
import { NumericInput } from '../../ui/fields';
import { showError } from '../../ui/toasts';
import { Warnings } from '../antennas/InstallationsPage';
import { BuildingsView } from './BuildingsView';
import { VolumeView } from './VolumeView';
import { ComparisonView } from './ComparisonView';
import { PointsTable } from './PointsTable';
import { ChartsView, HorizontalView, TableView, VerticalView, ZonesView } from './views';

const MODES = [
  'zones',
  'horizontal',
  'vertical',
  'charts',
  'table',
  'points',
  'buildings',
  'comparison',
  'volume',
] as const;
type Mode = (typeof MODES)[number];

export function parseList(text: string): number[] | null {
  const parts = text
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(parseNumber);
  return parts.length > 0 && parts.length <= 50 && parts.every((v) => v !== null && v >= 0)
    ? [...new Set(parts as number[])]
    : null;
}

function HeightList({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const { t, num } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && parseList(draft) === null;
  return (
    <TextInput
      label={t('calc.heights')}
      value={draft ?? value.map((v) => num(v)).join('; ')}
      error={bad ? t('calc.listError') : null}
      onChange={(e) => {
        setDraft(e.currentTarget.value);
        const v = parseList(e.currentTarget.value);
        if (v) onChange(v);
      }}
      onBlur={() => {
        if (!bad) setDraft(null);
      }}
    />
  );
}

function terrainProblemOf(project: Project): UiKey | null {
  if (!project.terrain) return null;
  if (!hasTerrain(project)) return 'terrain.moved';
  const reach = neededRadius(project);
  return reach > terrainReach(project.terrain) ? 'terrain.small' : null;
}

export function CalculationPage({ project }: { project: Project }) {
  const { t, num, language } = useT();
  const active = project.installations.filter(
    (i) => i.enabled && i.channels.some((c) => c.enabled && c.powerW > 0),
  );
  const antennaHeights = [...new Set(active.map((i) => i.heightM))].sort((a, b) => a - b);
  const { mode: param } = useParams();
  const navigate = useNavigate();
  const mode = MODES.find((m) => m === param) ?? 'zones';
  const [heights, setHeights] = useState<Partial<Record<Mode, number[]>>>({});
  const [azimuth, setAzimuth] = useState<number | null>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [log, setLog] = useState(false);
  const [today] = useState(() => new Date().toISOString());
  const { run, running } = useResults();
  const profile = profileOf(project);
  const terrainProblem = useMemo(() => terrainProblemOf(project), [project]);
  const azimuthDeg = azimuth ?? active[0]?.radiationAzimuthDeg ?? 0;
  const defaults: Partial<Record<Mode, number[]>> = {
    horizontal: antennaHeights.length > 0 ? antennaHeights : [2],
    charts: [2, 5, 10, 15, 20, 25],
    table: defaultHeights(antennaHeights),
  };
  const list = heights[mode] ?? defaults[mode] ?? [];
  const results = {
    zones: useResult(project, 'zones'),
    horizontal: useResult(project, 'horizontal'),
    vertical: useResult(project, 'vertical'),
    charts: useResult(project, 'charts'),
    table: useResult(project, 'table'),
    points: useResult(project, 'points'),
    buildings: useResult(project, 'buildings'),
    comparison: useResult(project, 'comparison'),
    volume: useResult(project, 'volume'),
  };
  const task: Task =
    mode === 'zones' ||
    mode === 'points' ||
    mode === 'buildings' ||
    mode === 'comparison' ||
    mode === 'volume'
      ? { kind: mode }
      : mode === 'horizontal'
        ? { kind: mode, heightsM: list }
        : mode === 'vertical'
          ? { kind: mode, azimuthDeg }
          : mode === 'charts'
            ? { kind: mode, azimuthDeg, heightsM: list, maxDistanceM: distance }
            : { kind: mode, azimuthDeg, distancesM: DEFAULT_DISTANCES, heightsM: list };
  const taskKey = JSON.stringify(task);
  const start = useCallback(() => {
    void run(project, JSON.parse(taskKey) as Task).catch(showError);
  }, [run, project, taskKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [start]);

  const current = results[mode];
  const stale =
    current !== null && (current.outdated || JSON.stringify(current.entry.task) !== taskKey);
  return (
    <Stack>
      {isExpired(profile, today) ? (
        <Alert color="red">{t('calc.expired', { date: profile.validUntil! })}</Alert>
      ) : null}
      <Warnings project={project} topic="method" />
      {project.terrain ? (
        <Alert color={terrainProblem ? 'red' : 'blue'}>
          {t(terrainProblem ?? 'terrain.used', { base: num(project.terrain.baseM, 1) })}
        </Alert>
      ) : null}
      <Group align="end">
        <Select
          label={t('calc.profile')}
          allowDeselect={false}
          w={360}
          value={profile.id}
          data={PROFILES.map((p) => ({ value: p.id, label: p.name[language] }))}
          onChange={(v) =>
            projectStore
              .getState()
              .updateCalculation({ normProfileId: v ?? profile.id, fieldFactorK: null })
          }
        />
        {profile.fieldFactors.length > 1 ? (
          <Select
            label={t('calc.reflection')}
            allowDeselect={false}
            value={String(profile.fieldFactorK)}
            data={profile.fieldFactors.map((k) => ({ value: String(k), label: num(k) }))}
            onChange={(v) =>
              projectStore
                .getState()
                .updateCalculation({ fieldFactorK: v === null ? null : Number(v) })
            }
          />
        ) : null}
      </Group>
      <SegmentedControl
        aria-label={t('calc.mode')}
        value={mode}
        onChange={(v) => void navigate(`/project/${project.id}/calculation/${v}`)}
        style={{ flexWrap: 'wrap' }}
        data={MODES.map((m) => ({ value: m, label: t(`calc.${m}` as UiKey) }))}
      />
      <Group align="end">
        {mode === 'zones' ||
        mode === 'horizontal' ||
        mode === 'vertical' ||
        mode === 'buildings' ||
        mode === 'comparison' ||
        mode === 'volume' ? (
          <NumericInput
            label={t('calc.accuracy')}
            min={0.1}
            max={50}
            value={project.calculation.accuracyM}
            onCommit={(accuracyM) => projectStore.getState().updateCalculation({ accuracyM })}
          />
        ) : null}
        {mode === 'vertical' || mode === 'charts' || mode === 'table' ? (
          <NumericInput
            label={t('calc.azimuth')}
            min={0}
            max={359.999}
            value={azimuthDeg}
            onCommit={setAzimuth}
          />
        ) : null}
        {defaults[mode] ? (
          <HeightList
            key={mode}
            value={list}
            onChange={(v) => setHeights((h) => ({ ...h, [mode]: v }))}
          />
        ) : null}
        {mode === 'charts' ? (
          <NumericInput
            label={t('calc.maxDistance')}
            min={1}
            max={100000}
            value={distance}
            onCommit={setDistance}
            onClear={() => setDistance(null)}
          />
        ) : null}
        {mode === 'charts' ? (
          <Switch
            label={t('calc.log')}
            checked={log}
            onChange={(e) => setLog(e.currentTarget.checked)}
          />
        ) : null}
        {running ? (
          <Button color="red" onClick={running.cancel}>
            {t('calc.cancel')}
          </Button>
        ) : (
          <Button onClick={start} disabled={active.length === 0}>
            {t('calc.run')}
          </Button>
        )}
      </Group>
      {active.length === 0 ? <Text c="dimmed">{t('calc.noSources')}</Text> : null}
      {running ? (
        <Progress
          value={running.progress * 100}
          aria-label={t('calc.progress', { value: num(running.progress * 100, 0) })}
        />
      ) : null}
      {stale ? <Alert color="yellow">{t('calc.outdated')}</Alert> : null}
      <div style={stale && mode !== 'points' && mode !== 'buildings' ? { opacity: 0.5 } : {}}>
        {mode === 'zones' && results.zones ? (
          <ZonesView project={project} zones={results.zones.entry.result} />
        ) : null}
        {mode === 'horizontal' && results.horizontal ? (
          <HorizontalView project={project} result={results.horizontal.entry.result} />
        ) : null}
        {mode === 'vertical' && results.vertical ? (
          <VerticalView project={project} result={results.vertical.entry.result} />
        ) : null}
        {mode === 'charts' && results.charts ? (
          <ChartsView project={project} result={results.charts.entry.result} log={log} />
        ) : null}
        {mode === 'table' && results.table ? (
          <TableView result={results.table.entry.result} />
        ) : null}
        {mode === 'buildings' ? (
          <BuildingsView
            project={project}
            result={results.buildings?.entry.result ?? null}
            outdated={results.buildings?.outdated ?? false}
          />
        ) : null}
        {mode === 'volume' && results.volume ? (
          <VolumeView project={project} result={results.volume.entry.result} />
        ) : null}
        {mode === 'comparison' ? (
          <ComparisonView project={project} result={results.comparison?.entry.result ?? null} />
        ) : null}
        {mode === 'points' ? (
          <PointsTable
            project={project}
            results={
              results.points && !results.points.outdated ? results.points.entry.result : null
            }
          />
        ) : null}
      </div>
    </Stack>
  );
}
