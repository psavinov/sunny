export type EngineErrorCode =
  'frequencyOutOfRange' | 'invalidVswr' | 'invalidPattern' | 'invalidNumber';

/** Errors carry a code and parameters so that the interface can translate them. */
export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(`${code} ${JSON.stringify(params)}`);
    this.name = 'EngineError';
  }
}
