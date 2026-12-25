import type { Project } from '../domain/schema';
import type { ProjectState } from './projectStore';
import type { StoreApi } from 'zustand/vanilla';

export type SaveStatus = 'saved' | 'saving' | 'conflict' | 'quota' | 'failed';

export interface Autosave {
  flush: () => Promise<void>;
  stop: () => void;
}

/** Saves shortly after a change. Saves run one after another, each on top of the previous one. */
export function startAutosave(
  store: StoreApi<ProjectState>,
  save: (p: Project, basedOn: string | null) => Promise<Project>,
  onStatus: (s: SaveStatus) => void,
  delayMs = 400,
): Autosave {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();
  const versions = new Map<string, string>();
  let blocked = false;
  const run = async () => {
    const { project, saved } = store.getState();
    if (!project || project === saved || blocked) return;
    onStatus('saving');
    try {
      const stored = await save(project, versions.get(project.id) ?? saved?.updatedAt ?? null);
      versions.set(project.id, stored.updatedAt);
      if (store.getState().project?.id === project.id) store.getState().markSaved(project);
      onStatus('saved');
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      if (name === 'StaleProjectError') {
        blocked = true;
        onStatus('conflict');
      } else onStatus(name.includes('Quota') ? 'quota' : 'failed');
    }
  };
  const flush = () => {
    clearTimeout(timer);
    return (queue = queue.then(run));
  };
  const unsubscribe = store.subscribe((s, prev) => {
    if (s.project?.id !== prev.project?.id) {
      blocked = false;
      if (s.project) versions.set(s.project.id, s.project.updatedAt);
    }
    if (s.project === s.saved) return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delayMs);
  });
  return {
    flush,
    stop: () => {
      clearTimeout(timer);
      unsubscribe();
    },
  };
}
