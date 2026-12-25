import type { CalculationInput, ResultOf, Task } from '../engine';
import type { Request, Response } from './protocol';

export class CalculationError extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, string | number>,
  ) {
    super(code);
    this.name = 'CalculationError';
  }
}
export class CancelledError extends Error {}

export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;
const createWorker = (): WorkerLike =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

export interface Run<R> {
  result: Promise<R>;
  cancel: () => void;
}

/** One worker per run. Cancelling terminates it, so it takes effect at once. */
export function calculate<T extends Task>(
  input: CalculationInput,
  task: T,
  onProgress?: (v: number) => void,
  create = createWorker,
): Run<ResultOf<T>> {
  const worker = create();
  let abort = () => {};
  const result = new Promise<ResultOf<T>>((resolve, reject) => {
    const finish = (action: () => void) => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      action();
    };
    abort = () => finish(() => reject(new CancelledError()));
    worker.onmessage = (e: MessageEvent<Response>) => {
      const r = e.data;
      if (r.type === 'progress') onProgress?.(r.value);
      else if (r.type === 'result') finish(() => resolve(r.result as ResultOf<T>));
      else finish(() => reject(new CalculationError(r.code, r.params)));
    };
    worker.onerror = (e) =>
      finish(() =>
        reject(new CalculationError('unexpected', { detail: (e as ErrorEvent).message ?? '' })),
      );
    worker.postMessage({ input, task } satisfies Request);
  });
  return { result, cancel: () => abort() };
}
