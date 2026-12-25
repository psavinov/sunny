import { createInstallation } from '../domain/factory';
import { collectWarnings } from '../engine';
import { BUILT_IN_ANTENNAS } from './catalogue';
import { describe, expect, it } from 'vitest';
import { antFile, kmpFile, sampleProject } from '../../tests/fixtures';
import { SHIPPED_LEGACY_CONVENTION } from '../domain/angles';
import { createAntenna, createProject } from '../domain/factory';
import { DEFAULT_PROFILE, getProfile, isExpired, normProfileSchema } from '../domain/norms';
import { antennaModelSchema, parseProject } from '../domain/schema';
import { checksum, loadProject, saveProject, StaleProjectError, SunnyDb } from './db';
import { feederLossDbPerM, fitAttenuation } from './feeders';
import { decodeCp1251, parseIni, parseLegacyNumber } from './ini';
import { importAnt, importKmp, legacyColor } from './legacyImport';
import { beamwidthDeg, importMsi } from './msi';
import {
  assertSize,
  deserializeProject,
  migrate,
  safeFileName,
  serializeProject,
} from './projectFile';
import antennas from './seed/antennas.json';
import feeders from './seed/feeders.json';

const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

describe('ini', () => {
  it('reads sections without regard to case and skips comments', () => {
    const ini = parseIni('junk=1\n[A]\r\n;c=1\nKey = v=1\n[a]\nz=2');
    expect(ini.get('a')!.get('key')).toBe('v=1');
    expect(ini.get('a')!.size).toBe(2);
  });
  it('reads both decimal separators', () => {
    expect(['0,5', '1.5', '-2', '1e-3', '', 'x', undefined].map(parseLegacyNumber)).toEqual([
      0.5,
      1.5,
      -2,
      0.001,
      null,
      null,
      null,
    ]);
  });
  it('decodes windows-1251', () => expect(decodeCp1251(new Uint8Array([0xc0, 0xe1]))).toBe('Аб'));
});

describe('Delphi antenna', () => {
  it('reverses the horizontal pattern only', () => {
    const { antenna, issues } = importAnt(antFile());
    expect(issues).toEqual([]);
    expect(antenna).toMatchObject({
      name: 'Тест',
      type: 'panel',
      gainDbi: 17.5,
      vswr: 1.4,
      polarization: 'linearPlus45',
      largestDimensionM: 2,
    });
    expect(antenna.horizontalPattern[330]).toBeCloseTo(0.85, 9);
    expect(antenna.horizontalPattern[30]).toBe(0.05);
    expect(antenna.verticalPattern[30]).toBeCloseTo(0.85, 9);
    expect(antennaModelSchema.safeParse(antenna).success).toBe(true);
  });
  it('reports every correction', () => {
    const r = importAnt(
      antFile('KSV=0,95\nGain=47\nWHDD=0\nWVDD=0\nLength=10000\nType=???\nPolarization=x')
        .replace('\r\n5=0,975', '\r\n5=1,2')
        .replace('\r\n6=0,97\r\n', '\r\n'),
    );
    expect(codes(r)).toEqual(
      [
        'vswrBelowOne',
        'placeholderGain',
        'unknownAntennaType',
        'implausibleLength',
        'patternClamped',
        'invalidNumber',
      ]
        .toSpliced(4, 0, 'missingAngles')
        .filter((c, i, a) => a.indexOf(c) === i)
        .toSorted((a, b) => codes(r).indexOf(a) - codes(r).indexOf(b)),
    );
    expect(r.antenna.vswr).toBe(1);
    expect(r.antenna.largestDimensionM).toBeNull();
  });
  it('rejects other files', () => expect(() => importAnt('hello')).toThrow('notAntennaFile'));
});

