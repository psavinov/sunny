export type Language = 'ru' | 'en';
const LOCALE: Record<Language, string> = { ru: 'ru-RU', en: 'en-US' };

export function formatNumber(
  value: number,
  language: Language,
  maxDigits = 2,
  minDigits = 0,
): string {
  return new Intl.NumberFormat(LOCALE[language], {
    maximumFractionDigits: maxDigits,
    minimumFractionDigits: Math.min(minDigits, maxDigits),
    useGrouping: false,
  }).format(Object.is(value, -0) ? 0 : value);
}

/** Rounds first, so that 359.99 becomes 0 and not 360. */
export const formatAzimuth = (deg: number, language: Language): string =>
  formatNumber(Math.round(deg) % 360, language, 0);

/** Three significant digits, for values that span many orders of magnitude. */
export function formatSignificant(value: number, language: Language, digits = 3): string {
  if (value !== 0 && Math.abs(value) < 0.001) return `< ${formatNumber(0.001, language, 3)}`;
  return new Intl.NumberFormat(LOCALE[language], {
    maximumSignificantDigits: Math.max(digits, Math.ceil(Math.log10(Math.abs(value) + 1))),
    useGrouping: false,
  }).format(value);
}

/** Date without time; it has no time zone. */
export const formatDate = (iso: string, language: Language): string =>
  new Intl.DateTimeFormat(LOCALE[language], { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(iso),
  );

export const formatDateTime = (iso: string, language: Language): string =>
  new Intl.DateTimeFormat(LOCALE[language], { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );

/** Accepts "," and "." in both languages. Returns null for anything that is not a number. */
export function parseNumber(text: string): number | null {
  const t = text
    .trim()
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(',', '.');
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

export function formatFrequencyRange(fromMHz: number, toMHz: number, language: Language): string {
  const units = language === 'ru' ? ['кГц', 'МГц', 'ГГц'] : ['kHz', 'MHz', 'GHz'];
  const one = (f: number) =>
    f < 1
      ? `${formatNumber(f * 1000, language)} ${units[0]}`
      : f < 1000
        ? `${formatNumber(f, language)} ${units[1]}`
        : `${formatNumber(f / 1000, language)} ${units[2]}`;
  return `${one(fromMHz)} - ${one(toMHz)}`;
}
