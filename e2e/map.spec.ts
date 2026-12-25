import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { needsMap } from './webgl';

test.beforeEach(({ page, browserName }) => needsMap(page, browserName));

const STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eef' } }],
};
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function start(page: Page, vector = true) {
  await page.route(/^https?:\/\/(?!localhost)/, (r) => {
    const url = r.request().url();
    if (vector && url.includes('/styles/liberty')) return r.fulfill({ json: STYLE });
    if (url.includes('tile.openstreetmap.org'))
      return r.fulfill({ body: PIXEL, contentType: 'image/png' });
    return r.abort();
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Latitude, °').fill('55.75');
  await page.getByLabel('Longitude, °').fill('37.62');
  await page.getByLabel('Longitude, °').press('Enter');
}
async function addAntenna(page: Page) {
  await page.getByRole('tab', { name: 'Antennas' }).click();
  await page.getByRole('button', { name: 'Add an antenna' }).click();
  await page.getByRole('dialog').getByLabel('Search').fill('A6 UHF');
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function drag(page: Page, target: Locator, dx: number, dy: number) {
  await target.scrollIntoViewIfNeeded();
  const b = (await target.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}
const number = async (l: Locator) => Number(await l.inputValue());

test('dragging an antenna east changes its place in the form', async ({ page }) => {
  await start(page);
  await addAntenna(page);
  const map = page.getByRole('region', { name: 'Facility map' });
  await expect(map.locator('canvas')).toBeVisible();
  await drag(page, map.getByTitle(/^Antenna 1/), 100, 0);
  await expect
    .poll(() => number(page.getByLabel('Distance from the centre, m')))
    .toBeGreaterThan(5);
  expect(Math.abs((await number(page.getByLabel('Position azimuth, °'))) - 90)).toBeLessThan(3);
});

test('dragging the centre changes the coordinates', async ({ page }) => {
  await start(page);
  const map = page.getByRole('region', { name: 'Facility map' });
  await expect(map.locator('canvas')).toBeVisible();
  await drag(page, map.getByTitle('Facility centre'), 0, -80);
  await expect.poll(() => number(page.getByLabel('Latitude, °'))).toBeGreaterThan(55.75);
  expect(await number(page.getByLabel('Longitude, °'))).toBeCloseTo(37.62, 4);
});

test('measuring agrees with the control point, and points can be suggested', async ({ page }) => {
  await start(page);
  await addAntenna(page);
  await page.getByLabel('Power, W: Channel 1').fill('100');
  await page.getByLabel('Power, W: Channel 1').press('Enter');
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const map = page.getByRole('region', { name: 'Facility map' });
  const canvas = map.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const middle = { x: box.width / 2, y: box.height / 2 };
  await page.getByRole('button', { name: 'Measure a distance' }).click();
  await canvas.click({ position: { x: middle.x + 40, y: middle.y - 100 } });
  await canvas.click({ position: { x: middle.x + 190, y: middle.y - 100 } });
  const text = page.getByText(/^Length: [1-9]/);
  await expect(text).toBeVisible();
  const measured = Number(/([\d.]+) m/.exec((await text.textContent())!)![1]);
  await page.getByRole('button', { name: 'Stop measuring' }).click();
  await canvas.click({ position: { x: middle.x + 150, y: middle.y } });
  await expect(map.getByTitle(/^Control point 1/)).toBeVisible();
  await page.getByText('Control points', { exact: true }).click();
  expect(
    Math.abs((await number(page.getByLabel('Distance, m: Point 1'))) / measured - 1),
  ).toBeLessThan(0.02);
  await page.getByRole('button', { name: 'Suggest points' }).click();
  await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(2);
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await expect(page.getByLabel('Description: Point 3')).toHaveValue('RDZ boundary');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByLabel('Measured, µW/cm²: Point 3').fill('5');
  await page.getByLabel('Measured, µW/cm²: Point 3').press('Enter');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  // The boundary of a zone is where the ratio is 1, so 5 measured of 10 calculated is about 0.5.
  await expect(page.getByRole('row').nth(3)).toContainText(/0\.(49|5)\d*/);
});

test('the raster map replaces an unavailable main map and says so', async ({ page }) => {
  await start(page, false);
  await expect(page.getByText(/fallback map \(OpenStreetMap\) is shown/)).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Facility map' }).getByText(/OpenStreetMap contributors/),
  ).toBeAttached();
});

test('buildings in the zone are loaded, checked and printed', async ({ page }) => {
  await start(page);
  await addAntenna(page);
  await page.getByLabel('Power, W: Channel 1').fill('100');
  await page.getByLabel('Power, W: Channel 1').press('Enter');
  // A square of about 8 m, 12 m north of the centre.
  const [lat, lon] = [55.750108, 37.62];
  const geometry = [
    { lat, lon },
    { lat, lon: lon + 0.00013 },
    { lat: lat + 0.00007, lon: lon + 0.00013 },
    { lat: lat + 0.00007, lon },
    { lat, lon },
  ];
  await page.route('https://overpass-api.de/**', (r) =>
    r.fulfill({
      json: {
        elements: [
          { type: 'way', id: 5, tags: { building: 'yes', name: 'School', height: '60' }, geometry },
        ],
      },
    }),
  );
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await page.getByText('Buildings', { exact: true }).click();
  await page.getByRole('button', { name: 'Load buildings from OpenStreetMap' }).click();
  const row = page.getByRole('row', { name: /School/ });
  await expect(row).toContainText('Above the limit');
  const { violations } = await new AxeBuilder({ page }).exclude('.maplibregl-map').analyze();
  const serious = violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(serious.map((v) => `${v.id} ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
  await page.getByRole('tab', { name: 'Document' }).click();
  await page.getByRole('button', { name: 'Prepare the document' }).click();
  await expect(page.getByRole('article')).toContainText('Buildings above the limit', {
    timeout: 20_000,
  });
});

test('terrain from real image files and the zone in 3D', async ({ page }) => {
  await start(page);
  // The browser itself makes the lossless tile: 200 m everywhere.
  const tile = await page.evaluate(async () => {
    const c = new OffscreenCanvas(512, 512);
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgb(128, 200, 0)';
    g.fillRect(0, 0, 512, 512);
    const bytes = new Uint8Array(
      await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer(),
    );
    return Array.from(bytes);
  });
  await page.route('https://tiles.mapterhorn.com/**', (r) =>
    r.fulfill({
      body: Buffer.from(tile),
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await addAntenna(page);
  await page.getByLabel('Power, W: Channel 1').fill('100');
  await page.getByLabel('Power, W: Channel 1').press('Enter');
  await page.getByRole('tab', { name: 'Facility' }).click();
  await page.getByText('Terrain', { exact: true }).click();
  await page.getByRole('button', { name: 'Load terrain' }).click();
  await expect(page.getByText('Heights around the site: 200 to 200 m')).toBeVisible();
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await expect(page.getByText(/Ground at the centre: 200 m/)).toBeVisible();
  await page.getByText('3D', { exact: true }).click();
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByText(/above the limit at heights from/)).toBeVisible();
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
});

for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
] as const)
  test(`the facility form fits a window of ${width}x${height} without scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    await expect(
      page.getByRole('region', { name: 'Facility map' }).locator('canvas'),
    ).toBeVisible();
    for (const language of ['Русский', 'English']) {
      await page.getByText(language, { exact: true }).click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
        .toBeLessThanOrEqual(height);
      if (process.env['SHOTS'])
        await page.screenshot({ path: `${process.env['SHOTS']}/fit-${width}-${language}.png` });
    }
  });
