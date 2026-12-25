import type { CalculationInput, Task, TaskResults } from '../engine';

export interface Request {
  input: CalculationInput;
  task: Task;
}
export type Response =
  | { type: 'progress'; value: number }
  | { type: 'result'; result: TaskResults[Task['kind']] }
  | { type: 'error'; code: string; params: Record<string, string | number> };
