import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  // On GitHub, failures are also shown on the page of the run.
  reporter: process.env['CI'] ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://localhost:4173/sunny/',
    trace: 'retain-on-failure',
    locale: 'en-US',
    // The application starts in Russian. The scenarios are written for the English interface.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://localhost:4173',
          localStorage: [{ name: 'sunny.preferences', value: '{"language":"en"}' }],
        },
      ],
    },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(process.env['CI'] || process.env['ALL_BROWSERS']
      ? [
          { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
          // Behind a service worker, requests of WebKit cannot be intercepted and would reach real servers.
          {
            name: 'webkit',
            use: { ...devices['Desktop Safari'], serviceWorkers: 'block' as const },
          },
        ]
      : []),
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --base /sunny/ --port 4173 --strictPort',
    url: 'http://localhost:4173/sunny/',
    reuseExistingServer: false,
  },
});
