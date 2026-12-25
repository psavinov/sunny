import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHANGES, HELP } from '../src/features/help/content';
import en from '../src/i18n/ui/en.json';
import ru from '../src/i18n/ui/ru.json';

const sources = globSync('src/**/*.{ts,tsx}').filter((f) => !f.includes('.test.'));
const code = sources.map((f) => readFileSync(f, 'utf8')).join('\n');

describe('translations', () => {
  const holes = (s: string) => [...s.matchAll(/\{\{\w+\}\}/g)].map((m) => m[0]).sort();
  it('both languages have the same keys and parameters', () => {
    expect(Object.keys(en)).toEqual(Object.keys(ru));
    for (const k of Object.keys(ru) as (keyof typeof ru)[]) {
      expect(en[k].trim(), k).not.toBe('');
      expect(holes(en[k]), k).toEqual(holes(ru[k]));
      expect(en[k], k).not.toMatch(/\p{Script=Cyrillic}/u);
    }
    expect(HELP.en.map((s) => [s.id, s.text.length])).toEqual(
      HELP.ru.map((s) => [s.id, s.text.length]),
    );
  });
  it('the newest change is the released version', () => {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    for (const list of Object.values(CHANGES)) expect(list[0]!.version).toBe(version);
  });
  it('every key is used', () => {
    const dynamic =
      /^(err|warn|imp|save|tab|calc|bld|cmp|terrain|bundle|type|pol|prov|signal|map|sec|ref)\./;
    expect(Object.keys(ru).filter((k) => !dynamic.test(k) && !code.includes(`'${k}'`))).toEqual([]);
  });
  it('components contain no Russian text of their own', () => {
    const found = sources
      .filter((f) => f.endsWith('.tsx'))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .filter((l) =>
            /\p{Script=Cyrillic}/u.test(
              l.replace("'Русский'", '').replaceAll(/'(ЗОЗ|СЗЗ|м)'/g, ''),
            ),
          )
          .map((l) => `${f}: ${l.trim()}`),
      );
    expect(found).toEqual([]);
  });
});

it('the engine and the domain import nothing from the interface', () => {
  for (const f of sources.filter((s) => /src[\\/](engine|domain)[\\/]/.test(s)))
    expect(readFileSync(f, 'utf8'), f).not.toMatch(
      /from '(react|zustand|dexie|\.\.\/(app|ui|i18n|features|map|report|state|data))/,
    );
});
