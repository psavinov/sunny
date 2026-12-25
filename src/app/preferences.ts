import { z } from 'zod';
import { create } from 'zustand';
import { SHIPPED_LEGACY_CONVENTION } from '../domain/angles';

const quarter = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const flag = z.union([z.literal(0), z.literal(1)]);
const browserLanguage = () =>
  (navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en') as 'ru' | 'en';

const schema = z.object({
  language: z.enum(['ru', 'en']).catch(browserLanguage),
  map: z.enum(['vector', 'raster', 'none']).catch('vector'),
  legacyAngles: z
    .object({
      azimuthZero: quarter,
      azimuthDirection: flag,
      elevationZero: quarter,
      elevationDirection: flag,
    })
    .catch(SHIPPED_LEGACY_CONVENTION),
  signatories: z
    .object({
      company: z.string(),
      city: z.string(),
      registration: z.string(),
      projectManager: z.string(),
      leadEngineer: z.string(),
      director: z.string(),
    })
    .catch({
      company: '',
      city: '',
      registration: '',
      projectManager: '',
      leadEngineer: '',
      director: '',
    }),
});
export type Preferences = z.infer<typeof schema>;

const KEY = 'sunny.preferences';

export function readPreferences(): Preferences {
  let raw: unknown = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    raw = {}; // Damaged preferences are replaced by the defaults.
  }
  return schema.parse(typeof raw === 'object' && raw !== null ? raw : {});
}

export const usePreferences = create<
  Preferences & { set: (patch: Partial<Preferences>) => void }
>()((set, get) => ({
  ...readPreferences(),
  set: (patch) => {
    set(patch);
    const { set: _set, ...values } = get();
    localStorage.setItem(KEY, JSON.stringify(values));
  },
}));
