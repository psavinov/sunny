import { inflateRawSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToBuffer } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import { projectWithBuildings } from '../../tests/buildings';
import { lobe, sampleProject } from '../../tests/fixtures';
import { DEFAULT_PROFILE } from '../domain/norms';
import type { Project } from '../domain/schema';
import { inputOf } from '../state/results';
import { runTask } from '../engine';
import {
  formatAzimuth,
  formatDateTime,
  formatFrequencyRange,
  formatNumber,
  formatSignificant,
  parseNumber,
  type Language,
} from '../i18n/format';
import {
  chartDrawing,
  escapeXml,
  niceStep,
  outlineDrawing,
  polarDrawing,
  ticks,
  toSvg,
} from './drawing';
import { splitTable, toDocx } from './docx';
import { buildReport, translate, type Block } from './model';
import { pagesOf, pdfDocument } from './pdf';
import en from './text/en.json';
import ru from './text/ru.json';

const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
);
const raster = async () => PNG;
const make = (project: Project, language: Language, map = false) =>
  buildReport({
    project,
    language,
    profile: DEFAULT_PROFILE,
    year: 2026,
    analysis: runTask(inputOf(project), { kind: 'report' }),
    map: map ? { png: PNG, widthMm: 160, heightMm: 120, scale: 1000, attribution: '© OSM' } : null,
  });
const textOf = (blocks: Block[]) =>
  blocks
    .map((b) =>
      b.t === 'table'
        ? [b.caption, ...b.head, ...b.rows.flat()].join('\n')
        : b.t === 'text'
          ? `${b.bold ?? ''} ${b.text}`
          : 'text' in b
            ? b.text
            : 'caption' in b
              ? b.caption
              : '',
    )
    .join('\n');

/** Minimal ZIP reader, enough for one file of a DOCX. */
function unzip(zip: Buffer, name: string): string {
  let at = zip.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  while (at >= 0 && zip.readUInt32LE(at) === 0x02014b50) {
    const [size, n, x, c, off] = [
      zip.readUInt32LE(at + 20),
      zip.readUInt16LE(at + 28),
      zip.readUInt16LE(at + 30),
      zip.readUInt16LE(at + 32),
      zip.readUInt32LE(at + 42),
    ];
    if (zip.toString('utf8', at + 46, at + 46 + n) === name) {
      const start = off + 30 + zip.readUInt16LE(off + 26) + zip.readUInt16LE(off + 28);
      const data = zip.subarray(start, start + size);
      return (zip.readUInt16LE(at + 10) === 0 ? data : inflateRawSync(data)).toString('utf8');
    }
    at += 46 + n + x + c;
  }
  throw new Error(`${name} not found`);
}

describe('numbers', () => {
  it('formats per language', () => {
    expect([
      formatNumber(1.255, 'ru'),
      formatNumber(1234.5, 'en'),
      formatNumber(-0, 'en'),
      formatNumber(2, 'en', 2, 2),
    ]).toEqual(['1,26', '1234.5', '0', '2.00']);
    expect([
      formatSignificant(0, 'en'),
      formatSignificant(0.0001, 'ru'),
      formatSignificant(0.012345, 'en'),
      formatSignificant(12345.6, 'en'),
    ]).toEqual(['0', '< 0,001', '0.0123', '12346']);
    expect(formatFrequencyRange(0.03, 300, 'ru')).toBe('30 кГц - 300 МГц');
    expect(formatFrequencyRange(300, 300000, 'en')).toBe('300 MHz - 300 GHz');
    expect([formatAzimuth(359.99, 'en'), formatAzimuth(12.4, 'ru')]).toEqual(['0', '12']);
    expect(formatDateTime('2026-01-02T03:04:05Z', 'en')).toContain('2026');
  });
  it('parses both separators and rejects the rest', () =>
    expect(
      ['1,5', '1.5', ' −3 ', '1 000', '', '1,2,3', 'abc', '-', '1e5'].map(parseNumber),
    ).toEqual([1.5, 1.5, -3, 1000, null, null, null, null, null]));
});

