import i18next from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { formatAzimuth, formatNumber, formatSignificant, type Language } from './format';
import en from './ui/en.json';
import ru from './ui/ru.json';

export type UiKey = keyof typeof ru;
export type Params = Record<string, string | number>;

void i18next.use(initReactI18next).init({
  resources: { ru: { translation: ru }, en: { translation: en } },
  lng: 'en',
  fallbackLng: false,
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  initAsync: false,
});

export async function setLanguage(language: Language): Promise<void> {
  document.documentElement.lang = language;
  await i18next.changeLanguage(language);
  document.title = i18next.t('app.name');
}

export function useT() {
  const { t, i18n } = useTranslation();
  const language = (i18n.language === 'ru' ? 'ru' : 'en') as Language;
  /** Numbers in the parameters are written in the format of the current language. */
  const translate = (key: UiKey, params: Params = {}): string =>
    t(
      key,
      Object.fromEntries(
        Object.entries(params).map(([k, v]) => [
          k,
          typeof v === 'number' ? formatNumber(v, language, 4) : v,
        ]),
      ),
    );
  return {
    t: translate,
    language,
    num: (v: number, digits = 2) => formatNumber(v, language, digits),
    az: (v: number) => formatAzimuth(v, language),
    sig: (v: number) => formatSignificant(v, language),
  };
}

/** Key for a code that comes from the engine or an importer. */
export function codeKey(prefix: 'err' | 'warn' | 'imp', code: string): UiKey {
  const key = `${prefix}.${code}`;
  return key in ru ? (key as UiKey) : 'err.unexpected';
}
