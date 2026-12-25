import { createStore } from 'zustand/vanilla';
import { newId } from '../domain/factory';
import {
  projectSchema,
  type Baseline,
  type Building,
  type BuildingSearch,
  type ControlPoint,
  type Installation,
  type Project,
  type Terrain,
  type Site,
} from '../domain/schema';

const HISTORY = 100;

export interface ProjectState {
  project: Project | null;
  past: Project[];
  future: Project[];
  /** The project object that was last saved. */
  saved: Project | null;
  open: (p: Project) => void;
  close: () => void;
  markSaved: (snapshot: Project) => void;
  undo: () => void;
  redo: () => void;
  updateSite: (patch: Partial<Site>) => void;
  addInstallation: (i: Installation) => void;
  updateInstallation: (id: string, patch: Partial<Installation>) => void;
  duplicateInstallation: (id: string) => void;
  removeInstallation: (id: string) => void;
  moveInstallation: (id: string, by: -1 | 1) => void;
  addControlPoint: (p: Omit<ControlPoint, 'id'>) => void;
  updateControlPoint: (id: string, patch: Partial<ControlPoint>) => void;
  removeControlPoint: (id: string) => void;
  /** Replaces the buildings; heights entered by the user are kept. */
  setBuildings: (found: Building[], search: BuildingSearch) => void;
  setBuildingHeight: (id: string, heightM: number | null) => void;
  setTerrain: (t: Terrain | null) => void;
  updateBaseline: (b: Baseline | null) => void;
  /** Keeps a copy of the current antennas for comparison. */
  rememberBaseline: (defaultName: string) => void;
  /** The remembered antennas become the current ones and the other way round. */
  swapBaseline: () => void;
  updateCalculation: (patch: Partial<Project['calculation']>) => void;
  updateReport: (patch: Partial<Project['report']>) => void;
}

const patchById = <T extends { id: string }>(items: T[], id: string, patch: Partial<T>): T[] =>
  items.map((i) => (i.id === id ? { ...i, ...patch, id } : i));

export const createProjectStore = () =>
  createStore<ProjectState>()((set, get) => {
    /** Every change goes through here: it is validated and can be undone. */
    const change = (f: (p: Project) => Project) => {
      const { project, past } = get();
      if (!project) return;
      const next = f(project);
      // The parsed copy is not kept: unchanged parts must stay the same objects, results rely on it.
      projectSchema.parse(next);
      set({ project: next, past: [...past, project].slice(-HISTORY), future: [] });
    };
    return {
      project: null,
      past: [],
      future: [],
      saved: null,
      open: (p) => set({ project: p, past: [], future: [], saved: p }),
      close: () => set({ project: null, past: [], future: [], saved: null }),
      markSaved: (snapshot) => set({ saved: snapshot }),
      undo: () => {
        const { project, past, future } = get();
        const prev = past.at(-1);
        if (project && prev)
          set({ project: prev, past: past.slice(0, -1), future: [project, ...future] });
      },
      redo: () => {
        const { project, past, future } = get();
        const next = future[0];
        if (project && next)
          set({ project: next, past: [...past, project], future: future.slice(1) });
      },
      updateSite: (patch) => change((p) => ({ ...p, site: { ...p.site, ...patch } })),
      addInstallation: (i) => change((p) => ({ ...p, installations: [...p.installations, i] })),
      updateInstallation: (id, patch) =>
        change((p) => ({ ...p, installations: patchById(p.installations, id, patch) })),
      duplicateInstallation: (id) =>
        change((p) => ({
          ...p,
          installations: p.installations.flatMap((i) =>
            i.id === id
              ? [
                  i,
                  {
                    ...structuredClone(i),
                    id: newId(),
                    channels: i.channels.map((c) => ({ ...c, id: newId() })),
                  },
                ]
              : [i],
          ),
        })),
      removeInstallation: (id) =>
        change((p) => ({ ...p, installations: p.installations.filter((i) => i.id !== id) })),
      moveInstallation: (id, by) => {
        const list = get().project?.installations ?? [];
        const from = list.findIndex((i) => i.id === id);
        const to = from + by;
        if (from < 0 || to < 0 || to >= list.length) return;
        change((p) => {
          const next = [...p.installations];
          next.splice(to, 0, ...next.splice(from, 1));
          return { ...p, installations: next };
        });
      },
      addControlPoint: (c) =>
        change((p) => ({ ...p, controlPoints: [...p.controlPoints, { ...c, id: newId() }] })),
      updateControlPoint: (id, patch) =>
        change((p) => ({ ...p, controlPoints: patchById(p.controlPoints, id, patch) })),
      removeControlPoint: (id) =>
        change((p) => ({ ...p, controlPoints: p.controlPoints.filter((c) => c.id !== id) })),
      setBuildings: (found, buildingSearch) =>
        change((p) => {
          const own = new Map(
            p.buildings.filter((b) => b.heightSource === 'user').map((b) => [b.id, b]),
          );
          const buildings = found.map((b) => {
            const old = own.get(b.id);
            return old ? { ...b, heightM: old.heightM, heightSource: old.heightSource } : b;
          });
          return { ...p, buildings, buildingSearch };
        }),
      setBuildingHeight: (id, heightM) =>
        change((p) => ({
          ...p,
          buildings: patchById(p.buildings, id, { heightM, heightSource: 'user' }),
        })),
      setTerrain: (terrain) => change((p) => ({ ...p, terrain })),
      updateBaseline: (baseline) => change((p) => ({ ...p, baseline })),
      rememberBaseline: (defaultName) =>
        change((p) => ({
          ...p,
          baseline: { name: p.baseline?.name ?? defaultName, installations: p.installations },
        })),
      swapBaseline: () =>
        change((p) =>
          p.baseline
            ? {
                ...p,
                installations: p.baseline.installations,
                baseline: { ...p.baseline, installations: p.installations },
              }
            : p,
        ),
      updateCalculation: (patch) =>
        change((p) => ({ ...p, calculation: { ...p.calculation, ...patch } })),
      updateReport: (patch) => change((p) => ({ ...p, report: { ...p.report, ...patch } })),
    };
  });

export const isDirty = (s: ProjectState) => s.project !== s.saved;
export const projectStore = createProjectStore();