describe('texts', () => {
  const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  it('Russian and English have the same keys and values to fill', () => {
    expect(Object.keys(en)).toEqual(Object.keys(ru));
    for (const k of Object.keys(ru) as (keyof typeof ru)[]) {
      expect(en[k]).not.toBe('');
      expect(holes(en[k]), k).toEqual(holes(ru[k]));
    }
  });
  it('fails on a missing value', () =>
    expect(() => translate('en', 'item13.r1')).toThrow('maxAt2m'));
});

describe('document model', () => {
  it.each(['ru', 'en'] as const)(
    'fills every value and numbers figures and tables in order (%s)',
    (language) => {
      const { blocks } = make(sampleProject(), language);
      const text = textOf(blocks);
      expect(text).not.toMatch(/\{\w+\}|NaN|undefined|Infinity/);
      const figures = [
        ...text.matchAll(language === 'ru' ? /^Рис\. (\d+)\./gm : /^Fig\. (\d+)\./gm),
      ].map((m) => Number(m[1]));
      expect(figures.length).toBeGreaterThan(8);
      expect(figures).toEqual(figures.map((_, i) => i + 1));
      expect(text).toContain(language === 'ru' ? 'Таблица 4' : 'Table 4');
    },
  );
  it('English has no Cyrillic and no Russian norms', () => {
    const text = textOf(make(sampleProject(), 'en').blocks);
    expect(text).not.toMatch(/[А-Яа-яЁё]|SanPiN|GOST|MUK/i);
    expect(textOf(make(sampleProject(), 'ru').blocks)).toContain('МУК 4.3.1677-03');
  });
  it('agrees with the calculation', () => {
    const p = sampleProject();
    const z = runTask(
      { installations: p.installations, controlPoints: [], profile: DEFAULT_PROFILE, accuracyM: 1 },
      { kind: 'zones' },
    );
    const text = textOf(make(p, 'en').blocks);
    expect(text).toContain(`does not exceed ${formatSignificant(z.groundMax.sUwPerCm2, 'en')} µW`);
    expect(text).toContain(
      `${formatNumber(z.restrictionZone.maxDistanceM, 'en', 1)} m, in the direction`,
    );
  });
  it('works without antennas and without optional parts', () => {
    const p = sampleProject();
    p.installations = [];
    expect(textOf(make(p, 'ru').blocks)).toContain(ru['item11.none']);
    expect(textOf(make(p, 'ru').blocks)).toContain(ru['item13.r3no']);
    const q = sampleProject();
    for (const k of Object.keys(q.report.sections) as (keyof typeof q.report.sections)[])
      q.report.sections[k] = false;
    const { blocks } = make(q, 'en');
    expect(blocks.some((b) => b.t === 'figure' || b.t === 'map')).toBe(false);
    expect(textOf(blocks)).not.toMatch(/Fig\. |Table \d/);
  });
});

describe('buildings in the document', () => {
  it('lists buildings above the limit, and those of unknown height apart', () => {
    const { blocks } = make(projectWithBuildings(), 'en');
    const tables = blocks.filter((b) => b.t === 'table');
    const above = tables.find((b) => b.caption.includes('above the limit'))!;
    expect(above.rows.map((r) => [r[1], r[2]])).toEqual([['Tower', '≈ 31']]);
    const unknown = tables.find((b) => b.caption.includes('unknown height'))!;
    expect(unknown.rows.map((r) => r[1])).toEqual(['Mystery']);
    const text = textOf(blocks);
    expect(text).toContain(
      'Buildings checked within 300 m: 4. Above the limit: 1. In the zone, height unknown: 1. In the zone, within the limit: 1.',
    );
    expect(text).toContain('openstreetmap.org/copyright');
    expect(text).not.toContain('Attention');
  });
  it('warns when the buildings do not cover the zone', () => {
    const p = projectWithBuildings();
    p.buildingSearch!.radiusM = 20;
    expect(textOf(make(p, 'ru').blocks)).toContain('здания проверены не во всей зоне');
  });
  it('is left out when buildings were never loaded or the section is off', () => {
    expect(textOf(make(sampleProject(), 'ru').blocks)).not.toContain('ЗДАНИЯ В ЗОНЕ');
    const p = projectWithBuildings();
    p.report.sections.buildings = false;
    expect(textOf(make(p, 'ru').blocks)).not.toContain('ЗДАНИЯ В ЗОНЕ');
  });
});

