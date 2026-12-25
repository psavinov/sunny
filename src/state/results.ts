import { useMemo } from 'react';
import { create } from 'zustand';
import { calculate, CancelledError, type Run } from '../calc/client';
import { profileOf } from '../domain/norms';
import type { Project } from '../domain/schema';
import { toXY } from '../map/geo';
import type { CalculationInput, ResultOf, Task, TaskResults } from '../engine';

type Kind = Task['kind'];
type Basis = Pick<
  Project,
  'installations' | 'controlPoints' | 'calculation' | 'buildings' | 'baseline' | 'terrain'
> &
  Pick<Project['site'], 'position'>;
export interface Entry<K extends Kind> {
  task: Extract<Task, { kind: K }>;
  result: TaskResults[K];
  basis: Basis;
}

interface State {
  projectId: string | null;
  entries: Partial<{ [K in Kind]: Entry<K> }>;
  running: { kind: Kind; progress: number; cancel: () => void } | null;
  run: <T extends Task>(project: Project, task: T) => Promise<ResultOf<T> | null>;
}

function buildingInput({ site: { position }, buildings }: Project) {
  if (!position) return [];
  return buildings.map(({ id, heightM, outlines }) => ({
    id,
    heightM,
    outlines: outlines.map((ring) =>
      ring.map((c): [number, number] => {
        const { x, y } = toXY(position, c);
        return [x, y];
      }),
    ),
  }));
}

/** Heights loaded for another place do not count. */
export const hasTerrain = ({ terrain, site: { position } }: Project): boolean =>
  terrain !== null &&
  position !== null &&
  terrain.latitude === position.latitude &&
  terrain.longitude === position.longitude;

function terrainInput(p: Project): Pick<CalculationInput, 'terrain'> {
  if (!p.terrain || !hasTerrain(p)) return {};
  const { spacingM, size, heightsM, baseM } = p.terrain;
  return { terrain: { spacingM, size, heightsM: heightsM.map((h) => h - baseM) } };
}

export const inputOf = (p: Project): CalculationInput => ({
  buildings: buildingInput(p),
  ...(p.baseline ? { baseline: p.baseline.installations } : {}),
  ...terrainInput(p),
  installations: p.installations,
  controlPoints: p.controlPoints,
  profile: profileOf(p),
  accuracyM: p.calculation.accuracyM,
});

/** Results stay while the user moves between tabs. They belong to one project. */
export const useResults = create<State>()((set, get) => ({
  projectId: null,
  entries: {},
  running: null,
  run: async (project, task) => {
    get().running?.cancel();
    if (get().projectId !== project.id) set({ projectId: project.id, entries: {} });
    const run: Run<ResultOf<typeof task>> = calculate(inputOf(project), task, (progress) =>
      set((s) => (s.running?.cancel === run.cancel ? { running: { ...s.running, progress } } : s)),
    );
    set({ running: { kind: task.kind, progress: 0, cancel: run.cancel } });
    try {
      const result = await run.result;
      const basis = {
        installations: project.installations,
        controlPoints: project.controlPoints,
        calculation: project.calculation,
        buildings: project.buildings,
        baseline: project.baseline,
        terrain: project.terrain,
        position: project.site.position,
      };
      set((s) =>
        s.projectId === project.id
          ? { entries: { ...s.entries, [task.kind]: { task, result, basis } } }
          : s,
      );
      return result;
    } catch (e) {
      if (e instanceof CancelledError) return null;
      throw e;
    } finally {
      set((s) => (s.running?.cancel === run.cancel ? { running: null } : s));
    }
  },
}));

const USES_POINTS: Kind[] = ['points', 'report'];
const USES_BUILDINGS: Kind[] = ['buildings', 'report'];
const USES_BASELINE: Kind[] = ['comparison', 'report'];

/** Stored result with a mark that says whether the source data has changed since. */
export function useResult<K extends Kind>(
  project: Project,
  kind: K,
): { entry: Entry<K>; outdated: boolean } | null {
  const entry = useResults((s) =>
    s.projectId === project.id ? (s.entries[kind] as Entry<K> | undefined) : undefined,
  );
  return useMemo(() => {
    if (!entry) return null;
    const { basis: b } = entry;
    const outdated =
      b.installations !== project.installations ||
      b.calculation !== project.calculation ||
      b.terrain !== project.terrain ||
      (project.terrain !== null && b.position !== project.site.position) ||
      (USES_POINTS.includes(kind) && b.controlPoints !== project.controlPoints) ||
      (USES_BASELINE.includes(kind) &&
        b.baseline?.installations !== project.baseline?.installations) ||
      (USES_BUILDINGS.includes(kind) &&
        (b.buildings !== project.buildings || b.position !== project.site.position));
    return { entry, outdated };
  }, [entry, project, kind]);
}