describe('Delphi project', () => {
  it('converts angles, colours, texts and channels', () => {
    const r = importKmp(kmpFile(), SHIPPED_LEGACY_CONVENTION);
    const [a] = r.project.installations;
    expect(r.project.installations).toHaveLength(1);
    expect(r.project.site).toMatchObject({
      name: 'Объект',
      location: 'a\nb',
      commissioningYear: '2006',
      position: null,
    });
    expect(a).toMatchObject({
      color: '#ff0000',
      positionAzimuthDeg: 210,
      radiationAzimuthDeg: 180,
      mechanicalTiltDeg: -5,
      feederLossDbPerM: 0.02,
    });
    expect(a!.channels.map((c) => [c.enabled, c.signalType, c.modulation])).toEqual([
      [true, 'gsm', 'GMSK'],
      [false, 'tvAnalog', 'TV'],
    ]);
    expect(codes(r)).toEqual([
      'positionNeeded',
      'planNotImported',
      'vswrBelowOne',
      'antennaMissing',
    ]);
    expect(parseProject(r.project).ok).toBe(true);
  });
  it('takes missing antennas from the catalogue', () => {
    const r = importKmp(kmpFile(), SHIPPED_LEGACY_CONVENTION, (name) => createAntenna({ name }));
    expect(r.project.installations[1]!.antenna.name).toBe('Unknown');
  });
  it('keeps a wrong convention from producing an invalid tilt', () => {
    const r = importKmp(kmpFile(), { ...SHIPPED_LEGACY_CONVENTION, elevationZero: 2 });
    expect(codes(r)).toContain('tiltOutOfRange');
    expect(parseProject(r.project).ok).toBe(true);
  });
  it('knows radio broadcasting from television', () => {
    const type = (m: string) =>
      importKmp(kmpFile().replace('Modulation=#TV', `Modulation=${m}`), SHIPPED_LEGACY_CONVENTION)
        .project.installations[0]!.channels[1]!.signalType;
    expect(['#FM', '#ЧМ', '#TV', '#', 'GMSK'].map(type)).toEqual([
      'fm',
      'fm',
      'tvAnalog',
      'tvAnalog',
      'gsm',
    ]);
  });
  it('skips channels without a frequency', () =>
    expect(
      importKmp(kmpFile().replace('Frequency=800', 'Frequency=zz'), SHIPPED_LEGACY_CONVENTION)
        .project.installations[0]!.channels,
    ).toHaveLength(1));
  it('rejects other files', () =>
    expect(() => importKmp('[General]\nName=x', SHIPPED_LEGACY_CONVENTION)).toThrow(
      'notProjectFile',
    ));
  it('reads colours', () =>
    expect([legacyColor(255), legacyColor(8454016), legacyColor(-5)]).toEqual([
      '#ff0000',
      '#80ff80',
      '#000000',
    ]));
});

