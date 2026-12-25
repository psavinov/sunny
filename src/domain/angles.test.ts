import { describe, expect, it } from 'vitest';
import {
  DEG,
  legacyAzimuthToTrue,
  legacyElevationToTrue,
  polarToXY,
  type LegacyAngleConvention,
} from './angles';

const quarters = [0, 1, 2, 3] as const;
const base: LegacyAngleConvention = {
  azimuthZero: 0,
  azimuthDirection: 0,
  elevationZero: 0,
  elevationDirection: 0,
};

/** Delphi direction: (-1)^D * a + 90 * C, counter-clockwise from the first axis. */
describe('all 16 Delphi angle settings', () => {
  for (const zero of quarters)
    for (const direction of [0, 1] as const) {
      const maths = (a: number) => ((-1) ** direction * a + 90 * zero) * DEG;
      it(`azimuth CHU=${zero} DHA=${direction}`, () => {
        for (const a of [0, 35, 120, 270, 359]) {
          const p = polarToXY(
            1,
            legacyAzimuthToTrue(a, { ...base, azimuthZero: zero, azimuthDirection: direction }),
          );
          expect(p.x).toBeCloseTo(Math.cos(maths(a)), 12);
          expect(p.y).toBeCloseTo(Math.sin(maths(a)), 12);
        }
      });
      it(`elevation CVU=${zero} DVA=${direction}`, () => {
        for (const a of [0, 15, 90, 200]) {
          const e =
            legacyElevationToTrue(a, {
              ...base,
              elevationZero: zero,
              elevationDirection: direction,
            }) * DEG;
          expect(Math.cos(e)).toBeCloseTo(Math.cos(maths(a)), 12);
          expect(Math.sin(e)).toBeCloseTo(Math.sin(maths(a)), 12);
        }
      });
    }
});
