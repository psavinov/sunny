import type { NormProfile } from '../domain/norms';
import type { ControlPoint, Installation } from '../domain/schema';
import { searchBounds } from './bounds';
import { buildingResult, type BuildingInput, type BuildingsResult } from './buildings';
import type { Outline, Progress } from './contour';
import type { PointResult } from './field';
import { averagingOf } from './power';
import { prepare } from './prepare';
import { calculateZones, horizontalSection, verticalSection, type ZonesResult } from './sections';
import {
  controlPointResult,
  defaultHeights,
  DEFAULT_DISTANCES,
  distanceHeightTable,
  intensitySeries,
  type DistanceHeightTable,
  type Series,
} from './series';

export interface CalculationInput {
  installations: Installation[];
  controlPoints: ControlPoint[];
  profile: NormProfile;
  accuracyM: number;
  buildings?: BuildingInput[];
  /** Remembered antennas to compare with. */
  baseline?: Installation[];
}

export type Task =
  | { kind: 'zones' }
  | { kind: 'horizontal'; heightsM: number[] }
  | { kind: 'vertical'; azimuthDeg: number }
  | { kind: 'charts'; azimuthDeg: number; heightsM: number[]; maxDistanceM: number | null }
  | { kind: 'table'; azimuthDeg: number; distancesM: number[]; heightsM: number[] }
  | { kind: 'points' }
  | { kind: 'buildings' }
  | { kind: 'comparison' }
  | { kind: 'report' };

export interface HorizontalResult {
  heightM: number;
  outline: Outline;
}
export interface VerticalResult {
  azimuthDeg: number;
  outline: Outline;
}
export interface ChartResult {
  azimuthDeg: number;
  series: Series[];
}
export interface ComparisonResult {
  current: ZonesResult;
  baseline: ZonesResult | null;
}
export interface ReportAnalysis {
  zones: ZonesResult;
  horizontal: HorizontalResult[];
  vertical: VerticalResult[];
  charts: ChartResult[];
  tables: DistanceHeightTable[];
  points: PointResult[];
  buildings: BuildingsResult;
  baseline: ZonesResult | null;
  /** Zones without duty cycle and power reduction, when these change the result. */
  fullPower: ZonesResult | null;
}

export interface TaskResults {
  zones: ZonesResult;
  horizontal: HorizontalResult[];
  vertical: VerticalResult;
  charts: ChartResult;
  table: DistanceHeightTable;
  points: PointResult[];
  buildings: BuildingsResult;
  comparison: ComparisonResult;
  report: ReportAnalysis;
}
export type ResultOf<T extends Task> = TaskResults[T['kind']];

/** Heights of planned buildings used by the Delphi report: 2, 5, 10 ... 45 m. */
export const CHART_HEIGHTS = [2, 5, 10, 15, 20, 25, 30, 35, 40, 45];

export function runTask<T extends Task>(
  input: CalculationInput,
  task: T,
  onProgress?: Progress,
): ResultOf<T>;
export function runTask(
  input: CalculationInput,
  task: Task,
  onProgress?: Progress,
): TaskResults[Task['kind']] {
  const p = prepare(input.installations, input.profile);
  const reach = searchBounds(p)?.radiusM ?? 100;
  const accuracy = input.accuracyM;
  const done = (n: number, total: number) => onProgress?.(n / total);
  const buildingsIn = (zones: ZonesResult, progress?: Progress): BuildingsResult => {
    const all = input.buildings ?? [];
    return {
      zoneRadiusM: zones.restrictionZone.maxDistanceM,
      items: all.map((b, i) => {
        const result = buildingResult(p, b, accuracy);
        progress?.((i + 1) / all.length);
        return result;
      }),
    };
  };
  const baselineZones = (progress?: Progress) =>
    input.baseline
      ? calculateZones(prepare(input.baseline, input.profile), accuracy, progress)
      : null;
  switch (task.kind) {
    case 'zones':
      return calculateZones(p, accuracy, onProgress);
    case 'horizontal':
      return task.heightsM.map((heightM, i) => {
        const outline = horizontalSection(p, heightM, accuracy, (v) =>
          done(i + v, task.heightsM.length),
        );
        return { heightM, outline };
      });
    case 'vertical':
      return {
        azimuthDeg: task.azimuthDeg,
        outline: verticalSection(p, task.azimuthDeg, accuracy, onProgress),
      };
    case 'charts':
      return {
        azimuthDeg: task.azimuthDeg,
        series: intensitySeries(p, task.azimuthDeg, task.heightsM, task.maxDistanceM ?? reach),
      };
    case 'table':
      return distanceHeightTable(p, task.azimuthDeg, task.distancesM, task.heightsM);
    case 'points':
      return input.controlPoints.map((cp) => controlPointResult(p, cp));
    case 'buildings':
      return buildingsIn(
        calculateZones(p, accuracy, (v) => onProgress?.(v / 2)),
        (v) => onProgress?.(0.5 + v / 2),
      );
    case 'comparison':
      return {
        current: calculateZones(p, accuracy, (v) => onProgress?.(v / 2)),
        baseline: baselineZones((v) => onProgress?.(0.5 + v / 2)),
      };
    case 'report': {
      const active = input.installations.filter((i) => p.sources.some((s) => s.id === i.id));
      const unique = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);
      const heights = unique(active.map((i) => i.heightM));
      const azimuths = unique(active.map((i) => i.radiationAzimuthDeg));
      const total = 3 + heights.length + azimuths.length * 2;
      const zones = calculateZones(p, accuracy, (v) => done(v * 3, total));
      const horizontal = heights.map((heightM, i) => ({
        heightM,
        outline: horizontalSection(p, heightM, accuracy, (v) => done(3 + i + v, total)),
      }));
      const base = 3 + heights.length;
      const vertical = azimuths.map((azimuthDeg, i) => ({
        azimuthDeg,
        outline: verticalSection(p, azimuthDeg, accuracy, (v) => done(base + i + v, total)),
      }));
      const limit = Math.max(50, zones.restrictionZone.maxDistanceM * 1.5);
      const charts = azimuths.map((azimuthDeg) => ({
        azimuthDeg,
        series: intensitySeries(p, azimuthDeg, CHART_HEIGHTS, limit),
      }));
      const rows = defaultHeights(active.map((i) => i.heightM));
      const tables = azimuths.map((a) => distanceHeightTable(p, a, DEFAULT_DISTANCES, rows));
      const points = input.controlPoints.map((cp) => controlPointResult(p, cp));
      const buildings = buildingsIn(zones);
      const baseline = baselineZones();
      const fullPower = active.some((i) =>
        i.channels.some((c) => c.enabled && averagingOf(c, input.profile) < 1),
      )
        ? calculateZones(
            prepare(input.installations, { ...input.profile, averaging: 'none' }),
            accuracy,
          )
        : null;
      onProgress?.(1);
      return {
        zones,
        horizontal,
        vertical,
        charts,
        tables,
        points,
        buildings,
        baseline,
        fullPower,
      };
    }
  }
}
