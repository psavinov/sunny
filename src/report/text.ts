import type { Language } from '../i18n/format';
import en from './text/en.json';
import ru from './text/ru.json';
import us from './text/us.json';

/** The US edition is English with other terms and another order of the report. */
export type Edition = Language | 'us';
export type TextKey = keyof typeof ru;
export type UsKey = keyof typeof us;
export const isUsKey = (key: string): key is UsKey => key in us;
const TEXT: Record<Edition, Record<string, string>> = { ru, en, us: { ...en, ...us } };

export function translate(
  edition: Edition,
  key: TextKey | UsKey,
  params: Record<string, string | number> = {},
): string {
  const text = TEXT[edition][key];
  if (text === undefined) throw new Error(`No text "${key}" in "${edition}"`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = params[name];
    if (v === undefined) throw new Error(`Missing value "${name}" for "${key}"`);
    return String(v);
  });
}
