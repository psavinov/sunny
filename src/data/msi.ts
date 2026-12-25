import { newId } from '../domain/factory';
import type { AntennaModel } from '../domain/schema';
import { ImportError, type ImportIssue } from './importTypes';
import { parseLegacyNumber } from './ini';

/** Width of the main lobe at half power, or null for an omnidirectional pattern. */
export function beamwidthDeg(pattern: readonly number[]): number | null {
  const max = Math.max(...pattern);
  const start = pattern.indexOf(max);
  const level = max * Math.SQRT1_2;
  const walk = (dir: 1 | -1): number | null => {
    for (let k = 1; k < 360; k++) {
      const v = pattern[(start + dir * k + 720) % 360]!;
      if (v < level) {
        const prev = pattern[(start + dir * (k - 1) + 720) % 360]!;
        return k - 1 + (prev - level) / (prev - v);
      }
    }
    return null;
  };
  const a = walk(1);
  const b = walk(-1);
  return a === null || b === null ? null : a + b;
}

function reducedLoss(rows: Map<number, number>): number[] {
  return Array.from({ length: 360 }, (_, i) => {
    const direct = rows.get(i);
    if (direct !== undefined) return direct;
    // Some files have a coarser step: interpolate between the neighbours.
    let lo = 1;
    let hi = 1;
    while (!rows.has((i - lo + 360) % 360)) lo++;
    while (!rows.has((i + hi) % 360)) hi++;
    const a = rows.get((i - lo + 360) % 360)!;
    return a + ((rows.get((i + hi) % 360)! - a) * lo) / (lo + hi);
  });
}

/** MSI/Planet: values are losses in dB; vertical 90 is down and 270 is up; gain is dBd by default. */
export function importMsi(text: string): {
  antenna: AntennaModel;
  frequencyMHz: number | null;
  issues: ImportIssue[];
} {
  const header = new Map<string, string>();
  const planes: Record<string, Map<number, number>> = {};
  let current: Map<number, number> | undefined;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const plane = /^(HORIZONTAL|VERTICAL)\b/i.exec(line);
    if (plane) {
      current = planes[plane[1]!.toUpperCase()] = new Map();
      continue;
    }
    const [first = '', second = ''] = line.split(/[\s;]+/);
    const angle = parseLegacyNumber(first);
    const loss = parseLegacyNumber(second);
    if (current && angle !== null && loss !== null) {
      current.set(((Math.round(angle) % 360) + 360) % 360, loss);
      continue;
    }
    const sp = line.search(/\s/);
    header.set(
      (sp < 0 ? line : line.slice(0, sp)).toUpperCase(),
      sp < 0 ? '' : line.slice(sp).trim(),
    );
  }
  const H = planes['HORIZONTAL'];
  const V = planes['VERTICAL'];
  if (!H?.size || !V?.size) throw new ImportError('notMsiFile');
  const issues: ImportIssue[] = [];
  const name = header.get('NAME') || 'Antenna';
  const gain = /^([+-]?[\d.,]+)\s*(dBd|dBi)?/i.exec(header.get('GAIN') ?? '');
  const unit = gain?.[2]?.toLowerCase();
  if (!unit) issues.push({ code: 'gainUnitAssumed', params: { antenna: name } });
  const value = parseLegacyNumber(gain?.[1]) ?? 0;
  const toField = (rows: Map<number, number>, plane: string) => {
    const loss = reducedLoss(rows);
    const min = Math.min(...loss);
    if (min > 0.5)
      issues.push({ code: 'patternOffset', params: { antenna: name, plane, value: min } });
    if (min < 0)
      issues.push({
        code: 'patternClamped',
        params: { antenna: name, plane, count: loss.filter((l) => l < 0).length },
      });
    return loss.map((l) => Math.min(1, 10 ** (-l / 20)));
  };
  const horizontalPattern = toField(H, 'H');
  const down = toField(V, 'V');
  const verticalPattern = down.map((_, i) => down[(360 - i) % 360]!);
  const freq = /([\d.,]+)\s*(GHz)?/i.exec(header.get('FREQUENCY') ?? '');
  const f = parseLegacyNumber(freq?.[1]);
  const hb = beamwidthDeg(horizontalPattern);
  return {
    antenna: {
      id: newId(),
      name,
      manufacturer: header.get('MAKE') ?? '',
      type: hb === null ? 'omni' : 'panel',
      gainDbi: unit === 'dbi' ? value : value + 2.15,
      horizontalBeamwidthDeg: hb,
      verticalBeamwidthDeg: beamwidthDeg(verticalPattern),
      largestDimensionM: null,
      vswr: 1,
      polarization: /horiz/i.test(header.get('POLARIZATION') ?? '')
        ? 'horizontal'
        : /45/.test(header.get('POLARIZATION') ?? '')
          ? 'linearPlus45'
          : 'vertical',
      horizontalPattern,
      verticalPattern,
      provenance: {
        status: 'userEntered',
        source: 'MSI',
        url: '',
        revision: header.get('DATE') ?? '',
        accessedOn: '',
      },
    },
    frequencyMHz: f === null ? null : freq?.[2] ? f * 1000 : f,
    issues,
  };
}
