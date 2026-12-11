import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectDownloadFilename, recordRequestedDownloads } from './support/download-filename';
import { waitForScoreSettled } from './support/score-settled';

// The alphaTex download of `/studio/local` (MUSIC_ENGINE.md §4.6) against the production build:
// `exportAlphaTex` of `@musichub/music-engine` writes the opened document (the canonical MHD) in the
// browser, alphaTab 1.9.0 reads the text back before it is offered, the file is downloaded (nothing
// is uploaded), warnings and failures are the shared export Alert. Reopening the downloaded file is
// an internal round trip (alphaTab writes and reads); it does not show that another alphaTex reader
// accepts it. Playwright Chromium, Firefox and WebKit only (WebKit is not Safari).
const GUITAR_AND_PIANO = path.resolve(import.meta.dirname, 'fixtures/guitar-and-piano.musicxml');
const CUSTOM_DRUM = path.resolve(import.meta.dirname, 'fixtures/custom-drum.musicxml');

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

const button = (page: Page) => page.getByRole('button', { name: 'Download alphaTex file' });
const trackNames = (page: Page) => page.getByTestId('track-name').allTextContents();

test('the alphaTex button is disabled until a score is ready, with the visible reason', async ({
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
  // Both downloads sit in one labelled group.
  await expect(
    page.getByRole('group', { name: 'Download the score' }).getByRole('button'),
  ).toHaveText(['Download Guitar Pro file', 'Download alphaTex file']);
});

test('downloads an .atex file of every track, which the page opens again', async ({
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
  const opened = await trackNames(page);
  const [download] = await Promise.all([page.waitForEvent('download'), button(page).click()]);
  await expectDownloadFilename(page, download, browserName, 'Guitar and piano.atex');

  const text = await readFile(await download.path(), 'utf8');
  // The text holds the document's metadata as imported. The MusicXML import gives these texts
  // no-break spaces (U+00A0), which the export writes unchanged, so `\s` is matched.
  expect(text).toMatch(/^\\artist "MusicHub\sproject"\n/);
  expect(text).toMatch(/\n\\title "Guitar\sand\spiano"\n/);
  // alphaTex can hold the piano track, which the Guitar Pro file leaves out.
  expect(text).toContain('\\track ("Guitar"');
  expect(text).toContain('\\track ("Piano"');
  expect(text).toContain('\\tuning (E4 B3 G3 D3 A2 E2)');

  const result = page.getByTestId('export-result');
  await expect(result).toHaveAttribute('role', /^(status|alert)$/);
  await expect(result).not.toHaveAttribute('data-variant', 'danger');
  await expect(result.locator('[data-slot="alert-title"]')).toHaveText(
    /^Downloaded Guitar and piano\.atex/,
  );
  expect(requests).toEqual([]);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);

  // The downloaded text opens as a score with the same tracks.
  await page.getByLabel('Score file').setInputFiles({
    name: 'Guitar and piano.atex',
    mimeType: 'text/plain',
    buffer: Buffer.from(text, 'utf8'),
  });
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await waitForScoreSettled(page);
  expect(await trackNames(page)).toEqual(opened);
  expect(errors()).toEqual([]);
});

test('a document alphaTex cannot hold fails with a danger Alert, no download, playback intact', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page, CUSTOM_DRUM);
  let downloads = 0;
  page.on('download', () => downloads++);
  await button(page).click();
  const result = page.getByTestId('export-result');
  await expect(result).toHaveAttribute('role', 'alert');
  await expect(result).toHaveAttribute('data-variant', 'danger');
  await expect(result.locator('[data-slot="alert-title"]')).toHaveText(
    'The alphaTex file could not be written.',
  );
  await expect(result.getByRole('listitem')).toHaveText([
    /^Track "Drums" plays drum key 27, which has no built-in alphaTab kit piece/,
  ]);
  await page.waitForTimeout(500);
  expect(downloads).toBe(0);
  // The Guitar Pro download is a separate export and still works.
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Guitar Pro file' }).click(),
  ]);
  await expect(result.locator('[data-slot="alert-title"]')).toHaveText(
    /^Downloaded Custom drum\.gp/,
  );
  // Playback is unaffected.
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('clock-state')).toHaveAttribute(
    'data-state',
    /^(waiting|playing)$/,
  );
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  expect(errors()).toEqual([]);
});

test('keyboard: Tab from the Guitar Pro button reaches it, Enter downloads; one export at a time', async ({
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
    await page.getByRole('button', { name: 'Download Guitar Pro file' }).focus();
    await page.keyboard.press('Tab');
  }
  await expect(button(page)).toBeFocused();
  await expect(button(page)).toHaveCSS('outline-style', 'solid');
  const first = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  await first;
  await expect(page.getByTestId('export-result')).toBeVisible();

  // A click on either button while an export runs is ignored, so exports never overlap.
  await button(page).evaluate((element: HTMLButtonElement) => {
    element.click();
    const group = element.parentElement;
    group?.querySelector<HTMLButtonElement>('[data-testid="export-gp"]')?.click();
  });
  await expect(page.getByTestId('export-result')).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(downloads).toBe(2);
  await expect(page.getByTestId('export-result').locator('[data-slot="alert-title"]')).toHaveText(
    /\.atex/,
  );
});
