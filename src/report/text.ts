import type { Language } from '../i18n/format';
import en from './text/en.json';
import ru from './text/ru.json';

export type TextKey = keyof typeof ru;
const TEXT: Record<Language, Record<TextKey, string>> = { ru, en };

export function translate(
  language: Language,
  key: TextKey,
  params: Record<string, string | number> = {},
): string {
  return TEXT[language][key].replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = params[name];
    if (v === undefined) throw new Error(`Missing value "${name}" for "${key}"`);
    return String(v);
  });
}
