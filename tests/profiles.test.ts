import { describe, expect, it } from 'vitest';
import { sampleProject } from './fixtures';
import { averagingOf, collectWarnings, limitAsE2, runTask } from '../src/engine';
import { inputOf } from '../src/state/results';
import { buildReport } from '../src/report/model';
import {
  createAntenna,
  createChannel,
  createControlPoint,
  createInstallation,
  createProject,
} from '../src/domain/factory';
import { findBand, getProfile, PROFILES, profileOf } from '../src/domain/norms';
import type { Channel, Project } from '../src/domain/schema';

const limitS = (id: string, f: number) => {
  const p = getProfile(id);
  return limitAsE2(findBand(p, f)!.limit, f) / 3.77;
};
/** Antenna that radiates equally in all directions, 50 m high, seen from a point 52 m away. */
function tower(channels: Partial<Channel>[], field = 1): Project {
  const flat = Array.from({ length: 360 }, () => field);
  const p = createProject();
  p.installations = [
    createInstallation({
      heightM: 50,
      antenna: createAntenna({
        gainDbi: 10 * Math.log10(1.64),
        horizontalPattern: flat,
        verticalPattern: Array.from({ length: 360 }, () => 1),
      }),
      channels: channels.map((c) => createChannel(c)),
    }),
  ];
  p.controlPoints = [createControlPoint({ distanceM: 20, heightM: 2 })];
  p.calculation = { ...p.calculation, normProfileId: 'fcc-population' };
  return p;
}
const point = (p: Project) => runTask(inputOf(p), { kind: 'points' })[0]!;

describe('limits of 47 CFR 1.1310 and ICNIRP 2020', () => {
  it.each([
    ['fcc-population', 100, 200],
    ['fcc-population', 900, 600],
    ['fcc-population', 1500, 1000],
    ['fcc-population', 3500, 1000],
    ['fcc-occupational', 100, 1000],
    ['fcc-occupational', 900, 3000],
    ['fcc-occupational', 28000, 5000],
    ['icnirp-2020-public', 100, 200],
    ['icnirp-2020-public', 900, 450],
    ['icnirp-2020-public', 2000, 1000],
    ['icnirp-2020-occupational', 28000, 5000],
    ['ru-population', 900, 10],
  ])('%s at %d MHz is %d µW/cm²', (id, f, s) => expect(limitS(id, f)).toBeCloseTo(s, 6));
  it('formulas join where the bands meet', () => {
    for (const id of ['fcc-population', 'fcc-occupational', 'icnirp-2020-public'])
      for (const f of [300, 1500, 2000])
        expect(limitS(id, f + 0.001) / limitS(id, f)).toBeCloseTo(1, 2);
    expect(Math.sqrt(limitS('fcc-population', 13.56) * 3.77)).toBeCloseTo(824 / 13.56, 6);
  });
  it('ICNIRP adds the electric and the magnetic share up to 30 MHz', () => {
    const e2 = 100;
    const f = 13.56;
    const shares = e2 / (300 / f ** 0.7) ** 2 + e2 / 377 ** 2 / (2.2 / f) ** 2;
    expect(e2 / (limitS('icnirp-2020-public', f) * 3.77)).toBeCloseTo(shares, 9);
  });
  it('has bilingual names and at least two profiles, and picks an allowed reflection factor', () => {
    expect(PROFILES.length).toBeGreaterThanOrEqual(2);
    for (const p of PROFILES) expect([p.name.ru, p.name.en].every(Boolean)).toBe(true);
    expect(getProfile('fcc-population').fieldFactorK).toBe(1.6);
    expect(getProfile('fcc-population', 2).fieldFactorK).toBe(2);
    expect(getProfile('fcc-population', 1.3).fieldFactorK).toBe(1.6);
  });
});

describe('examples printed in FCC OET Bulletin 65', () => {
  const fm = { frequencyMHz: 100, powerW: 10000, signalType: 'fm' } as const;
  it('page 21: 10 kW ERP at 52 m gives about 124 µW/cm²', () => {
    const r = point(tower([fm]));
    expect(r.sUwPerCm2).toBeCloseTo(123.5, 0);
    expect(r.ratio).toBeCloseTo(0.618, 2);
  });
  it('page 23: half the field gives about 31 µW/cm²', () =>
    expect(point(tower([fm], 0.5)).sUwPerCm2).toBeCloseTo(30.9, 0));
  it('page 35: shares of 100, 50 and 200 µW/cm² add up to 125 %', () => {
    const watts = (s: number) => (10000 * s) / 123.55;
    const r = point(
      tower([
        { ...fm, powerW: watts(100) },
        { ...fm, powerW: watts(50) },
        { frequencyMHz: 599, powerW: watts(200), signalType: 'tvDigital' },
      ]),
    );
    expect(r.ratio).toBeCloseTo(1.25, 2);
  });
});

