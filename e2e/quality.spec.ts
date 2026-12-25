import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { needsMap } from './webgl';

const STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eef' } }],
};

async function record(page: Page) {
  const outside: string[] = [];
  await page.route(/^https?:\/\/(?!localhost)/, (r) => {
    outside.push(new URL(r.request().url()).host);
    return r.request().url().includes('/styles/liberty') ? r.fulfill({ json: STYLE }) : r.abort();
  });
  return outside;
}

async function audit(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).exclude('.maplibregl-map').analyze();
  const serious = violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect
    .soft(
      serious.flatMap((v) =>
        v.nodes
          .slice(0, 6)
          .map((n) => `${name}: ${v.id} ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`),
      ),
    )
    .toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const)
  test(`no serious accessibility problems, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(process.env['CI'] ? 120_000 : 60_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await record(page);
    for (const path of ['catalogue', 'references', 'settings', 'help', 'components']) {
      await page.goto(`./#/${path}`);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await audit(page, path);
    }
    await page.goto('./#/');
    await page.getByRole('button', { name: 'New project' }).click();
    await page.getByLabel('Facility name').waitFor();
    await audit(page, 'site');
    await page.getByRole('tab', { name: 'Antennas' }).click();
    await page.getByRole('button', { name: 'Add an antenna' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Add' }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await audit(page, 'antennas');
    await page.getByRole('tab', { name: 'Calculation' }).click();
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();
    await page.getByRole('img', { name: 'Zones' }).waitFor();
    await audit(page, 'zones');
    await page.getByText('Table', { exact: true }).click();
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();
    await page.getByRole('table').waitFor();
    await audit(page, 'table');
    await page.getByRole('tab', { name: 'Document' }).click();
    await page.getByRole('button', { name: 'Prepare the document' }).click();
    await page.getByRole('article').waitFor({ timeout: 20_000 });
    await audit(page, 'document');
  });

test('nothing is sent outside until a map is shown, and then only to the map service', async ({
  page,
  browserName,
}) => {
  await needsMap(page, browserName);
  const outside = await record(page);
  for (const path of ['', 'catalogue', 'references', 'settings', 'help', 'components'])
    await page.goto(`./#/${path}`);
  await page.waitForTimeout(300);
  expect(outside).toEqual([]);
  await page.goto('./#/');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Address', { exact: true }).fill('Secret street 1');
  await page.waitForTimeout(700);
  expect([...new Set(outside)]).toEqual(['tiles.openfreemap.org']);
});

test('starts and calculates offline after the first visit', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'The service worker is blocked there, see the configuration');
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state),
    )
    .toBe('activated');
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('tab', { name: 'Antennas' }).click();
  await page.getByRole('button', { name: 'Add an antenna' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).first().click();
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByText('Restricted development zone (RDZ)')).toBeVisible();
});

test('every calculation mode has its own address', async ({ page }) => {
  await record(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Facility name').waitFor();
  const base = page.url().replace(/\/site$/, '');
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.goto(`${base}/calculation/charts`);
  await page.reload();
  await expect(page.getByLabel('Logarithmic scale')).toBeAttached();
});

/** Project with many antennas and a bundle with a large catalogue, as files. */
const flat = Array.from({ length: 360 }, () => 1);
const antenna = (i: number) => ({
  id: `a${i}`,
  name: `Panel ${i}`,
  manufacturer: `Maker ${i % 40}`,
  type: 'panel',
  gainDbi: 15,
  horizontalBeamwidthDeg: 65,
  verticalBeamwidthDeg: 7,
  largestDimensionM: null,
  vswr: 1,
  polarization: 'vertical',
  horizontalPattern: flat,
  verticalPattern: flat,
  provenance: { status: 'userEntered', source: '', url: '', revision: '', accessedOn: '' },
});
/** Time from typing to the new picture, measured in the page. */
const responseTime = (page: Page, label: string, value: string) =>
  page.getByLabel(label, { exact: true }).evaluate(async (input: HTMLInputElement, v) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const from = performance.now();
    set.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    return performance.now() - from;
  }, value);
