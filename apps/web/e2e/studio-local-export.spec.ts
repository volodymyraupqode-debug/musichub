import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { colors } from '@musichub/design-tokens';
import { expect, test, type Download, type Page } from '@playwright/test';
import { expectDownloadFilename, recordRequestedDownloads } from './support/download-filename';
import { unzip } from './support/zip';
import { waitForScoreSettled } from './support/score-settled';

// The Guitar Pro download of `/studio/local` (owner decision D7; ADR-0002 A44–A48) against the
// production build: `exportGp7` of `@musichub/music-engine` runs in the browser, the file is
// downloaded (nothing is uploaded), warnings and failures are a shared Alert. The tests look inside
// the downloaded `.gp`; they do not show that Guitar Pro or any other application opens it (OQ2).
// Playwright Chromium, Firefox and WebKit only (WebKit is not Safari).
const GUITAR_AND_PIANO = path.resolve(import.meta.dirname, 'fixtures/guitar-and-piano.musicxml');
const FLUTE_AND_CELLO = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return () => errors;
}

async function open(page: Page, file: string) {
  await page.goto('/studio/local');
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'idle');
  await page.getByLabel('Score file').setInputFiles(file);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await waitForScoreSettled(page);
}

const button = (page: Page) => page.getByRole('button', { name: 'Download Guitar Pro file' });

async function downloadedFiles(download: Download) {
  const file = await download.path();
  return unzip(new Uint8Array(await readFile(file)));
}

test('the download button is disabled until a score is ready, with the visible reason', async ({
  page,
}) => {
  await page.goto('/studio/local');
  await expect(button(page)).toBeDisabled();
  await expect(button(page)).toHaveAccessibleDescription(
    'Playback, position, view and track controls and the download are available when a score is ready.',
  );
  await page.getByLabel('Score file').setInputFiles(GUITAR_AND_PIANO);
  await expect(button(page)).toBeEnabled({ timeout: 30_000 });
  await expect(button(page)).not.toHaveAttribute('aria-describedby');
});

test('downloads a GP7 file of the written tracks and lists the left-out track as a warning', async ({
  page,
  browserName,
}) => {
  await recordRequestedDownloads(page);
  const errors = collectErrors(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') requests.push(`${request.method()} ${request.url()}`);
  });
  await open(page, GUITAR_AND_PIANO);
  const [download] = await Promise.all([page.waitForEvent('download'), button(page).click()]);
  await expectDownloadFilename(page, download, browserName, 'Guitar and piano.gp');

  const files = await downloadedFiles(download);
  expect(files.get('VERSION')).toBe('7.0');
  const gpif = files.get('Content/score.gpif') ?? '';
  expect(gpif).toContain('<Name><![CDATA[Guitar]]></Name>');
  expect(gpif).not.toContain('<Name><![CDATA[Piano]]></Name>');
  expect(gpif).toContain('<Pitches>40 45 50 55 59 64</Pitches>');

  const result = page.getByTestId('export-result');
  await expect(result).toHaveAttribute('role', 'status');
  await expect(result).toHaveAttribute('data-variant', 'warning');
  await expect(result.locator('[data-slot="alert-title"]')).toHaveText(
    'Downloaded Guitar and piano.gp with 1 warning: some content is not in the file.',
  );
  await expect(result.getByRole('listitem')).toHaveText([
    /^Track "Piano" is left out of the Guitar Pro file: /,
  ]);
  // Nothing was sent to the server: the file was written in the browser.
  expect(requests).toEqual([]);
  // A failure or warning of the export is not a playback error.
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  expect(errors()).toEqual([]);
});

test('an export that cannot write any track fails with a danger Alert and no download', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page, FLUTE_AND_CELLO);
  let downloads = 0;
  page.on('download', () => downloads++);
  await button(page).click();
  const result = page.getByTestId('export-result');
  await expect(result).toHaveAttribute('role', 'alert');
  await expect(result).toHaveAttribute('data-variant', 'danger');
  await expect(result.locator('[data-slot="alert-title"]')).toHaveText(
    'The Guitar Pro file could not be written.',
  );
  await expect(result.getByRole('listitem')).toHaveText([
    'No track of the document can be written to a Guitar Pro file',
    /^Track "Flute" is left out/,
    /^Track "Cello" is left out/,
  ]);
  await page.waitForTimeout(500);
  expect(downloads).toBe(0);
  // Playback is unaffected: the score still plays.
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('clock-state')).toHaveAttribute(
    'data-state',
    /^(waiting|playing)$/,
  );
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  expect(errors()).toEqual([]);
});

test('keyboard: Enter on the focused button downloads; overlapping clicks start one export', async ({
  page,
  browserName,
}) => {
  await open(page, GUITAR_AND_PIANO);
  let downloads = 0;
  page.on('download', () => downloads++);
  if (browserName === 'webkit') {
    // Playwright WebKit does not move focus to buttons with Tab (WebKit's default tab behaviour).
    await page.keyboard.press('Shift');
    await button(page).focus();
  } else {
    // The download follows the score; the control before it is the position panel's Go button
    // (enabled once the bar navigation is built).
    const go = page.getByTestId('go-to-bar-go');
    await expect(go).toBeEnabled();
    await go.focus();
    await page.keyboard.press('Tab');
  }
  await expect(button(page)).toBeFocused();
  await expect(button(page)).toHaveCSS('outline-style', 'solid');
  await expect(button(page)).toHaveCSS('outline-color', /rgb/);
  const first = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  await first;
  await expect(page.getByTestId('export-result')).toBeVisible();

  // Two clicks in the same task: the second arrives while the first export is running and is
  // ignored, so exports never overlap.
  await button(page).evaluate((element: HTMLButtonElement) => {
    element.click();
    element.click();
  });
  await expect(page.getByTestId('export-result')).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(downloads).toBe(2);
});

test('the object URL of the download is revoked (30 s after the click)', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, GUITAR_AND_PIANO);
  await page.evaluate(() => {
    const record = window as unknown as { created: string[]; revoked: string[] };
    record.created = [];
    record.revoked = [];
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (object: Blob | MediaSource) => {
      const url = create(object);
      record.created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      record.revoked.push(url);
      revoke(url);
    };
  });
  await Promise.all([page.waitForEvent('download'), button(page).click()]);
  const created = await page.evaluate(() => (window as unknown as { created: string[] }).created);
  expect(created).toHaveLength(1);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { revoked: string[] }).revoked), {
      timeout: 45_000,
    })
    .toEqual(created);
});

test('dark theme: the export Alert keeps its token colours', async ({ page }) => {
  await open(page, GUITAR_AND_PIANO);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await Promise.all([page.waitForEvent('download'), button(page).click()]);
  const result = page.getByTestId('export-result');
  const t = colors.dark;
  const rgb = (hex: string) =>
    `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  await expect(result).toHaveCSS('border-left-color', rgb(t['status.warning']));
  await expect(result).toHaveCSS('background-color', rgb(t['bg.surface']));
});
