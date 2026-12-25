import { defineConfig, devices } from '@playwright/test';

// E2E tests.
// - Default (CI and local): the app built by `npm run build:e2e` is served from dist-e2e/ and the
//   backend + AI are mocked (e2e/mock-backend.ts) — fast, free, deterministic.
// - E2E_BASE_URL=https://homefit-ai-coach.netlify.app runs the "real" smoke test against production
//   with the real AI (used by the nightly workflow).
const real = !!process.env.E2E_BASE_URL;
const port = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: real ? 120_000 : 60_000,
  expect: { timeout: real ? 60_000 : 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'ru-RU',
    // The PWA service worker is tested on its own (e2e/stage4.spec.ts); elsewhere it stays off so it never
    // stands between the page and the mocked backend.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        // Locally use the installed Edge (no browser download); CI installs Playwright's Chromium.
        channel: process.env.CI ? undefined : 'msedge',
      },
    },
  ],
  webServer: real
    ? undefined
    : { command: `node e2e/serve.mjs dist-e2e ${port}`, url: `http://127.0.0.1:${port}`, reuseExistingServer: !process.env.CI },
});
