import { expect, type Download, type Page } from '@playwright/test';

/**
 * Download file names: what the application asks for, and what the browser reports.
 *
 * `/studio/local` starts a download through a temporary `<a download="…">` (local-viewer.tsx). The
 * name it asks for is MusicHub's file-name policy (`gpFileName`, src/lib/gp-export.ts: ordinary
 * spaces kept). `download.suggestedFilename()` is the browser's report of that name, and browsers
 * may normalize it: Playwright's WebKit on Linux (the CI runner) reported `Guitar_and_piano.gp`
 * for `download="Guitar and piano.gp"`, while Chromium and Playwright's WebKit on macOS report the
 * name unchanged. The two are therefore checked separately.
 */

/** Records the `download` attribute of every link the page activates. Call before `page.goto`. */
export async function recordRequestedDownloads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { requestedDownloads: string[] };
    w.requestedDownloads = [];
    window.addEventListener(
      'click',
      (event) => {
        const target = event.target;
        if (target instanceof HTMLAnchorElement && target.hasAttribute('download')) {
          w.requestedDownloads.push(target.getAttribute('download') ?? '');
        }
      },
      true,
    );
  });
}

/** The file names the application asked for, in order. */
export async function requestedDownloads(page: Page): Promise<string[]> {
  return page.evaluate(
    () => (window as unknown as { requestedDownloads: string[] }).requestedDownloads,
  );
}

/**
 * The name the browser is expected to report for a requested name: unchanged, except that
 * Playwright's WebKit on Linux reports spaces as underscores (observed in CI). Nothing else is
 * allowed to differ.
 */
export function expectedBrowserFilename(requested: string, browserName: string): string {
  return browserName === 'webkit' && process.platform === 'linux'
    ? requested.replaceAll(' ', '_')
    : requested;
}

/**
 * The application asked for exactly `name` (once, as the last requested download) and the browser
 * reported it as `expectedBrowserFilename(name)`.
 */
export async function expectDownloadFilename(
  page: Page,
  download: Download,
  browserName: string,
  name: string,
): Promise<void> {
  expect((await requestedDownloads(page)).at(-1), 'requested by the application').toBe(name);
  expect(download.suggestedFilename(), 'reported by the browser').toBe(
    expectedBrowserFilename(name, browserName),
  );
}
