import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await record(page);
    for (const path of ['catalogue', 'references', 'settings', 'help']) {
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
}) => {
  const outside = await record(page);
  for (const path of ['', 'catalogue', 'references', 'settings', 'help'])
    await page.goto(`./#/${path}`);
  await page.waitForTimeout(300);
  expect(outside).toEqual([]);
  await page.goto('./#/');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Address', { exact: true }).fill('Secret street 1');
  await page.waitForTimeout(700);
  expect([...new Set(outside)]).toEqual(['tiles.openfreemap.org']);
});

test('starts and calculates offline after the first visit', async ({ page, context }) => {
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
