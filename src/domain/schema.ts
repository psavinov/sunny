import { z } from 'zod';

export const PROJECT_SCHEMA_VERSION = 3;

const finite = z.number().finite();
const nonNegative = finite.min(0);
const positive = finite.positive();
/** Azimuth in degrees, clockwise from true north. */
const azimuthDeg = finite.min(0).lt(360);
const uniqueIds = (items: { id: string }[]) =>
  new Set(items.map((i) => i.id)).size === items.length;

export const signalTypes = [
  'generic',
  'gsm',
  'umts',
  'lte',
  'nr',
  'fm',
  'tvAnalog',
  'tvDigital',
] as const;
export const signalTypeSchema = z.enum(signalTypes);
export type SignalType = z.infer<typeof signalTypeSchema>;

export const polarizations = [
  'vertical',
  'horizontal',
  'elliptical',
  'linearPlus45',
  'linearMinus45',
] as const;
export const antennaTypes = [
  'panel',
  'sector',
  'omni',
  'yagi',
  'dipole',
  'collinear',
  'biconical',
  'parabolic',
  'offsetReflector',
  'horn',
  'hornParabolic',
  'periscopic',
  'other',
] as const;

export const provenanceSchema = z.object({
  status: z.enum(['confirmed', 'unconfirmed', 'userEntered']),
  source: z.string().default(''),
  url: z.string().default(''),
  revision: z.string().default(''),
  accessedOn: z.string().default(''),
});
export type Provenance = z.infer<typeof provenanceSchema>;

/** 360 field amplitudes (0..1), one per degree. */
export const patternSchema = z.array(finite.min(0).max(1)).length(360);

/**
 * Horizontal pattern: index = degrees clockwise from boresight, seen from above.
 * Vertical pattern: index = degrees of elevation above boresight (270 = straight down).
 */
export const antennaModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  manufacturer: z.string().default(''),
  type: z.enum(antennaTypes),
  gainDbi: finite.min(-30).max(80),
  horizontalBeamwidthDeg: nonNegative.max(360).nullable(),
  verticalBeamwidthDeg: nonNegative.max(360).nullable(),
  largestDimensionM: positive.nullable(),
  vswr: finite.min(1).max(100),
  polarization: z.enum(polarizations),
  horizontalPattern: patternSchema,
  verticalPattern: patternSchema,
  provenance: provenanceSchema,
});
export type AntennaModel = z.infer<typeof antennaModelSchema>;

export const channelSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
  frequencyMHz: positive,
  powerW: nonNegative,
  signalType: signalTypeSchema,
  modulation: z.string().default(''),
  /** Share of the time in which the transmitter works. 1 is all the time. */
  dutyCycle: positive.max(1),
  /** Statistical factor of antennas that steer their beam. 1 is full power. */
  powerReduction: positive.max(1),
  /** Document that allows the factors. Without it they are not applied. */
  averagingBasis: z.string(),
});
export type Channel = z.infer<typeof channelSchema>;

export const installationSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  antenna: antennaModelSchema,
  distanceM: nonNegative,
  positionAzimuthDeg: azimuthDeg,
  heightM: nonNegative,
  radiationAzimuthDeg: azimuthDeg,
  /** Mechanical tilt. Positive is up, negative is down. */
  mechanicalTiltDeg: finite.min(-90).max(90),
  feederName: z.string(),
  feederLossDbPerM: nonNegative,
  feederLengthM: nonNegative,
  transmitterName: z.string(),
  combinerLossDb: nonNegative,
  jumperCount: z.number().int().min(0),
  jumperLossDb: nonNegative,
  additionalLossDb: nonNegative,
  channels: z.array(channelSchema),
});
export type Installation = z.infer<typeof installationSchema>;

export const controlPointSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  distanceM: nonNegative,
  azimuthDeg,
  heightM: nonNegative,
  measuredUwPerCm2: nonNegative.nullable(),
  instrument: z.string(),
  /** ISO date or empty. */
  measuredOn: z.string(),
  uncertaintyPercent: nonNegative.nullable(),
});
export type ControlPoint = z.infer<typeof controlPointSchema>;

