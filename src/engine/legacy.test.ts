import { describe, expect, it } from 'vitest';
import results from '../../tests/fixtures/legacy-results.json';
import { legacyCalculation, type LegacySets } from '../../tests/legacyOracle';
import {
  legacyAzimuthToTrue,
  legacyElevationToTrue,
  type LegacyAngleConvention,
} from '../domain/angles';
import { createAntenna, createChannel, createInstallation } from '../domain/factory';
import { DEFAULT_PROFILE } from '../domain/norms';
import { evaluatePoint, mismatchEfficiency, prepare } from './index';

/**
 * Results of the original Delphi routines LoadAntData and Calculation, compiled unchanged with Free Pascal.
 * To make them again: npm run oracle -- <folder with the Delphi sources>
 */
type Case = (typeof results)[number];
type Antenna = Case['antennas'][number];

const beam = ([width, skew]: number[]) =>
  Array.from({ length: 360 }, (_, i) => {
    const d = i > 180 ? i - 360 : i;
    const v = Math.min(1, Math.max(0.01, Math.exp(-((d / width!) ** 2)) * (1 - (skew! * d) / 360)));
    return Math.round(v * 1e4) / 1e4;
  });
const lossDb = (a: Antenna) =>
  a.feederLoss * a.feederLength + a.combinerLoss + a.jumperLoss * a.jumperCount + a.additionalLoss;
const byName = (name: string) => results.find((c) => c.name === name)!;
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
/** Fifteen digits are stored; a quiet point is compared absolutely. */
const close = (a: number, b: number, digits: number) =>
  expect(Math.abs(a - b) / Math.max(Math.abs(b), 1e-30)).toBeLessThan(10 ** -digits);

function modern({ sets, antennas }: Case) {
  const c = {
    azimuthZero: sets.CHU,
    azimuthDirection: sets.DHA,
    elevationZero: sets.CVU,
    elevationDirection: sets.DVA,
  } as LegacyAngleConvention;
  const mirror = (t: number[]) => t.map((_, i) => t[(360 - i) % 360]!);
  return prepare(
    antennas.map((a) =>
      createInstallation({
        antenna: createAntenna({
          gainDbi: a.gainDbi,
          vswr: a.vswr,
          horizontalPattern: mirror(beam(a.horizontal)),
          verticalPattern: beam(a.vertical),
        }),
        distanceM: a.distance,
        heightM: a.height,
        positionAzimuthDeg: legacyAzimuthToTrue(a.antAngle, c),
        radiationAzimuthDeg: legacyAzimuthToTrue(a.radAngle, c),
        mechanicalTiltDeg: legacyElevationToTrue(a.placeAngle, c),
        feederLossDbPerM: a.feederLoss,
        feederLengthM: a.feederLength,
        combinerLossDb: a.combinerLoss,
        jumperCount: a.jumperCount,
        jumperLossDb: a.jumperLoss,
        additionalLossDb: a.additionalLoss,
        channels: a.channels.map((ch) =>
          createChannel({
            enabled: ch.state,
            frequencyMHz: ch.frequency,
            powerW: ch.power,
            signalType: ch.modulation.startsWith('#') ? 'tvAnalog' : 'generic',
          }),
        ),
      }),
    ),
    DEFAULT_PROFILE,
  );
}

describe('the original Delphi code', () => {
  it.each(results.filter((c) => c.name !== 'second channel off'))(
    'agrees with its TypeScript port: $name',
    (c) => {
      const port = c.antennas.map((a) => ({
        ...a,
        ampDb: 10 ** (a.gainDbi / 10),
        kpd: 10 ** (-lossDb(a) / 10) * mismatchEfficiency(a.vswr),
        Q: beam(a.horizontal),
        G: beam(a.vertical),
      }));
      c.points.forEach(([x, y, z], i) => {
        const r = legacyCalculation(port, c.sets as LegacySets, x!, y!, z!);
        r.epo.forEach((v, k) => close(v, c.results[i]!.epo[k]!, 9));
        r.epp.forEach((v, k) => close(v, c.results[i]!.epp[k]!, 9));
      });
    },
  );
  it.each(results.filter((c) => c.name.startsWith('level')))(
    'agrees with the new engine without tilt: $name',
    (c) => {
      const p = modern(c);
      c.points.forEach(([x, y, z], i) => {
        const r = evaluatePoint(p, x!, y!, z!);
        r.bands.forEach((b, k) => {
          close(b.ratio, c.results[i]!.epo[k]!, 6);
          close(b.eVPerM ** 2, c.results[i]!.epp[k]!, 6);
        });
      });
    },
  );
  it('differs with tilt, because the original does not rotate the antenna (H04, H05)', () => {
    for (const name of ['tilt 0', 'tilt 1', 'tilt clockwise']) {
      const c = byName(name);
      const p = modern(c);
      const change = c.points.map(
        ([x, y, z], i) => evaluatePoint(p, x!, y!, z!).ratio / sum(c.results[i]!.epo) - 1,
      );
      expect(Math.max(...change.map(Math.abs)), name).toBeGreaterThan(0.01);
    }
  });
  it('is 912 times too lenient for analogue TV at 100 MHz (H43), and its limit was abolished later', () => {
    const old = (21 * 100 ** -0.37) ** 2;
    const c = byName('tv');
    const p = modern(c);
    c.points.forEach(([x, y, z], i) =>
      expect(evaluatePoint(p, x!, y!, z!).ratio / c.results[i]!.epo[3]!).toBeCloseTo(
        (912 * old) / 3 ** 2,
        -1,
      ),
    );
  });
  it('switches off channel 1 instead of channel 2, which stays on (H01)', () => {
    const c = byName('second channel off');
    const p = modern(c);
    // Channel 1 has 40 W and must be the only one; the original keeps the 20 W of channel 2.
    c.points.forEach(([x, y, z], i) =>
      expect(evaluatePoint(p, x!, y!, z!).ratio / c.results[i]!.epo[4]!).toBeCloseTo(2, 6),
    );
  });
});
