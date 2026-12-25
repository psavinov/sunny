import type { AntennaModel } from '../domain/schema';
import { antennaModelSchema } from '../domain/schema';
import type { ReferenceItem } from './db';
import { DISH_ID } from './dishes';
import type { AttenuationPoint } from './feeders';
import antennas from './seed/antennas.json';
import feeders from './seed/feeders.json';
import transmitters from './seed/transmitters.json';

export const BUILT_IN_ANTENNAS: AntennaModel[] = antennas.map((a) => antennaModelSchema.parse(a));
const builtInIds = new Set(BUILT_IN_ANTENNAS.map((a) => a.id));
export const isBuiltIn = (id: string) => builtInIds.has(id) || id.startsWith(DISH_ID);

export interface FeederInfo {
  name: string;
  points: AttenuationPoint[];
  source?: string;
  url?: string;
}
export const FEEDERS: FeederInfo[] = [
  ...feeders.confirmed,
  ...feeders.nameOnly.map((name) => ({ name, points: [] })),
];
export const feederSource = (name: string) => FEEDERS.find((f) => f.name === name);

export function builtInReferences(kind: ReferenceItem['kind'], language: 'ru' | 'en'): string[] {
  if (kind === 'feeder') return FEEDERS.map((f) => f.name);
  if (kind === 'transmitter') return transmitters.map((t) => t[language]);
  return [];
}
export const feederPoints = (name: string): AttenuationPoint[] =>
  FEEDERS.find((f) => f.name === name)?.points ?? [];
