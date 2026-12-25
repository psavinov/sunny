import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../../tests/fixtures';
import { StaleProjectError } from '../data/db';
import { createInstallation } from '../domain/factory';
import type { Project } from '../domain/schema';
import { startAutosave, type SaveStatus } from './autosave';
import { createProjectStore, isDirty } from './projectStore';

const setup = () => {
  const s = createProjectStore();
  s.getState().open(sampleProject());
  return s;
};

describe('project store', () => {
  it('ignores changes without a project', () => {
    const s = createProjectStore();
    s.getState().updateSite({ name: 'x' });
    s.getState().undo();
    s.getState().redo();
    s.getState().moveInstallation('x', 1);
    expect(s.getState().project).toBeNull();
  });
  it('every change can be undone and redone', () => {
    const s = setup();
    const a = s.getState();
    const [i1, i2] = a.project!.installations;
    const steps = [
      () => a.updateSite({ name: 'N' }),
      () => a.addInstallation(createInstallation()),
      () => a.updateInstallation(i1!.id, { heightM: 5 }),
      () => a.duplicateInstallation(i1!.id),
      () => a.moveInstallation(i1!.id, 1),
      () => a.removeInstallation(i2!.id),
      () =>
        a.addControlPoint({
          description: '',
          distanceM: 1,
          azimuthDeg: 2,
          heightM: 3,
          measuredUwPerCm2: null,
          instrument: '',
          measuredOn: '',
          uncertaintyPercent: null,
        }),
      () => a.updateControlPoint('cp1', { heightM: 9 }),
      () => a.removeControlPoint('cp1'),
      () => a.updateCalculation({ accuracyM: 2 }),
      () => a.updateReport({ city: 'C' }),
    ];
    const states = [s.getState().project];
    for (const step of steps) {
      step();
      expect(s.getState().project).not.toEqual(states.at(-1));
      states.push(s.getState().project);
    }
    for (let k = steps.length - 1; k >= 0; k--) {
      a.undo();
      expect(s.getState().project).toBe(states[k]);
    }
    expect(isDirty(s.getState())).toBe(false);
    for (let k = 1; k < states.length; k++) {
      a.redo();
      expect(s.getState().project).toBe(states[k]);
    }
    a.undo();
    a.updateSite({ name: 'branch' });
    expect(s.getState().future).toEqual([]);
  });
  it('duplicates with new ids', () => {
    const s = setup();
    s.getState().duplicateInstallation(s.getState().project!.installations[0]!.id);
    const ids = s
      .getState()
      .project!.installations.flatMap((i) => [i.id, ...i.channels.map((c) => c.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('rejects invalid values and stays unchanged', () => {
    const s = setup();
    const before = s.getState().project;
    expect(() =>
      s.getState().updateInstallation(before!.installations[0]!.id, { heightM: -1 }),
    ).toThrow();
    expect(s.getState().project).toBe(before);
    s.getState().moveInstallation(before!.installations[0]!.id, -1);
    expect(s.getState().project).toBe(before);
  });
  it('keeps unchanged parts as the same objects', () => {
    const s = setup();
    const before = s.getState().project!.installations;
    s.getState().updateSite({ name: 'x' });
    expect(s.getState().project!.installations).toBe(before);
  });
  it('limits history and clears on close', () => {
    const s = setup();
    for (let i = 0; i < 120; i++) s.getState().updateSite({ name: String(i) });
    expect(s.getState().past).toHaveLength(100);
    s.getState().close();
    expect(s.getState().past).toEqual([]);
  });
});

describe('autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const run = (save: (p: Project, b: string | null) => Promise<Project>) => {
    const s = setup();
    const statuses: SaveStatus[] = [];
    return { s, statuses, auto: startAutosave(s, save, (x) => statuses.push(x), 100) };
  };
  it('saves once after a burst and passes on the last version', async () => {
    let n = 0;
    const save = vi.fn(async (p: Project, _b: string | null) => ({ ...p, updatedAt: `v${++n}` }));
    const { s, statuses } = run(save);
    s.getState().updateSite({ name: 'a' });
    s.getState().updateSite({ name: 'b' });
    await vi.advanceTimersByTimeAsync(150);
    expect(save).toHaveBeenCalledTimes(1);
    expect(isDirty(s.getState())).toBe(false);
    s.getState().updateSite({ name: 'c' });
    await vi.advanceTimersByTimeAsync(150);
    expect(save.mock.calls.map((c) => c[1])).toEqual(['2026-01-02T03:04:05.000Z', 'v1']);
    expect(statuses).toEqual(['saving', 'saved', 'saving', 'saved']);
  });
  it('stops after a conflict', async () => {
    const save = vi.fn(async () => {
      throw new StaleProjectError();
    });
    const { s, statuses, auto } = run(save);
    s.getState().updateSite({ name: 'a' });
    await auto.flush();
    s.getState().updateSite({ name: 'b' });
    await auto.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe('conflict');
    expect(isDirty(s.getState())).toBe(true);
  });
  it('reports a full disk and other failures, and retries', async () => {
    const errors: Error[] = [
      Object.assign(new Error(), { name: 'QuotaExceededError' }),
      new Error('x'),
    ];
    const { s, statuses, auto } = run(async () => {
      throw errors.shift()!;
    });
    s.getState().updateSite({ name: 'a' });
    await auto.flush();
    await auto.flush();
    expect(statuses).toEqual(['saving', 'quota', 'saving', 'failed']);
    auto.stop();
  });
});
