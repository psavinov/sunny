import { isPowerDensity, type Limit, type NormBand } from '../domain/norms';
import { formatNumber, type Language } from '../i18n/format';

const UNITS = {
  ru: { m: 'м', v: 'В/м', a: 'А/м', s: 'мкВт/кв.см' },
  en: { m: 'm', v: 'V/m', a: 'A/m', s: 'µW/cm²' },
};
export const unitsOf = (language: Language) => UNITS[language];

/** Limit as printed in the document. */
export function formatLimit(band: NormBand, language: Language): string {
  if (band.label) return band.label[language];
  const u = UNITS[language];
  const l = band.limit;
  const num = (v: number) => formatNumber(v, language, 3);
  switch (l.quantity) {
    case 'S':
      return `${num(l.limitUwPerCm2)} ${u.s}`;
    case 'E':
      return `${num(l.limitVPerM)} ${u.v}`;
    case 'H':
      return `${num(l.limitAPerM)} ${u.a}`;
    case 'Sum':
      return `${num(l.electric.a)}·f^(${num(l.electric.b)}) ${u.v}, ${num(l.magnetic.a)}·f^(${num(l.magnetic.b)}) ${u.a}`;
    default:
      return `${num(l.a)}·f^(${num(l.b)}) ${isPowerDensity(l) ? u.s : u.v}`;
  }
}

/** Level of the line in a chart. A limit that depends on frequency has none. */
export const chartLimit = (l: Limit): number | null =>
  l.quantity === 'S' ? l.limitUwPerCm2 : l.quantity === 'E' ? l.limitVPerM : null;
