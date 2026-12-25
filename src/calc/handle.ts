import { EngineError, runTask } from '../engine';
import type { Request, Response } from './protocol';

/** Body of the worker, separate from the worker globals so that it can be tested. */
export function handleRequest(
  { input, task }: Request,
  post: (r: Response) => void,
  now = () => performance.now(),
): void {
  let last = -Infinity;
  try {
    const result = runTask(input, task, (value) => {
      const t = now();
      if (t - last < 50 && value < 1) return;
      last = t;
      post({ type: 'progress', value });
    });
    post({ type: 'result', result });
  } catch (e) {
    if (e instanceof EngineError) post({ type: 'error', code: e.code, params: e.params });
    else post({ type: 'error', code: 'unexpected', params: { detail: String(e) } });
  }
}