describe('power reductions', () => {
  const nr = {
    frequencyMHz: 3500,
    powerW: 200,
    signalType: 'nr',
    dutyCycle: 0.75,
    powerReduction: 0.32,
    averagingBasis: 'Operator statement 1',
  } as const;
  it('count only as far as the limits allow, and never without a basis', () => {
    const c = createChannel(nr);
    expect(averagingOf(c, getProfile('ru-population'))).toBe(1);
    expect(averagingOf(c, getProfile('fcc-population'))).toBe(0.75);
    expect(averagingOf(c, getProfile('icnirp-2020-public'))).toBeCloseTo(0.24);
    expect(averagingOf({ ...c, averagingBasis: ' ' }, getProfile('icnirp-2020-public'))).toBe(1);
  });
  it('are explained by warnings', () => {
    const codes = (id: string, patch = {}) =>
      collectWarnings(tower([{ ...nr, ...patch }]).installations, [], getProfile(id)).map(
        (w) => w.code,
      );
    expect(codes('ru-population')).toContain('averagingIgnored');
    expect(codes('fcc-population')).toEqual(['averagingIgnored']);
    expect(codes('icnirp-2020-public')).toEqual([]);
    expect(codes('icnirp-2020-public', { averagingBasis: '' })).toEqual(['averagingNoBasis']);
  });
  it('are listed in the document with the result at full power', () => {
    const p = tower([nr]);
    p.calculation = { ...p.calculation, normProfileId: 'icnirp-2020-public' };
    const analysis = runTask(inputOf(p), { kind: 'report' });
    expect(
      analysis.fullPower!.restrictionZone.maxDistanceM /
        analysis.zones.restrictionZone.maxDistanceM,
    ).toBeCloseTo(Math.sqrt(1 / 0.24), 0);
    const text = JSON.stringify(
      buildReport({
        project: p,
        analysis,
        profile: profileOf(p),
        language: 'en',
        year: 2026,
        map: null,
      }),
    );
    expect(text).toContain('Operator statement 1');
    expect(text).toContain('At full power');
    const full = tower([{ ...nr, averagingBasis: '' }]);
    expect(runTask(inputOf(full), { kind: 'report' }).fullPower).toBeNull();
  });
});

describe('report in the US order', () => {
  const report = (p: Project, language: 'ru' | 'en') => {
    const { blocks, title } = buildReport({
      project: p,
      analysis: runTask(inputOf(p), { kind: 'report' }),
      profile: profileOf(p),
      language,
      year: 2026,
      map: null,
    });
    return { title, blocks, text: JSON.stringify(blocks) };
  };
  const us = () => {
    const p = sampleProject();
    p.calculation = { ...p.calculation, normProfileId: 'fcc-population' };
    return p;
  };
  it('has its own sections and terms, and nothing of the passport', () => {
    const { text, blocks } = report(us(), 'en');
    expect(
      blocks.flatMap((b) => (b.t === 'heading' && /^\d\./.test(b.text) ? [b.text[0]] : [])),
    ).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(text).toContain('47 CFR 1.1310');
    expect(text).toContain('f/1500 mW/cm²');
    expect(text).toContain('2.56');
    expect(text).not.toMatch(/SPZ|RDZ|BHZ|sanitary|biologically|restricted development|[А-Яа-я]/i);
  });
  it('says when the ground level is above the limit', () => {
    const p = us();
    p.installations = p.installations.map((i) => ({
      ...i,
      heightM: 4,
      channels: i.channels.map((c) => ({ ...c, powerW: 5000 })),
    }));
    expect(report(p, 'en').text).toContain('Keep people out of the area above the limit');
  });
  it('is a passport in Russian and for other limits', () => {
    expect(report(us(), 'ru').text).toContain('США, FCC');
    expect(report(sampleProject(), 'en').text).toContain('SPZ');
  });
});
