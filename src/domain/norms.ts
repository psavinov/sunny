import { z } from 'zod';
import { signalTypeSchema, type SignalType } from './schema';

const power = z.object({ a: z.number().positive(), b: z.number() });
/** f is in MHz in every formula a * f^b. */
const limitSchema = z.discriminatedUnion('quantity', [
  z.object({ quantity: z.literal('E'), limitVPerM: z.number().positive() }),
  z.object({ quantity: z.literal('H'), limitAPerM: z.number().positive() }),
  z.object({ quantity: z.literal('S'), limitUwPerCm2: z.number().positive() }),
  /** V/m */
  power.extend({ quantity: z.literal('EPower') }),
  /** uW/cm2 */
  power.extend({ quantity: z.literal('SPower') }),
  /** The shares of the electric (V/m) and the magnetic (A/m) limit are added. */
  z.object({ quantity: z.literal('Sum'), electric: power, magnetic: power }),
]);
export type Limit = z.infer<typeof limitSchema>;

const bilingual = z.object({ ru: z.string(), en: z.string() });

/** Each band covers fromMHz < f <= toMHz; the first band also includes its lower edge. */
export const normProfileSchema = z.object({
  id: z.string(),
  version: z.string(),
  order: z.number(),
  name: bilingual,
  validUntil: z.string().nullable(),
  /** Factor for reflections, applied to the field. The first one is the default. */
  fieldFactors: z.array(z.number().positive()).min(1),
  groundLevelHeightM: z.number().positive(),
  /** Frequencies for which the calculation method was written. */
  methodRangeMHz: z.tuple([z.number(), z.number()]).nullable(),
  /** Raises the field near long antennas, as the Russian guideline demands. */
  nearZoneCorrection: z.boolean(),
  /** Which reductions of the power the rules allow: none, the duty cycle, or also the statistical factor. */
  averaging: z.enum(['none', 'duty', 'full']),
  /** The US report is written in English only. */
  report: z.enum(['passport', 'us']),
  bands: z
    .array(
      z.object({
        id: z.string(),
        fromMHz: z.number().positive(),
        toMHz: z.number().positive(),
        limit: limitSchema,
        /** How the limit is printed, when it is a formula. */
        label: bilingual.optional(),
        special: z.array(z.object({ signalTypes: z.array(signalTypeSchema), limit: limitSchema })),
      }),
    )
    .min(1),
  citations: z.object({ ru: z.array(z.string()), en: z.array(z.string()) }),
});
/** `fieldFactorK` is the factor chosen for the project. */
export type NormProfile = z.infer<typeof normProfileSchema> & { fieldFactorK: number };
export type NormBand = NormProfile['bands'][number];

/** A new profile is a new file in this folder. Nothing else has to change. */
const files = import.meta.glob<unknown>('./profiles/*.json', { eager: true, import: 'default' });
export const PROFILES: NormProfile[] = Object.values(files)
  .map((f) => {
    const p = normProfileSchema.parse(f);
    return { ...p, fieldFactorK: p.fieldFactors[0]! };
  })
  .sort((a, b) => a.order - b.order);
const byId = new Map(PROFILES.map((p) => [p.id, p]));

export function getProfile(id: string, fieldFactorK: number | null = null): NormProfile {
  const p = byId.get(id);
  if (!p) throw new RangeError(`Unknown norm profile: ${id}`);
  return fieldFactorK !== null && p.fieldFactors.includes(fieldFactorK)
    ? { ...p, fieldFactorK }
    : p;
}
export const profileOf = (p: {
  calculation: { normProfileId: string; fieldFactorK: number | null };
}): NormProfile => getProfile(p.calculation.normProfileId, p.calculation.fieldFactorK);

export const DEFAULT_PROFILE = getProfile('ru-population');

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

export const isPowerDensity = (l: Limit) => l.quantity === 'S' || l.quantity === 'SPower';

export function isExpired(profile: NormProfile, isoDate: string): boolean {
  return profile.validUntil !== null && isoDate.slice(0, 10) >= profile.validUntil;
}
