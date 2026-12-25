import {
  legacyAzimuthToTrue,
  legacyElevationToTrue,
  type LegacyAngleConvention,
} from '../domain/angles';
import { createProject, newId } from '../domain/factory';
import {
  polarizations,
  type AntennaModel,
  type Installation,
  type Project,
  type SignalType,
} from '../domain/schema';
import { ImportError, type ImportIssue } from './importTypes';
import { parseIni, parseLegacyNumber } from './ini';

type Section = Map<string, string>;

const TYPE_WORDS: [RegExp, AntennaModel['type']][] = [
  [/рупорно-параболическая/i, 'hornParabolic'],
  [/рупорная/i, 'horn'],
  [/офсет/i, 'offsetReflector'],
  [/параболическая/i, 'parabolic'],
  [/перископическая/i, 'periscopic'],
  [/секторная|739 4/i, 'sector'],
  [/панельная/i, 'panel'],
  [/yagi|волновой канал/i, 'yagi'],
  [/коллинеарная/i, 'collinear'],
  [/биконическая/i, 'biconical'],
  [/вертикальная/i, 'omni'],
  [/вибраторная/i, 'dipole'],
];

class Reader {
  constructor(
    private s: Section,
    private where: string,
    private issues: ImportIssue[],
  ) {}
  text(key: string): string {
    return this.s.get(key.toLowerCase()) ?? '';
  }
  number(key: string, fallback: number, min = -Infinity): number {
    const raw = this.s.get(key.toLowerCase());
    if (raw === undefined || raw === '') return fallback;
    const v = parseLegacyNumber(raw);
    if (v === null || v < min) {
      this.issues.push({
        code: 'invalidNumber',
        params: { where: this.where, field: key, value: raw },
      });
      return fallback;
    }
    return v;
  }
}

function readPattern(
  get: (deg: number) => string | undefined,
  name: string,
  plane: string,
  issues: ImportIssue[],
): number[] {
  let missing = 0;
  let clamped = 0;
  const out = Array.from({ length: 360 }, (_, i) => {
    const v = parseLegacyNumber(get(i));
    if (v === null) missing++;
    else if (v < 0 || v > 1) clamped++;
    return Math.min(1, Math.max(0, v ?? 0));
  });
  if (missing > 0)
    issues.push({ code: 'missingAngles', params: { antenna: name, plane, count: missing } });
  if (clamped > 0)
    issues.push({ code: 'patternClamped', params: { antenna: name, plane, count: clamped } });
  return out;
}

function readAntenna(
  general: Section,
  h: (d: number) => string | undefined,
  v: (d: number) => string | undefined,
  issues: ImportIssue[],
): AntennaModel {
  const name = general.get('name') || 'Antenna';
  const r = new Reader(general, name, issues);
  const gainDbi = r.number('Gain', 0);
  const wh = r.number('WHDD', 0, 0);
  const wv = r.number('WVDD', 0, 0);
  let vswr = r.number('KSV', 1);
  if (vswr < 1) {
    issues.push({ code: 'vswrBelowOne', params: { antenna: name, value: vswr } });
    vswr = 1;
  }
  if (gainDbi === 47 && wh === 0 && wv === 0)
    issues.push({ code: 'placeholderGain', params: { antenna: name, value: gainDbi } });
  const typeText = r.text('Type');
  const type = TYPE_WORDS.find(([re]) => re.test(typeText))?.[1] ?? 'other';
  if (type === 'other')
    issues.push({ code: 'unknownAntennaType', params: { antenna: name, value: typeText } });
  let length: number | null = r.number('Length', 0, 0);
  if (length > 100) {
    issues.push({ code: 'implausibleLength', params: { antenna: name, value: length } });
    length = null;
  }
  // Delphi counts the horizontal angle counter-clockwise; the application counts it clockwise.
  const ccw = readPattern(h, name, 'H', issues);
  return {
    id: newId(),
    name,
    manufacturer: '',
    type,
    gainDbi,
    horizontalBeamwidthDeg: wh > 0 && wh <= 360 ? wh : null,
    verticalBeamwidthDeg: wv > 0 && wv <= 360 ? wv : null,
    largestDimensionM: length ? length : null,
    vswr,
    polarization: polarizations[r.number('Polarization', 0)] ?? 'vertical',
    horizontalPattern: ccw.map((_, i) => ccw[(360 - i) % 360]!),
    verticalPattern: readPattern(v, name, 'V', issues),
    provenance: {
      status: 'unconfirmed',
      source: 'Sunny (Delphi)',
      url: '',
      revision: '',
      accessedOn: '',
    },
  };
}

export function importAnt(text: string): { antenna: AntennaModel; issues: ImportIssue[] } {
  const ini = parseIni(text);
  const general = ini.get('general');
  const hdd = ini.get('hdd');
  const vdd = ini.get('vdd');
  if (!general || !hdd || !vdd) throw new ImportError('notAntennaFile');
  const issues: ImportIssue[] = [];
  const antenna = readAntenna(
    general,
    (d) => hdd.get(String(d)),
    (d) => vdd.get(String(d)),
    issues,
  );
  return { antenna, issues };
}

