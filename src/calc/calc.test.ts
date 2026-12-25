import { describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../../tests/fixtures';
import { DEFAULT_PROFILE } from '../domain/norms';
import { runTask, type CalculationInput, type Task } from '../engine';
import { calculate, CalculationError, CancelledError, type WorkerLike } from './client';
import { handleRequest } from './handle';
import type { Response } from './protocol';

const p = sampleProject();
const input: CalculationInput = {
  installations: p.installations,
  controlPoints: p.controlPoints,
  profile: DEFAULT_PROFILE,
  accuracyM: 1,
};
const tasks: Task[] = [
  { kind: 'zones' },
  { kind: 'horizontal', heightsM: [8, 30] },
  { kind: 'vertical', azimuthDeg: 120 },
  { kind: 'charts', azimuthDeg: 120, heightsM: [2, 30], maxDistanceM: null },
  { kind: 'charts', azimuthDeg: 0, heightsM: [2], maxDistanceM: 50 },
  { kind: 'table', azimuthDeg: 120, distancesM: [10, 60], heightsM: [2, 12] },
  { kind: 'points' },
  { kind: 'report' },
];
const fake = (behave: (post: (r: Response) => void, w: WorkerLike, msg: never) => void) => {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    terminate: vi.fn(),
    postMessage: (m: unknown) =>
      queueMicrotask(() =>
        behave((r) => w.onmessage?.call(w as Worker, { data: r } as MessageEvent), w, m as never),
      ),
  };
  return w;
};

describe('tasks', () => {
  it.each(tasks)('the worker gives the direct result for $kind', async (task) => {
    const w = fake((post, _w, m) => handleRequest(m, post));
    const seen: number[] = [];
    expect(
      await calculate(
        input,
        task,
        (v) => seen.push(v),
        () => w,
      ).result,
    ).toEqual(runTask(input, task));
    expect(seen.every((v) => v >= 0 && v <= 1 + 1e-9)).toBe(true);
    expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('report covers antenna heights and azimuths', () => {
    const r = runTask(input, { kind: 'report' });
    expect(r.horizontal.map((h) => h.heightM)).toEqual([8, 30]);
    expect(r.vertical.map((v) => v.azimuthDeg)).toEqual([0, 120]);
    expect(r.points[0]!.sUwPerCm2).toBeCloseTo(
      runTask(input, { kind: 'points' })[0]!.sUwPerCm2,
      12,
    );
  });
});

describe('client', () => {
  it('cancels at once', async () => {
    const w = fake(() => {});
    const run = calculate(input, { kind: 'zones' }, undefined, () => w);
    run.cancel();
    await expect(run.result).rejects.toBeInstanceOf(CancelledError);
    expect(w.terminate).toHaveBeenCalled();
  });
  it('passes engine errors with their code', async () => {
    const bad = structuredClone(input);
    bad.installations[0]!.channels[0]!.frequencyMHz = 1e9;
    const w = fake((post, _w, m) => handleRequest(m, post));
    await expect(
      calculate(bad, { kind: 'zones' }, undefined, () => w).result,
    ).rejects.toMatchObject({ code: 'frequencyOutOfRange' });
  });
  it('reports a crash', async () => {
    const w = fake((_p, self) =>
      self.onerror?.call(self as Worker, { message: 'boom' } as ErrorEvent),
    );
    await expect(calculate(input, { kind: 'zones' }, undefined, () => w).result).rejects.toEqual(
      new CalculationError('unexpected', { detail: 'boom' }),
    );
    const out: Response[] = [];
    handleRequest({ input: null as never, task: { kind: 'zones' } }, (r) => out.push(r));
    expect(out[0]).toMatchObject({ type: 'error', code: 'unexpected' });
  });
});
