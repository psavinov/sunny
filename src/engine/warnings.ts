import { DEG } from '../domain/angles';
import type { NormProfile } from '../domain/norms';
import type { AntennaModel, ControlPoint, Installation } from '../domain/schema';
import { polarToXY } from '../domain/angles';

export type WarningCode =
  | 'gainMismatch'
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

const APERTURE = new Set(['parabolic', 'offsetReflector', 'horn', 'hornParabolic', 'periscopic']);

/** Directivity from the product of the two pattern planes, front and back hemisphere. */
export function estimateDirectivityDbi(a: AntennaModel): number {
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

export function nearZoneBoundaryM(largestDimensionM: number, frequencyMHz: number): number {
  return (2 * largestDimensionM ** 2 * frequencyMHz) / 299.792458;
}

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
    if (Number.isFinite(estimate) && a.gainDbi - estimate > 4)
      add('gainMismatch', { gainDbi: a.gainDbi, estimateDbi: Math.round(estimate * 10) / 10 });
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
      const boundary = nearZoneBoundaryM(a.largestDimensionM, Math.max(...freqs));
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
