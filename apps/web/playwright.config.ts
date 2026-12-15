import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  // The suite needs the test build (NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1): fails fast otherwise.
  globalSetup: './e2e/support/test-build.ts',
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  // Playwright's own browser builds for the pinned @playwright/test (1.65.1: Chromium, Firefox
  // revision 1572, WebKit). They are not Google Chrome, a Firefox release or Safari (ADR-0004).
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    // Requires a production build (`turbo run test:e2e` builds first).
    command: `pnpm exec next start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