/** Delphi TColor is 0x00BBGGRR. */
export function legacyColor(value: number): string {
  const c = Number.isInteger(value) && value >= 0 && value <= 0xffffff ? value : 0;
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(c & 255)}${hex((c >> 8) & 255)}${hex((c >> 16) & 255)}`;
}

function signalTypeOf(modulation: string): SignalType {
  // The Delphi help says that "#" marks television or radio broadcasting. Radio has its own, stricter limit.
  if (/^#\s*(fm|чм|укв)/i.test(modulation)) return 'fm';
  if (modulation.startsWith('#')) return 'tvAnalog';
  if (/gmsk/i.test(modulation)) return 'gsm';
  return 'generic';
}

/**
 * The file does not say what its angles mean, so the caller must pass the convention.
 * `lookup` finds antennas that are not embedded in the file.
 */
export function importKmp(
  text: string,
  convention: LegacyAngleConvention,
  lookup: (name: string) => AntennaModel | undefined = () => undefined,
): { project: Project; issues: ImportIssue[] } {
  const ini = parseIni(text);
  const general = ini.get('general');
  if (!general || !general.has('antcount')) throw new ImportError('notProjectFile');
  const issues: ImportIssue[] = [];
  const g = new Reader(general, 'General', issues);
  const lines = (key: string) => g.text(key).replaceAll('<br>', '\n');
  const project = createProject(g.text('Name'));
  Object.assign(project.site, {
    owner: g.text('Owner'),
    ownership: g.text('Ownership'),
    location: lines('Location'),
    ownerAddress: lines('Adress'),
    commissioningYear: g.text('Year') === '0' ? '' : g.text('Year'),
    reconstruction: lines('Reconstruction'),
    operatingHours: g.text('WorkTime'),
  });
  issues.push({ code: 'positionNeeded', params: {} });
  if (ini.has('map')) issues.push({ code: 'planNotImported', params: {} });
  const count = g.number('AntCount', 0, 0);
  for (let i = 1; i <= count; i++) {
    const s = ini.get(`ant ${i}`);
    if (!s) continue;
    const r = new Reader(s, `Ant ${i}`, issues);
    const name = r.text('Name');
    const found = s.has('hdd_0')
      ? readAntenna(
          s,
          (d) => s.get(`hdd_${d}`),
          (d) => s.get(`vdd_${d}`),
          issues,
        )
      : lookup(name);
    if (!found) {
      issues.push({ code: 'antennaMissing', params: { antenna: name } });
      continue;
    }
    let tilt = legacyElevationToTrue(r.number('PlaceAngle', 0), convention);
    if (Math.abs(tilt) > 90) {
      issues.push({ code: 'tiltOutOfRange', params: { antenna: name, value: tilt } });
      tilt = 0;
    }
    const channels: Installation['channels'] = [];
    const n = r.number('ChannelsCount', 0, 0);
    for (let j = 1; j <= n; j++) {
      const cs = ini.get(`ant ${i} chan ${j}`);
      if (!cs) continue;
      const c = new Reader(cs, `Ant ${i} Chan ${j}`, issues);
      const frequencyMHz = c.number('Frequency', 0, 0);
      if (frequencyMHz === 0) {
        issues.push({
          code: 'invalidNumber',
          params: { where: `Ant ${i} Chan ${j}`, field: 'Frequency', value: '0' },
        });
        continue;
      }
      const modulation = c.text('Modulation');
      channels.push({
        id: newId(),
        enabled: c.text('State') === '1',
        frequencyMHz,
        powerW: c.number('Power', 0, 0),
        dutyCycle: 1,
        powerReduction: 1,
        averagingBasis: '',
        signalType: signalTypeOf(modulation),
        modulation: modulation.replace(/^#/, ''),
      });
    }
    project.installations.push({
      id: newId(),
      enabled: r.text('State') === '1',
      color: legacyColor(r.number('Color', 0)),
      antenna: found,
      distanceM: r.number('Distance', 0, 0),
      positionAzimuthDeg: legacyAzimuthToTrue(r.number('AntAngle', 0), convention),
      heightM: r.number('Height', 0, 0),
      radiationAzimuthDeg: legacyAzimuthToTrue(r.number('RadAngle', 0), convention),
      mechanicalTiltDeg: tilt,
      feederName: r.text('FiderName'),
      feederLossDbPerM: r.number('FiderLoss', 0, 0),
      feederLengthM: r.number('FiderLength', 0, 0),
      transmitterName: r.text('TransName'),
      combinerLossDb: r.number('CombinerLoss', 0, 0),
      jumperCount: Math.round(r.number('JumpersCount', 0, 0)),
      jumperLossDb: r.number('JumperLoss', 0, 0),
      additionalLossDb: r.number('MiscLoss', 0, 0),
      channels,
    });
  }
  return { project, issues };
}
