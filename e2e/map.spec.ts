import { expect, test, type Locator, type Page } from '@playwright/test';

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