describe('MSI', () => {
  const rows = (f: (i: number) => number, step = 1) =>
    Array.from({ length: 360 / step }, (_, i) => `${i * step} ${f(i * step)}`).join('\n');
  const file = (gain: string, step = 1, offset = 0) =>
    `NAME X1\nMAKE Acme\nFREQUENCY 1.8 GHz\nGAIN ${gain}\nTILT ELECTRICAL\nPOLARIZATION +45\nHORIZONTAL 360\n${rows((i) => Math.min(i, 360 - i) / 10 + offset, step)}\nVERTICAL 360\n${rows((i) => (i === 90 ? 3 : 20) - (i === 0 ? 20 : 0), step)}`;
  it('converts losses, units and directions', () => {
    const { antenna, frequencyMHz, issues } = importMsi(file('15 dBd'));
    expect(antenna.gainDbi).toBeCloseTo(17.15, 9);
    expect(frequencyMHz).toBe(1800);
    expect(issues).toEqual([]);
    expect(antenna.horizontalPattern[60]).toBeCloseTo(10 ** -0.3, 9);
    expect(antenna.horizontalBeamwidthDeg).toBeCloseTo(60.2, 1);
    expect(antenna.verticalPattern[270]).toBeCloseTo(10 ** -0.15, 9);
    expect(antenna).toMatchObject({
      manufacturer: 'Acme',
      type: 'panel',
      polarization: 'linearPlus45',
    });
  });
  it('keeps dBi, notes an assumed unit and an offset, and fills a coarse step', () => {
    expect(importMsi(file('15 dBi')).antenna.gainDbi).toBe(15);
    expect(codes(importMsi(file('15', 1, 2)))).toEqual(['patternOffset', 'gainUnitAssumed']);
    expect(importMsi(file('15 dBi', 5)).antenna.horizontalPattern[62]).toBeCloseTo(10 ** -0.31, 9);
  });
  it.each([
    ['GAIN (dBi) 9', 9, []],
    ['GAIN\t9 dBd', 11.15, []],
    ['GAIN 9.5dBi', 9.5, []],
  ] as const)('understands %s', (line, gain, issues) => {
    const r = importMsi(file('1 dBi').replace(/GAIN.*/, line));
    expect(r.antenna.gainDbi).toBeCloseTo(gain, 9);
    expect(codes(r)).toEqual(issues);
  });
  it('accepts VER_LOBE as the vertical section', () => {
    const text = file('9 dBd');
    expect(text).toMatch(/^VERTICAL/m);
    expect(importMsi(text.replace(/^VERTICAL.*/m, 'VER_LOBE')).antenna.verticalPattern).toEqual(
      importMsi(text).antenna.verticalPattern,
    );
  });
  it('does not take a missing gain for zero', () => {
    for (const line of ['GAIN', 'GAIN (dBi) 0', 'COMMENT x']) {
      const r = importMsi(file('1 dBi').replace(/GAIN.*/, line));
      expect(codes(r)).toEqual(['gainMissing']);
      expect(r.antenna.gainDbi).toBeGreaterThan(5);
    }
  });
  it('takes the name from a first line without a keyword, and the start of a frequency range', () => {
    const text = file('9 dBi')
      .replace(/NAME (.*)/, 'DB809T6-Y_948')
      .replace(/FREQUENCY.*/, 'FREQUENCY 0.153-0.168 GHz');
    const r = importMsi(text);
    expect(r.antenna.name).toBe('DB809T6-Y_948');
    expect(r.frequencyMHz).toBeCloseTo(153, 9);
  });
  it('rejects other files', () => expect(() => importMsi('NAME x')).toThrow('notMsiFile'));
  it('has no beamwidth for an omnidirectional pattern', () =>
    expect(beamwidthDeg(new Array(360).fill(1))).toBeNull());
});

const sampleProjectLike = (
  id: string,
  installations: ReturnType<typeof sampleProject>['installations'],
) => ({ ...sampleProject(), id, installations });

describe('project file', () => {
  it('round-trips', () => {
    const p = sampleProject();
    expect(deserializeProject(serializeProject(p))).toEqual(p);
  });
  it.each([
    ['{', 'invalidJson'],
    ['{}', 'invalidProject'],
    ['[]', 'invalidProject'],
    [JSON.stringify({ format: 'sunny-project', project: { schemaVersion: 99 } }), 'newerVersion'],
    [JSON.stringify({ format: 'sunny-project', project: { schemaVersion: 1 } }), 'invalidProject'],
    [JSON.stringify({ format: 'sunny-project', project: 5 }), 'invalidProject'],
  ])('rejects %s', (text, code) => expect(() => deserializeProject(text)).toThrow(code));
  it('names the wrong field', () => {
    const p = sampleProject();
    p.installations[0]!.heightM = -1;
    try {
      deserializeProject(serializeProject(p));
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ params: { path: 'installations.0.heightM' } });
    }
  });
  it('opens a file of version 1, saved before buildings were added', () => {
    const { buildings: _b, buildingSearch: _s, ...old } = sampleProject();
    const { buildings: _c, ...sections } = old.report.sections;
    const project = { ...old, schemaVersion: 1, report: { ...old.report, sections } };
    expect(deserializeProject(JSON.stringify({ format: 'sunny-project', project }))).toEqual(
      sampleProjectLike(old.id, old.installations),
    );
  });
  it('migrates step by step', () => {
    expect(
      migrate(
        { schemaVersion: 1, a: 1 },
        { 1: (p) => ({ ...p, b: 2 }), 2: (p) => ({ ...p, c: 3 }) },
        3,
      ),
    ).toEqual({ schemaVersion: 3, a: 1, b: 2, c: 3 });
    expect(() => migrate({ schemaVersion: 1 }, {}, 2)).toThrow('invalidProject');
  });
  it('limits the size and cleans names', () => {
    expect(() => assertSize(1e9)).toThrow('fileTooLarge');
    expect(safeFileName('a/b:"c"\n. ', 'x')).toBe('a_b__c__');
    expect(safeFileName(' .', 'x')).toBe('x');
  });
});

