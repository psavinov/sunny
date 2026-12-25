/**
 * The one convention used by the application:
 * azimuth is clockwise from true north, elevation is positive up,
 * x = east, y = north, z = up from ground level, all in metres.
 */
export const DEG = Math.PI / 180;

export function normalizeDeg(deg: number): number {
  const r = ((deg % 360) + 360) % 360;
  return r === 360 || r === 0 ? 0 : r;
}

export function polarToXY(distanceM: number, azimuthDeg: number): { x: number; y: number } {
  const a = azimuthDeg * DEG;
  return { x: distanceM * Math.sin(a), y: distanceM * Math.cos(a) };
}

export function xyToPolar(x: number, y: number): { distanceM: number; azimuthDeg: number } {
  return { distanceM: Math.hypot(x, y), azimuthDeg: normalizeDeg(Math.atan2(x, y) / DEG) };
}

/** Meaning of angles in a Delphi installation (Sunny.ini). It is not stored in .kmp files. */
export interface LegacyAngleConvention {
  /** CHU: where azimuth 0 points. 0 east, 1 north, 2 west, 3 south. */
  azimuthZero: 0 | 1 | 2 | 3;
  /** DHA: 0 counter-clockwise, 1 clockwise. */
  azimuthDirection: 0 | 1;
  /** CVU: zero of the vertical angle. 0 horizon ahead, 1 up, 2 horizon behind, 3 down. */
  elevationZero: 0 | 1 | 2 | 3;
  /** DVA: 0 positive is up, 1 positive is down. */
  elevationDirection: 0 | 1;
}

export const SHIPPED_LEGACY_CONVENTION: LegacyAngleConvention = {
  azimuthZero: 0,
  azimuthDirection: 1,
  elevationZero: 0,
  elevationDirection: 0,
};

/** Delphi maths angle: (-1)^DHA * a + 90 * CHU, counter-clockwise from east. */
export function legacyAzimuthToTrue(deg: number, c: LegacyAngleConvention): number {
  const math = (c.azimuthDirection === 1 ? -deg : deg) + 90 * c.azimuthZero;
  return normalizeDeg(90 - math);
}

/** Result is in the range (-180, 180]; positive is up. */
export function legacyElevationToTrue(deg: number, c: LegacyAngleConvention): number {
  const e = normalizeDeg((c.elevationDirection === 1 ? -deg : deg) + 90 * c.elevationZero);
  return e > 180 ? e - 360 : e;
}