describe('drawings', () => {
  it('escapes text and drops control characters', () =>
    expect(escapeXml('<a b="c">&\u0001')).toBe('&lt;a b=&quot;c&quot;&gt;&amp;'));
  it('steps are round', () => {
    expect([niceStep(100), niceStep(7), niceStep(0), niceStep(0.5)]).toEqual([20, 2, 1, 0.1]);
    expect(ticks(-10, 10, 4)).toEqual([-10, -5, 0, 5, 10]);
  });
  it('patterns point the right way', () => {
    const top = polarDrawing(lobe(10), 'horizontal', 'linear').shapes.at(-1)!;
    const right = polarDrawing(lobe(10), 'vertical', 'log').shapes.at(-1)!;
    expect(top).toMatchObject({ d: expect.stringMatching(/^M160 26L/) });
    expect(right).toMatchObject({ d: expect.stringMatching(/^M294 160L/) });
  });
  it('a linear chart stays readable next to an antenna', () => {
    const c = chartDrawing({
      series: [{ bandId: 'a', heightM: 2, unit: 'V/m', distancesM: [1, 2], values: [1e6, 5] }],
      limit: 3,
      limitLabel: 'L',
      xLabel: 'x',
      yLabel: 'y',
      heightLabel: String,
      format: String,
    });
    const line = c.shapes.find((s) => s.t === 'line' && s.w === 2 && s.x2 > 600);
    if (line?.t !== 'line') throw new Error('no limit line');
    expect(line.y1).toBeLessThan(330);
  });
  it('empty plans and logarithmic charts are drawn', () => {
    const f = String;
    expect(toSvg(outlineDrawing({ layers: [], xLabel: 'x', yLabel: 'y', format: f }))).toContain(
      '<svg',
    );
    const c = chartDrawing({
      series: [{ bandId: 'a', heightM: 2, unit: 'V/m', distancesM: [1, 2], values: [0, 5] }],
      limit: 3,
      limitLabel: 'L',
      xLabel: 'x',
      yLabel: 'y',
      heightLabel: f,
      format: f,
      log: true,
    });
    expect(toSvg(c)).not.toContain('NaN');
  });
});

describe('files', () => {
  it('splits wide tables and repeats the first column', () => {
    const head = Array.from({ length: 25 }, (_, i) => `h${i}`);
    const parts = splitTable({ t: 'table', caption: '', head, rows: [head] });
    expect(parts.map((p) => p.head.length)).toEqual([11, 11, 5]);
    expect(parts.every((p) => p.head[0] === 'h0' && p.rows[0]![0] === 'h0')).toBe(true);
  });
  it.each([
    ['ru', false],
    ['en', true],
  ] as const)('writes a DOCX with all text (%s)', async (language, map) => {
    const model = make(sampleProject(), language, map);
    const zip = Buffer.from(await (await toDocx(model, raster)).arrayBuffer());
    const xml = unzip(zip, 'word/document.xml');
    const plain = xml
      .replace(/<[^>]+>/g, '')
      .replaceAll('&quot;', '"')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&amp;', '&');
    for (const b of model.blocks) if (b.t === 'heading') expect(plain).toContain(b.text);
    expect(plain).toContain('Panel <A> & "B"');
    expect(xml.match(/<w:drawing>/g)!.length).toBe(
      model.blocks.filter((b) => b.t === 'figure' || b.t === 'map').length,
    );
  });
  it('writes a PDF with Cyrillic fonts', async () => {
    const font = (n: string) => resolve('node_modules/dejavu-fonts-ttf/ttf', n);
    const model = make(sampleProject(), 'ru', true);
    const buffer = await renderToBuffer(
      await pdfDocument(model, raster, {
        regular: font('DejaVuSans.ttf'),
        bold: font('DejaVuSans-Bold.ttf'),
      }),
    );
    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    if (process.env['SAVE_PDF']) writeFileSync(process.env['SAVE_PDF'], buffer);
    expect(buffer.length).toBeGreaterThan(20000);
    expect(pagesOf(model.blocks).length).toBeGreaterThan(3);
  }, 30000);
});
