// Phase 1 RC real-browser validation harness (docs/audits/2026-12-17-phase1-rc/real-browser-checklist.md).
// Runs `e2e/real-browser/*.rc.ts` — never picked up by `playwright.config.ts` (its specs end in
// `.spec.ts`) or by CI — in browsers installed on the machine, against a PRODUCTION build (no
// test hooks; checked by the global setup). Playwright drives the installed Google Chrome through
// its `chrome` channel with a fresh temporary profile (not the user's profile), headed by default.
// Playwright cannot drive a Firefox release or Safari; those stay manual (the checklist).
//
//   pnpm turbo run build --filter=@musichub/web          # production build, no test hooks
//   pnpm --filter @musichub/web exec playwright test -c playwright.real-browser.config.ts
//
// RC_REPEATS (default 10) sets how often the scroll lifecycle scenarios repeat; RC_HEADLESS=1
// runs Chrome headless.
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.RC_PORT ?? 3300);

export default defineConfig({
  testDir: './e2e/real-browser',
  testMatch: '**/*.rc.ts',
  globalSetup: './e2e/real-browser/production-build.ts',
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/real-browser/results.json' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'google-chrome',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        headless: process.env.RC_HEADLESS === '1',
      },
    },
  ],
  webServer: {
    command: `pnpm exec next start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
