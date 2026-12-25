import { z } from 'zod';
import citations from './citations.ru.json';
import { signalTypeSchema, type SignalType } from './schema';

const limitSchema = z.discriminatedUnion('quantity', [
  z.object({ quantity: z.literal('E'), limitVPerM: z.number().positive() }),
  z.object({ quantity: z.literal('S'), limitUwPerCm2: z.number().positive() }),
  /** Field limit a * f^b with f in MHz. */
  z.object({ quantity: z.literal('EPower'), a: z.number().positive(), b: z.number() }),
]);
export type Limit = z.infer<typeof limitSchema>;

/** Each band covers fromMHz < f <= toMHz; the first band also includes its lower edge. */
export const normProfileSchema = z.object({
  id: z.string(),
  version: z.string(),
  validUntil: z.string().nullable(),
  fieldFactorK: z.number().positive(),
  groundLevelHeightM: z.number().positive(),
  bands: z
    .array(
      z.object({
        id: z.string(),
        fromMHz: z.number().positive(),
        toMHz: z.number().positive(),
        limit: limitSchema,
        special: z.array(z.object({ signalTypes: z.array(signalTypeSchema), limit: limitSchema })),
      }),
    )
    .min(1),
  /** Printed in Russian documents only. */
  citationsRu: z.array(z.string()),
});
export type NormProfile = z.infer<typeof normProfileSchema>;
export type NormBand = NormProfile['bands'][number];

export const DEFAULT_PROFILE: NormProfile = {
  id: 'ru-population',
  version: '1',
  validUntil: '2027-03-01',
  fieldFactorK: 1.3,
  groundLevelHeightM: 2,
  bands: [
    { id: 'lf', fromMHz: 0.03, toMHz: 0.3, limit: { quantity: 'E', limitVPerM: 25 }, special: [] },
    { id: 'mf', fromMHz: 0.3, toMHz: 3, limit: { quantity: 'E', limitVPerM: 15 }, special: [] },
    { id: 'hf', fromMHz: 3, toMHz: 30, limit: { quantity: 'E', limitVPerM: 10 }, special: [] },
    {
      id: 'vhf',
      fromMHz: 30,
      toMHz: 300,
      limit: { quantity: 'E', limitVPerM: 3 },
      special: [
        { signalTypes: ['tvAnalog', 'tvDigital'], limit: { quantity: 'EPower', a: 21, b: -0.37 } },
      ],
    },
    {
      id: 'uhf',
      fromMHz: 300,
      toMHz: 300000,
      limit: { quantity: 'S', limitUwPerCm2: 10 },
      special: [],
    },
  ],
  citationsRu: citations,
};

const profiles = new Map([[DEFAULT_PROFILE.id, DEFAULT_PROFILE]]);

export function getProfile(id: string): NormProfile {
  const p = profiles.get(id);
  if (!p) throw new RangeError(`Unknown norm profile: ${id}`);
  return p;
}

export function findBand(profile: NormProfile, frequencyMHz: number): NormBand | undefined {
  return profile.bands.find(
    (b, i) =>
      (frequencyMHz > b.fromMHz || (i === 0 && frequencyMHz === b.fromMHz)) &&
      frequencyMHz <= b.toMHz,
  );
}

export function limitFor(band: NormBand, signalType: SignalType): Limit {
  return band.special.find((s) => s.signalTypes.includes(signalType))?.limit ?? band.limit;
}

export function isExpired(profile: NormProfile, isoDate: string): boolean {
  return profile.validUntil !== null && isoDate.slice(0, 10) >= profile.validUntil;
}