describe('storage', () => {
  it('saves, loads and detects another tab', async () => {
    const db = new SunnyDb('t1');
    const p = createProject('A');
    const first = await saveProject(p, null, db);
    expect(await loadProject(p.id, db)).toEqual(first);
    const second = await saveProject(
      { ...first, site: { ...first.site, name: 'B' } },
      first.updatedAt,
      db,
    );
    expect(second.updatedAt > first.updatedAt).toBe(true);
    await expect(saveProject(first, first.updatedAt, db)).rejects.toBeInstanceOf(StaleProjectError);
    expect((await loadProject(p.id, db))!.site.name).toBe('B');
    expect(await loadProject('none', db)).toBeNull();
  });
  it('checksum ignores dates only', async () => {
    const p = sampleProject();
    expect(await checksum({ ...p, updatedAt: 'x' })).toBe(await checksum(p));
    expect(await checksum({ ...p, controlPoints: [] })).not.toBe(await checksum(p));
  });
});

describe('seed data', () => {
  it('has five valid, unconfirmed antennas', () => {
    expect(antennas).toHaveLength(5);
    for (const a of antennas) {
      expect(antennaModelSchema.safeParse(a).success).toBe(true);
      expect(a.provenance.status).toBe('unconfirmed');
    }
  });
  it('has gains and patterns that belong together, with nothing cut to zero beside the beam', () => {
    for (const a of BUILT_IN_ANTENNAS.filter((x) => x.type !== 'parabolic')) {
      const codesOf = collectWarnings(
        [createInstallation({ antenna: a })],
        [],
        DEFAULT_PROFILE,
      ).map((w) => w.code);
      expect(codesOf, a.name).toEqual(['unconfirmedAntenna']);
      expect(Math.min(...a.verticalPattern), a.name).toBeGreaterThan(0.1);
    }
    const damaged = {
      ...BUILT_IN_ANTENNAS[1]!,
      verticalPattern: [1, ...Array<number>(359).fill(0.001)],
    };
    expect(
      collectWarnings([createInstallation({ antenna: damaged })], [], DEFAULT_PROFILE).map(
        (w) => w.code,
      ),
    ).toContain('patternCollapsed');
  });
  it('fits published attenuation within 3 %', () => {
    for (const c of feeders.confirmed)
      for (const p of c.points.filter((q) => q.frequencyMHz >= 30))
        expect(
          Math.abs((feederLossDbPerM(c.points, p.frequencyMHz)! * 100) / p.dbPer100M - 1),
          `${c.name} ${p.frequencyMHz}`,
        ).toBeLessThan(0.03);
  });
  it('handles missing points', () => {
    expect(feederLossDbPerM([], 900)).toBeNull();
    expect(fitAttenuation([{ frequencyMHz: 100, dbPer100M: 2 }])).toEqual({ a: 0.2, b: 0 });
  });
  it('norm profile is valid and expires', () => {
    expect(normProfileSchema.safeParse(DEFAULT_PROFILE).success).toBe(true);
    expect(DEFAULT_PROFILE.citations.ru).toHaveLength(13);
    expect(isExpired(DEFAULT_PROFILE, '2027-02-28')).toBe(false);
    expect(isExpired(DEFAULT_PROFILE, '2027-03-01T00:00:00Z')).toBe(true);
    expect(() => getProfile('x')).toThrow(RangeError);
  });
});