export const buildingSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  /** Outer outlines as [longitude, latitude], without the closing point. Courtyards are ignored. */
  outlines: z.array(z.array(z.tuple([finite, finite])).min(3)).min(1),
  heightM: positive.nullable(),
  /** From the map, estimated from the number of storeys, or entered by the user. */
  heightSource: z.enum(['osm', 'levels', 'user']),
});
export type Building = z.infer<typeof buildingSchema>;

/** Where buildings were looked for. */
export const buildingSearchSchema = z.object({
  latitude: finite.min(-85).max(85),
  longitude: finite.min(-180).max(180),
  radiusM: positive,
  loadedOn: z.string(),
});
export type BuildingSearch = z.infer<typeof buildingSearchSchema>;

export const siteSchema = z.object({
  name: z.string(),
  owner: z.string(),
  ownership: z.string(),
  ownerAddress: z.string(),
  location: z.string(),
  commissioningYear: z.string(),
  reconstruction: z.string(),
  operatingHours: z.string(),
  position: z
    .object({ latitude: finite.min(-85).max(85), longitude: finite.min(-180).max(180) })
    .nullable(),
});
export type Site = z.infer<typeof siteSchema>;

/** A remembered set of antennas, compared with the current one. */
export const baselineSchema = z.object({
  name: z.string(),
  installations: z.array(installationSchema).refine(uniqueIds, 'duplicate id'),
});
export type Baseline = z.infer<typeof baselineSchema>;

/** Ground heights on a square grid around the centre, rows from south to north, west to east. */
export const terrainSchema = z
  .object({
    latitude: finite.min(-85).max(85),
    longitude: finite.min(-180).max(180),
    spacingM: positive,
    /** Points along one side, odd, so that the centre is a point of the grid. */
    size: z.number().int().min(3).max(401),
    /** Metres above sea level. */
    heightsM: z.array(finite),
    /** Ground level at the centre, from which antenna heights are measured. */
    baseM: finite,
    source: z.string(),
    loadedOn: z.string(),
  })
  .refine((g) => g.heightsM.length === g.size ** 2 && g.size % 2 === 1, 'wrong grid size');
export type Terrain = z.infer<typeof terrainSchema>;

export const calculationSettingsSchema = z.object({
  normProfileId: z.string().min(1),
  /** Reflection factor, null for the default of the profile. */
  fieldFactorK: positive.nullable(),
  accuracyM: finite.min(0.1).max(50),
});

export const reportSettingsSchema = z.object({
  company: z.string(),
  city: z.string(),
  registration: z.string(),
  projectManager: z.string(),
  leadEngineer: z.string(),
  director: z.string(),
  sections: z.object({
    patterns: z.boolean(),
    sourceData: z.boolean(),
    horizontalSections: z.boolean(),
    verticalSections: z.boolean(),
    charts: z.boolean(),
    tables: z.boolean(),
    controlPoints: z.boolean(),
    buildings: z.boolean(),
    comparison: z.boolean(),
    sitePlan: z.boolean(),
  }),
});
export type ReportSettings = z.infer<typeof reportSettingsSchema>;

export const projectSchema = z.object({
  schemaVersion: z.literal(PROJECT_SCHEMA_VERSION),
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  site: siteSchema,
  installations: z.array(installationSchema).refine(uniqueIds, 'duplicate id'),
  controlPoints: z.array(controlPointSchema).refine(uniqueIds, 'duplicate id'),
  buildings: z.array(buildingSchema).refine(uniqueIds, 'duplicate id'),
  buildingSearch: buildingSearchSchema.nullable(),
  baseline: baselineSchema.nullable(),
  terrain: terrainSchema.nullable(),
  calculation: calculationSettingsSchema,
  report: reportSettingsSchema,
});
export type Project = z.infer<typeof projectSchema>;

export interface FieldIssue {
  path: string;
  message: string;
}

export function parseProject(
  data: unknown,
): { ok: true; project: Project } | { ok: false; issues: FieldIssue[] } {
  const result = projectSchema.safeParse(data);
  if (result.success) return { ok: true, project: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  };
}
