import type { NormProfile } from '../domain/norms';
import type { ControlPoint, Installation } from '../domain/schema';
import { searchBounds } from './bounds';
import { buildingResult, type BuildingInput, type BuildingsResult } from './buildings';
import { dishResults, type DishResult } from './dish';
import type { Outline, Point, Polygon, Progress } from './contour';
import { groundOf, type TerrainInput } from './terrain';
import type { PointResult } from './field';
import { averagingOf } from './power';
import { prepare } from './prepare';
import {
  calculateZones,
  groundLine,
  horizontalSection,
  verticalSection,
  type ZonesResult,
} from './sections';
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
  terrain?: TerrainInput;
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
  | { kind: 'volume' }
  | { kind: 'report' };

export interface HorizontalResult {
  heightM: number;
  outline: Outline;
}
/** The part of space above the limit, cut into horizontal slabs. Heights are above the base of the site. */
export interface VolumeResult {
  slabs: { fromM: number; toM: number; polygons: Polygon[] }[];
}
export interface VerticalResult {
  azimuthDeg: number;
  outline: Outline;
  /** Ground along the azimuth. Null for flat ground. */
  ground: Point[] | null;
}
export interface ChartResult {
  azimuthDeg: number;
  series: Series[];
}
export interface ComparisonResult {
  current: ZonesResult;
  baseline: ZonesResult | null;
}
export interface ControlPointResult extends PointResult {
  dishes: DishResult[];
}
export interface ReportAnalysis {
  zones: ZonesResult;
  horizontal: HorizontalResult[];
  vertical: VerticalResult[];
  charts: ChartResult[];
  tables: DistanceHeightTable[];
  points: ControlPointResult[];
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
  points: ControlPointResult[];
  buildings: BuildingsResult;
  comparison: ComparisonResult;
  volume: VolumeResult;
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
  const ground = groundOf(input.terrain);
  const p = prepare(input.installations, input.profile, ground);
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
      ? calculateZones(prepare(input.baseline, input.profile, ground), accuracy, progress)
      : null;
  const pointsIn = (): ControlPointResult[] =>
    input.controlPoints.map((cp) => ({
      ...controlPointResult(p, cp),
      dishes: dishResults(input.installations, input.profile, cp, ground),
    }));
  const vertical = (azimuthDeg: number, progress?: Progress): VerticalResult => ({
    azimuthDeg,
    outline: verticalSection(p, azimuthDeg, accuracy, progress),
    ground: input.terrain ? groundLine(p, azimuthDeg, reach) : null,
  });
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
      return vertical(task.azimuthDeg, onProgress);
    case 'charts':
      return {
        azimuthDeg: task.azimuthDeg,
        series: intensitySeries(p, task.azimuthDeg, task.heightsM, task.maxDistanceM ?? reach),
      };
    case 'table':
      return distanceHeightTable(p, task.azimuthDeg, task.distancesM, task.heightsM);
    case 'points':
      return pointsIn();
    case 'buildings':
      return buildingsIn(
        calculateZones(p, accuracy, (v) => onProgress?.(v / 2)),
        (v) => onProgress?.(0.5 + v / 2),
      );
    case 'volume': {
      const step = Math.max(accuracy, reach / 100);
      const heights = calculateZones(p, step, (v) => onProgress?.(v / 2)).hazardHeights;
      if (!heights) return { slabs: [] };
      const thickness = Math.max(0.5, (heights.maxM - heights.minM) / 24);
      const n = Math.ceil((heights.maxM - heights.minM) / thickness - 1e-9);
      const slabs = Array.from({ length: n }, (_, i) => {
        const fromM = heights.minM + i * thickness;
        const toM = Math.min(heights.maxM, fromM + thickness);
        const { polygons } = horizontalSection(p, (fromM + toM) / 2, step);
        onProgress?.(0.5 + (i + 1) / n / 2);
        return { fromM, toM, polygons };
      });
      return { slabs: slabs.filter((s) => s.polygons.length > 0) };
    }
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
      const verticals = azimuths.map((a, i) => vertical(a, (v) => done(base + i + v, total)));
      const limit = Math.max(50, zones.restrictionZone.maxDistanceM * 1.5);
      const charts = azimuths.map((azimuthDeg) => ({
        azimuthDeg,
        series: intensitySeries(p, azimuthDeg, CHART_HEIGHTS, limit),
      }));
      const rows = defaultHeights(active.map((i) => i.heightM));
      const tables = azimuths.map((a) => distanceHeightTable(p, a, DEFAULT_DISTANCES, rows));
      const points = pointsIn();
      const buildings = buildingsIn(zones);
      const baseline = baselineZones();
      const fullPower = active.some((i) =>
        i.channels.some((c) => c.enabled && averagingOf(c, input.profile) < 1),
      )
        ? calculateZones(
            prepare(input.installations, { ...input.profile, averaging: 'none' }, ground),
            accuracy,
          )
        : null;
      onProgress?.(1);
      return {
        zones,
        horizontal,
        vertical: verticals,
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
