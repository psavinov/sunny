import { DEG } from '../domain/angles';
import { APERTURE, MIN_ALPHA, nearZoneBoundaryM } from './nearZone';
import type { NormProfile } from '../domain/norms';
import type { AntennaModel, ControlPoint, Installation } from '../domain/schema';
import { polarToXY } from '../domain/angles';

export type WarningCode =
  | 'gainMismatch'
  | 'patternCollapsed'
  | 'unconfirmedAntenna'
  | 'nearZonePoint'
  | 'frequencyOutsideMethod'
  | 'apertureAntenna'
  | 'averagingIgnored'
  | 'averagingNoBasis';

export interface EngineWarning {
  code: WarningCode;
  installationId: string;
  params: Record<string, string | number>;
}

/** Directivity from the product of the two pattern planes, front and back hemisphere. */
export function estimateDirectivityDbi(
  a: Pick<AntennaModel, 'horizontalPattern' | 'verticalPattern'>,
): number {
  let sum = 0;
  for (let el = -90; el <= 90; el++) {
    const v = a.verticalPattern[(el + 360) % 360]!;
    const w = v * v * Math.cos(el * DEG);
    for (let az = 0; az < 360; az++) sum += w * a.horizontalPattern[az]! ** 2;
  }
  const maxH = Math.max(...a.horizontalPattern);
  const maxV = Math.max(...a.verticalPattern);
  return 10 * Math.log10((4 * Math.PI * (maxH * maxV) ** 2) / (sum * DEG * DEG));
}

/** One value per degree is too coarse for the main lobe of a large dish, and the estimate is then too low. */
export const canEstimateGain = (a: AntennaModel): boolean =>
  !APERTURE.has(a.type) || Math.max(a.horizontalPattern[3]!, a.verticalPattern[3]!) > 0.7;

export function collectWarnings(
  installations: readonly Installation[],
  controlPoints: readonly ControlPoint[],
  profile: NormProfile,
): EngineWarning[] {
  const out: EngineWarning[] = [];
  for (const inst of installations.filter((i) => i.enabled)) {
    const add = (code: WarningCode, params: Record<string, string | number> = {}) =>
      out.push({
        code,
        installationId: inst.id,
        params: { antenna: inst.antenna.name, ...params },
      });
    const a = inst.antenna;
    const estimate = estimateDirectivityDbi(a);
    if (canEstimateGain(a) && Number.isFinite(estimate) && a.gainDbi - estimate > 4)
      add('gainMismatch', { gainDbi: a.gainDbi, estimateDbi: Math.round(estimate * 10) / 10 });
    // Some Delphi files have 0.001 everywhere but in the main direction. Levels beside the beam are then far too low.
    if (a.verticalPattern.filter((v) => v > 0.002).length <= 5) add('patternCollapsed');
    if (a.provenance.status === 'unconfirmed') add('unconfirmedAntenna');
    if (APERTURE.has(a.type)) add('apertureAntenna');
    const freqs = inst.channels.filter((c) => c.enabled).map((c) => c.frequencyMHz);
    const range = profile.methodRangeMHz;
    const outside = range ? freqs.find((f) => f < range[0] || f > range[1]) : undefined;
    if (outside !== undefined)
      add('frequencyOutsideMethod', {
        frequencyMHz: outside,
        from: range![0],
        to: range![1],
      });
    const reduced = inst.channels.filter(
      (c) => c.enabled && (c.dutyCycle < 1 || c.powerReduction < 1),
    );
    if (
      reduced.some(
        (c) =>
          (c.dutyCycle < 1 && profile.averaging === 'none') ||
          (c.powerReduction < 1 && profile.averaging !== 'full'),
      )
    )
      add('averagingIgnored');
    else if (reduced.some((c) => !c.averagingBasis.trim())) add('averagingNoBasis');
    if (a.largestDimensionM !== null && freqs.length > 0) {
      const border = nearZoneBoundaryM(a.largestDimensionM, Math.max(...freqs));
      // With the correction, only the nearest part of the zone has no data (R = α²D² / 2λ).
      const corrected = profile.nearZoneCorrection && !APERTURE.has(a.type);
      const boundary = corrected ? border * 0.32 * (MIN_ALPHA ** 2 / 2) : border;
      const pos = polarToXY(inst.distanceM, inst.positionAzimuthDeg);
      controlPoints.forEach((cp, i) => {
        const c = polarToXY(cp.distanceM, cp.azimuthDeg);
        if (Math.hypot(c.x - pos.x, c.y - pos.y, cp.heightM - inst.heightM) < boundary)
          add('nearZonePoint', { point: i + 1, boundaryM: Math.round(boundary * 10) / 10 });
      });
    }
  }
  return out;
}
