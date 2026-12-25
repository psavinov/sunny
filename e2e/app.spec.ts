import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { needsMap } from './webgl';

const STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eef' } }],
};

/** No test may contact a real map service. */
async function offlineMap(page: Page, works = true) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/^https?:\/\/(?!localhost)/, (r) =>
    works && r.request().url().includes('/styles/liberty') ? r.fulfill({ json: STYLE }) : r.abort(),
  );
  return errors;
}

async function newProject(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Facility name').fill('Tower 5');
  await page.getByLabel('Latitude, °').fill('55.75');
  await page.getByLabel('Longitude, °').fill('37.62');
  await page.getByLabel('Longitude, °').press('Enter');
  await page.getByRole('tab', { name: 'Antennas' }).click();
  await page.getByRole('button', { name: 'Add an antenna' }).click();
  await page.getByRole('dialog').getByLabel('Search').fill('A6 UHF');
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await page.getByLabel('Power, W: Channel 1').fill('100');
  await page.getByLabel('Power, W: Channel 1').press('Enter');
}

test('from an empty browser to saved documents in both languages', async ({
  page,
  browserName,
}) => {
  await needsMap(page, browserName);
  test.setTimeout(90_000);
  const errors = await offlineMap(page);
  await newProject(page);
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByText(/^up to [\d.]+ m at an azimuth/)).toBeVisible();
  await page.getByRole('tab', { name: 'Document' }).click();
  for (const [language, title] of [
    ['English', 'RF EXPOSURE ASSESSMENT REPORT'],
    ['Русский', 'САНИТАРНЫЙ ПАСПОРТ'],
  ] as const) {
    await page.getByRole('radiogroup', { name: 'Document language' }).getByText(language).click();
    await page.getByRole('button', { name: 'Prepare the document' }).click();
    await expect(page.getByRole('article')).toContainText(title, { timeout: 30_000 });
    await expect(page.getByRole('article').getByText(/OpenStreetMap contributors/)).toBeVisible();
    for (const [format, magic] of [
      ['DOCX', 'PK'],
      ['PDF', '%PDF'],
    ] as const) {
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: `Save ${format}` }).click(),
      ]);
      const data = await readFile(await file.path());
      expect(data.subarray(0, magic.length).toString()).toBe(magic);
      expect(data.length).toBeGreaterThan(50_000);
      if (process.env['KEEP_DOCS'])
        await file.saveAs(
          `${process.env['KEEP_DOCS']}/${language}-${test.info().project.name}.${format.toLowerCase()}`,
        );
    }
  }
  await expect(page.getByText('Project data has not changed')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('work survives a reload and the project moves between browsers as a file', async ({
  page,
  browser,
}) => {
  await offlineMap(page);
  await newProject(page);
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(
    page
      .getByLabel('Power, W: Channel 1')
      .or(page.getByRole('button', { name: /^Edit: 1\. A6/ }))
      .first(),
  ).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save to a file' }).click(),
  ]);
  const other = await (
    await browser.newContext({ storageState: { cookies: [], origins: [] } })
  ).newPage();
  await offlineMap(other);
  await other.goto('./');
  // A new visitor gets Russian, also in an English browser.
  await expect(other.getByRole('heading', { name: 'Проекты' })).toBeVisible();
  await other.locator('input[type=file]').setInputFiles({
    name: 'x.sunny.json',
    mimeType: 'application/json',
    buffer: await readFile(await file.path()),
  });
  await expect(other.getByLabel('Наименование ПРТО')).toHaveValue('Tower 5');
});

test('everything but the map works without a network', async ({ page }) => {
  await offlineMap(page, false);
  await newProject(page);
  await page.getByRole('tab', { name: 'Facility' }).click();
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Zones' })).toBeVisible();
});

test('a second tab cannot overwrite the first', async ({ page, context }) => {
  await offlineMap(page);
  await newProject(page);
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  const second = await context.newPage();
  await offlineMap(second);
  await second.goto(page.url());
  await second.getByRole('tab', { name: 'Facility' }).click();
  await second.getByLabel('Owner', { exact: true }).fill('Second');
  await second.getByLabel('Owner', { exact: true }).press('Enter');
  await expect(second.getByText('Saved in this browser')).toBeVisible();
  await second.waitForTimeout(700);
  await page.getByRole('tab', { name: 'Facility' }).click();
  await page.getByLabel('Owner', { exact: true }).fill('First');
  await page.getByLabel('Owner', { exact: true }).press('Enter');
  await expect(page.getByText(/changed in another tab/)).toBeVisible();
});

test('the notes on the source data can be closed and stay closed on the other tab', async ({
  page,
}) => {
  await offlineMap(page, false);
  await newProject(page);
  const notes = page.locator('details', { hasText: 'Remarks on the source data' });
  const note = notes.getByRole('listitem').first();
  await expect(note).toBeVisible();
  await expect(page.getByRole('link', { name: 'Help for this screen' })).toHaveCount(1);
  if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/notes.png` });
  await notes.locator('summary').click();
  await expect(note).toBeHidden();
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await expect(notes).toBeVisible();
  await expect(note).toBeHidden();
  await expect(page.getByRole('link', { name: 'Help for this screen' })).toHaveCount(1);
});
