import { test, type Page } from '@playwright/test';

/** Firefox on Linux has no WebGL without a display, and then there is no map to test. Other browsers must have it. */
export async function needsMap(page: Page, browserName: string): Promise<void> {
  if (browserName !== 'firefox') return;
  const works = await page.evaluate(
    () => document.createElement('canvas').getContext('webgl2') !== null,
  );
  test.skip(!works, 'This Firefox has no WebGL');
}
