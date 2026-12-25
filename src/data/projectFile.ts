import { parseProject, PROJECT_SCHEMA_VERSION, type Project } from '../domain/schema';
import { ImportError } from './importTypes';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
const FORMAT = 'sunny-project';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const part = (v: unknown): Json => (isObject(v) ? v : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(part) : []);

/** migrations[n] converts version n to n + 1. */
export const migrations: Record<number, (p: Json) => Json> = {
  1: (p) => {
    const report = part(p['report']);
    const sections = { ...part(report['sections']), buildings: true };
    return { ...p, buildings: [], buildingSearch: null, report: { ...report, sections } };
  },
  2: (p) => {
    const report = part(p['report']);
    const sections = { ...part(report['sections']), comparison: true };
    return {
      ...p,
      baseline: null,
      terrain: null,
      calculation: { ...part(p['calculation']), fieldFactorK: null },
      report: { ...report, sections },
      controlPoints: list(p['controlPoints']).map((c) => ({
        measuredUwPerCm2: null,
        ...c,
        instrument: '',
        measuredOn: '',
        uncertaintyPercent: null,
      })),
      installations: list(p['installations']).map((i) => ({
        ...i,
        channels: list(i['channels']).map((c) => ({
          ...c,
          dutyCycle: 1,
          powerReduction: 1,
          averagingBasis: '',
        })),
      })),
    };
  },
};

export function migrate(
  data: unknown,
  steps = migrations,
  target = PROJECT_SCHEMA_VERSION,
): unknown {
  if (!isObject(data) || typeof data['schemaVersion'] !== 'number')
    throw new ImportError('invalidProject', { path: 'schemaVersion' });
  let p = data;
  let v = data['schemaVersion'];
  if (v > target) throw new ImportError('newerVersion', { version: v });
  while (v < target) {
    const step = steps[v];
    if (!step) throw new ImportError('invalidProject', { path: 'schemaVersion' });
    p = { ...step(p), schemaVersion: ++v };
  }
  return p;
}

export function serializeProject(project: Project): string {
  return JSON.stringify({ format: FORMAT, project }, null, 1);
}

export function assertSize(bytes: number): void {
  if (bytes > MAX_FILE_BYTES)
    throw new ImportError('fileTooLarge', { maxMb: MAX_FILE_BYTES / 1024 / 1024 });
}

export function parseStored(data: unknown): Project {
  const parsed = parseProject(migrate(data));
  if (!parsed.ok) throw new ImportError('invalidProject', { path: parsed.issues[0]!.path });
  return parsed.project;
}

export function deserializeProject(text: string): Project {
  assertSize(text.length);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('invalidJson');
  }
  if (!isObject(data) || data['format'] !== FORMAT)
    throw new ImportError('invalidProject', { path: 'format' });
  return parseStored(data['project']);
}

export function safeFileName(name: string, fallback: string): string {
  const cleaned = Array.from(name)
    .map((c) => (c < ' ' || '<>:"/\\|?*'.includes(c) ? '_' : c))
    .join('');
  return (
    cleaned
      .trim()
      .replace(/[. ]+$/, '')
      .slice(0, 100) || fallback
  );
}