/** The best of several readings: other tests run at the same time and can delay a single one. */
async function bestTime(page: Page, label: string, values: string[]) {
  const times: number[] = [];
  for (const v of values) times.push(await responseTime(page, label, v));
  return Math.min(...times);
}
/** The target is 100 ms on an ordinary computer. A build server gets more. */
const LIMIT_MS = process.env['CI'] ? 400 : 100;

test('search in 5000 antennas and a table of 200 antennas respond at once', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await page.goto('./');
  const bundle = {
    format: 'sunny-bundle',
    version: 1,
    projects: [],
    references: [],
    documents: [],
    antennas: Array.from({ length: 5000 }, (_, i) => antenna(i)),
  };
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'all.sunny-bundle.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(bundle)),
    });
  await page.getByRole('button', { name: 'Store in the browser' }).click({ timeout: 60_000 });
  await page.getByRole('link', { name: 'Antennas' }).click();
  await expect(page.getByText('Panel 0', { exact: true })).toBeVisible({ timeout: 30_000 });
  const search = await bestTime(page, 'Search', ['panel 12', 'panel 987', 'panel 4321']);
  await expect(page.getByText('Panel 4321', { exact: true })).toBeVisible();

  await page.goto('./#/');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('tab', { name: 'Antennas' }).click();
  await page.getByRole('button', { name: 'Add an antenna' }).click();
  await page.getByRole('dialog').getByLabel('Search').fill('A6 UHF');
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save to a file' }).click(),
  ]);
  const saved = JSON.parse(await readFile(await file.path(), 'utf8')) as {
    project: { id: string; installations: { id: string }[] };
  };
  const [one] = saved.project.installations;
  saved.project.id = 'many';
  saved.project.installations = Array.from({ length: 200 }, (_, i) => ({ ...one!, id: `i${i}` }));
  await page.goto('./#/');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'many.sunny.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(saved)),
    });
  await page.getByRole('tab', { name: 'Antennas' }).click();
  await page.getByRole('button', { name: /^Edit: 100\./ }).click();
  await expect(page.getByLabel('Distance from the centre, m')).toBeVisible();
  const edit = await bestTime(page, 'Distance from the centre, m', ['5', '6', '7']);
  console.log(`benchmark: search ${search.toFixed(0)} ms, edit ${edit.toFixed(0)} ms`);
  expect(search).toBeLessThan(LIMIT_MS);
  expect(edit).toBeLessThan(LIMIT_MS);
});

test('the first page opens within 2.5 s on fast 4G', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can slow the network down');
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 60,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
  const from = Date.now();
  await page.goto('./', { waitUntil: 'commit' });
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  const time = Date.now() - from;
  console.log(`benchmark: first page ${time} ms`);
  expect(time).toBeLessThan(process.env['CI'] ? 5000 : 2500);
});

for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
] as const)
  test(`the antenna editor fits a window of ${width}x${height} without scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await record(page);
    await page.goto('./#/catalogue');
    for (const language of ['Русский', 'English']) {
      await page.getByText(language, { exact: true }).click();
      await page.getByRole('button', { name: /^(Новая антенна|New antenna)$/ }).click();
      const dialog = page.getByRole('dialog');
      // The gain does not match the patterns, so the largest message is shown.
      await dialog.getByLabel(/^(Усиление, дБи|Gain, dBi)$/).fill('17');
      await dialog.getByLabel(/^(Усиление, дБи|Gain, dBi)$/).press('Enter');
      await expect(dialog.getByRole('alert')).toBeVisible();
      await expect
        .poll(() => dialog.evaluate((e) => e.scrollHeight - e.clientHeight))
        .toBeLessThanOrEqual(0);
      await expect(dialog.getByRole('button', { name: /^(Сохранить|Save)$/ })).toBeInViewport({
        ratio: 1,
      });
      if (process.env['SHOTS'])
        await page.screenshot({ path: `${process.env['SHOTS']}/ed-${width}-${language}.png` });
      await dialog.getByRole('button', { name: /^(Отмена|Cancel)$/ }).click();
    }
  });
