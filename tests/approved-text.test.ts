import { expect, it } from 'vitest';
import text from '../src/report/text/ru.json';
import approved from './fixtures/approved-text.ru.json';

/** The owner accepted this wording of the sanitary passport. New texts can be added, these must not change. */
it('the Russian passport keeps the approved wording', () => {
  expect(text).toMatchObject(approved);
});
