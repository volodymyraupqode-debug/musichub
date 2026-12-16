import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Download, type Page } from '@playwright/test';
import {
  expectDownloadFilename,
  recordRequestedDownloads,
  requestedDownloads,
} from './support/download-filename';
import { waitForScoreSettled } from './support/score-settled';

// MusicHub files in `/studio/local` (MUSIC_ENGINE.md §3.4b; owner decisions M1, M10, M11, M13)
// against the production build, with music-model's real canonical writer and reader (nothing is
// mocked): opening `.mhd.json`, `.mhd` and `.json` files by content (picker and drop), the download
// of the open document (byte-identical to the committed canonical golden file, its document id
// kept), "Save as copy" (a new document id, everything else kept, the open score unchanged),
// refused files leaving the open score in place, foreign formats after an MHD document, one
// download at a time, and keyboard use. Playwright Chromium, Firefox and WebKit only (WebKit is not
// Safari).
const MODEL_FIXTURES = path.resolve(
  import.meta.dirname,
  '../../../packages/music-model/fixtures/v1',
);
const BAND = path.join(MODEL_FIXTURES, 'band-repeats.mhd.json');
const BAND_CANONICAL = path.join(MODEL_FIXTURES, 'canonical/band-repeats.mhd.json');
const PIANO = path.join(MODEL_FIXTURES, 'piano-grand-staff.mhd.json');
const GUITAR_AND_PIANO = path.resolve(import.meta.dirname, 'fixtures/guitar-and-piano.musicxml');

const BAND_ID = '0195f2a4-7c3e-7a10-9b2d-00000000c001';
const BAND_TITLE = 'MusicHub fixture C — band with repeats and D.S. al Coda';
const BAND_TRACKS = ['Guitar', 'Bass', 'Drums', 'Keys'];
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KEPT = 'The open score was not changed.';

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  // alphaTab's own importer logs a failed parse before importScore reports it.
  return () => errors.filter((e) => !e.includes('[AlphaTab][ScoreLoader] Score import failed'));
}

const status = (page: Page) => page.getByTestId('viewer-status');
const studio = (page: Page) => page.locator('.studio-local');
const trackNames = (page: Page) => page.getByTestId('track-name');
const exportButton = (page: Page) => page.getByRole('button', { name: 'Download MusicHub file' });
const copyButton = (page: Page) => page.getByRole('button', { name: 'Save as copy' });

async function expectReady(page: Page) {
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await waitForScoreSettled(page);
}

async function openPath(page: Page, file: string) {
  await page.getByLabel('Score file').setInputFiles(file);
  await expectReady(page);
}

async function openBuffer(
  page: Page,
  name: string,
  content: string | Buffer,
  mimeType = 'application/json',
) {
  await page.getByLabel('Score file').setInputFiles({
    name,
    mimeType,
    buffer: typeof content === 'string' ? Buffer.from(content, 'utf8') : content,
  });
}

async function downloadText(download: Download): Promise<string> {
  return readFile(await download.path(), 'utf8');
}

async function click(page: Page, button: ReturnType<typeof exportButton>): Promise<Download> {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return download;
}

test.beforeEach(async ({ page }) => {
  await recordRequestedDownloads(page);
  await page.goto('/studio/local');
  await expect(status(page)).toHaveAttribute('data-state', 'idle');
});

test('opens a .mhd.json file with its ids, tracks and the studio controls', async ({ page }) => {
  const errors = collectErrors(page);
  await openPath(page, BAND);
  await expect(status(page)).toHaveText('band-repeats.mhd.json is ready to play: 4 tracks.');
  await expect(studio(page)).toHaveAttribute('data-document-id', BAND_ID);
  await expect(trackNames(page)).toHaveText(BAND_TRACKS);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(page.getByTestId('score').locator('svg').first()).toBeVisible();

  // The opened document goes through the ordinary Studio path: transport, navigation, view,
  // tracks and the other downloads work as for any score.
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await expect(page.getByTestId('seek')).toBeEnabled({ timeout: 10_000 });
  await expect(page.getByTestId('zoom-in')).toBeEnabled();
  await page.getByTestId('zoom-in').click();
  await expect(page.getByTestId('zoom-level')).toHaveText('110 %');
  await expect(page.getByTestId('tracks-summary')).toHaveText('4 of 4 shown');
  const gp = await click(page, page.getByRole('button', { name: 'Download Guitar Pro file' }));
  expect(gp.suggestedFilename()).toMatch(/\.gp$/);
  const tex = await click(page, page.getByRole('button', { name: 'Download alphaTex file' }));
  expect(await downloadText(tex)).toContain('\\title "MusicHub fixture C');
  expect(errors()).toEqual([]);
});

test('opens MHD content named .mhd or .json, with a misleading media type, and by drop', async ({
  page,
}) => {
  const text = await readFile(PIANO, 'utf8');
  await openBuffer(page, 'piano.mhd', text, 'application/octet-stream');
  await expectReady(page);
  await expect(studio(page)).toHaveAttribute(
    'data-document-id',
    '0195f2a4-7c3e-7a10-9b2d-00000000b001',
  );
  await expect(trackNames(page)).toHaveText(['Piano']);

  await openBuffer(page, 'band.json', await readFile(BAND, 'utf8'), 'text/plain');
  await expectReady(page);
  await expect(status(page)).toHaveText('band.json is ready to play: 4 tracks.');
  await expect(studio(page)).toHaveAttribute('data-document-id', BAND_ID);

  // Dropped anywhere on the studio, named like a Guitar Pro file: the content decides.
  const transfer = await page.evaluateHandle((data) => {
    const dt = new DataTransfer();
    dt.items.add(new File([data], 'not-really.gp', { type: 'application/octet-stream' }));
    return dt;
  }, text);
  await page.dispatchEvent('.studio-local', 'dragover', { dataTransfer: transfer });
  await page.dispatchEvent('.studio-local', 'drop', { dataTransfer: transfer });
  await expect(status(page)).toHaveText('not-really.gp is ready to play: 1 track.', {
    timeout: 30_000,
  });
  await expect(studio(page)).toHaveAttribute(
    'data-document-id',
    '0195f2a4-7c3e-7a10-9b2d-00000000b001',
  );
});

test('downloads the open document as its canonical file, which opens again with the same id', async ({
  page,
  browserName,
}) => {
  const errors = collectErrors(page);
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') uploads.push(`${request.method()} ${request.url()}`);
  });
  await openPath(page, BAND);
  const download = await click(page, exportButton(page));
  await expectDownloadFilename(page, download, browserName, `${BAND_TITLE}.mhd.json`);
  const text = await downloadText(download);
  // Byte for byte the committed canonical golden file of this fixture.
  expect(text).toBe(await readFile(BAND_CANONICAL, 'utf8'));
  expect(JSON.parse(text).id).toBe(BAND_ID);

  const result = page.getByTestId('export-result');
  await expect(result).toHaveAttribute('data-variant', 'success');
  await expect(result).toContainText(`Downloaded ${BAND_TITLE}.mhd.json.`);
  await expect(result).toContainText('keeps this score’s document id');
  await expect(result).toContainText('not uploaded or saved anywhere else');
  await expect(studio(page)).toHaveAttribute('data-document-id', BAND_ID);

  // Open the downloaded file: the same document, the same id.
  await openBuffer(page, download.suggestedFilename(), text);
  await expectReady(page);
  await expect(studio(page)).toHaveAttribute('data-document-id', BAND_ID);
  await expect(trackNames(page)).toHaveText(BAND_TRACKS);
  const again = await click(page, exportButton(page));
  expect(await downloadText(again)).toBe(text);
  expect(uploads).toEqual([]);
  expect(errors()).toEqual([]);
});

test('Save as copy downloads a new document id with the same content; the open score keeps its id', async ({
  page,
  browserName,
}) => {
  const errors = collectErrors(page);
  await openPath(page, BAND);
  const original = await downloadText(await click(page, exportButton(page)));

  const copy = await click(page, copyButton(page));
  await expectDownloadFilename(page, copy, browserName, `${BAND_TITLE} (copy).mhd.json`);
  const copyText = await downloadText(copy);
  const copyId = JSON.parse(copyText).id as string;
  expect(copyId).toMatch(UUID_V7);
  expect(copyId).not.toBe(BAND_ID);
  // Everything but the document id is the same, element ids included.
  expect(copyText).toBe(original.replace(`"id":"${BAND_ID}"`, `"id":"${copyId}"`));
  const result = page.getByTestId('export-result');
  await expect(result).toContainText(`Downloaded a copy as ${BAND_TITLE} (copy).mhd.json.`);
  await expect(result).toContainText('new document id; the open score is unchanged');

  // The open score is untouched: same id, and a later export still writes the original.
  await expect(studio(page)).toHaveAttribute('data-document-id', BAND_ID);
  expect(await downloadText(await click(page, exportButton(page)))).toBe(original);

  // A second copy gets another new id.
  const second = JSON.parse(await downloadText(await click(page, copyButton(page)))).id as string;
  expect(second).toMatch(UUID_V7);
  expect(second).not.toBe(copyId);

  // Opening the copy opens it under its own id.
  await openBuffer(page, 'copy.mhd.json', copyText);
  await expectReady(page);
  await expect(studio(page)).toHaveAttribute('data-document-id', copyId);
  await expect(trackNames(page)).toHaveText(BAND_TRACKS);
  expect(errors()).toEqual([]);
});

test('a MusicHub file that cannot be opened leaves the open score open, playable and downloadable', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openPath(page, BAND);
  const band = JSON.parse(await readFile(BAND, 'utf8')) as Record<string, unknown>;
  const big = testInfo.outputPath('too-large.mhd.json');
  await writeFile(big, `{${' '.repeat(50_000_000)}}`);
  const cases: { name: string; content: string | Buffer | null; message: string }[] = [
    {
      name: 'broken.mhd.json',
      content: '{"format":"musichub",',
      message: 'The file is not valid JSON.',
    },
    {
      name: 'latin1.mhd.json',
      content: Buffer.from([0x7b, 0x22, 0xe9, 0x22, 0x7d]),
      message: 'The file is not valid UTF-8 text.',
    },
    {
      name: 'newer.mhd.json',
      content: JSON.stringify({ ...band, schemaVersion: 2 }),
      message:
        'This document was created by a newer version of MusicHub. Update MusicHub to open it. The file is MusicHub document version 2; this version of MusicHub opens version 1.',
    },
    {
      name: 'invalid.mhd.json',
      content: JSON.stringify({ ...band, masterBars: [] }),
      message: 'The document is not a valid MusicHub document.',
    },
    {
      name: 'settings.json',
      content: '{"theme":"dark"}',
      message: 'This file is not a MusicHub document.',
    },
    {
      name: 'too-large.mhd.json',
      content: null,
      message: 'The file is larger than 50 MB and cannot be opened.',
    },
    // Owner decisions S-1, S-5, S-6 (2026-12-16).
    {
      name: 'duplicate.mhd.json',
      content: JSON.stringify(band).replace('{', '{"format":"other",'),
      message:
        'The file names the same field twice in one object, so it cannot be read unambiguously.',
    },
    {
      name: 'big-number.mhd.json',
      content: JSON.stringify(band).replace(/}$/, ',"extensions":{"acme.n":9007199254740993}}'),
      message: 'The document is not a valid MusicHub document.',
    },
    {
      name: 'deep.mhd.json',
      content: JSON.stringify(band).replace(
        /}$/,
        `,"extensions":{"acme.deep":${'['.repeat(600)}${']'.repeat(600)}}}`,
      ),
      message: 'The file is nested more than 512 levels deep and cannot be opened.',
    },
  ];
  for (const { name, content, message } of cases) {
    if (content === null) await page.getByLabel('Score file').setInputFiles(big);
    else await openBuffer(page, name, content);
    const error = page.getByTestId('viewer-error');
    await expect(error, name).toHaveText(`${message} ${KEPT}`, { timeout: 30_000 });
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(status(page)).toHaveAttribute('data-state', 'ready');
    await expect(status(page)).toHaveText('band-repeats.mhd.json is ready to play: 4 tracks.');
    await expect(studio(page)).toHaveAttribute('data-document-id', BAND_ID);
    await expect(trackNames(page)).toHaveText(BAND_TRACKS);
    await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  }
  // Still the same document in every download.
  expect(JSON.parse(await downloadText(await click(page, exportButton(page)))).id).toBe(BAND_ID);
  // A foreign file the importer refuses keeps the open score too.
  await openBuffer(page, 'broken.gp', 'not a score', 'application/octet-stream');
  await expect(page.getByTestId('viewer-error')).toHaveText(
    `The file could not be imported. ${KEPT}`,
  );
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(studio(page)).toHaveAttribute('data-document-id', BAND_ID);
  expect(errors()).toEqual([]);
});

test('without an open score, a refused MusicHub file is the danger Alert and nothing is ready', async ({
  page,
}) => {
  await openBuffer(page, 'settings.json', '{"theme":"dark"}');
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'This file is not a MusicHub document.',
  );
  await expect(status(page)).toHaveAttribute('data-state', 'failed');
  await expect(status(page)).toHaveText('No score is ready to play.');
  await expect(exportButton(page)).toBeDisabled();
  await expect(copyButton(page)).toBeDisabled();
  await openPath(page, BAND);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
});

test('a foreign score after an MHD document is imported as before, with a new document id', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openPath(page, BAND);
  await openPath(page, GUITAR_AND_PIANO);
  await expect(status(page)).toHaveText('guitar-and-piano.musicxml is ready to play: 2 tracks.');
  await expect(trackNames(page)).toHaveText(['Guitar', 'Piano']);
  const id = await studio(page).getAttribute('data-document-id');
  expect(id).toMatch(UUID_V7);
  expect(id).not.toBe(BAND_ID);
  // Its MusicHub file carries that id; the alphaTex export still works.
  const mhd = JSON.parse(await downloadText(await click(page, exportButton(page))));
  expect(mhd.id).toBe(id);
  expect(mhd.tracks.map((t: { name: string }) => t.name)).toEqual(['Guitar', 'Piano']);
  const tex = await click(page, page.getByRole('button', { name: 'Download alphaTex file' }));
  expect(tex.suggestedFilename()).toMatch(/\.atex$/);
  expect(errors()).toEqual([]);
});

test('one download at a time: a second click while writing is ignored', async ({ page }) => {
  await openPath(page, BAND);
  const before = (await requestedDownloads(page)).length;
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  // Both clicks in one task, before React re-renders the disabled state.
  await page.evaluate(() => {
    const exportMhd = document.querySelector<HTMLButtonElement>('[data-testid="export-mhd"]');
    const copy = document.querySelector<HTMLButtonElement>('[data-testid="save-copy"]');
    exportMhd?.click();
    exportMhd?.click();
    copy?.click();
  });
  await expect(page.getByTestId('export-result')).toHaveAttribute('data-variant', 'success');
  await expect(exportButton(page)).toBeEnabled();
  expect((await requestedDownloads(page)).slice(before)).toEqual([`${BAND_TITLE}.mhd.json`]);
});

test('keyboard: the MusicHub file controls are labelled, described and keep focus', async ({
  page,
  browserName,
}) => {
  await expect(exportButton(page)).toBeDisabled();
  await openPath(page, BAND);
  const group = page.getByRole('group', { name: 'MusicHub file' });
  await expect(group.getByRole('button')).toHaveText(['Download MusicHub file', 'Save as copy']);
  await expect(group).toHaveAccessibleDescription(
    /Save as copy downloads it with a new document id/,
  );
  // The existing download group is unchanged.
  await expect(
    page.getByRole('group', { name: 'Download the score' }).getByRole('button'),
  ).toHaveText(['Download Guitar Pro file', 'Download alphaTex file']);

  const alphaTex = page.getByRole('button', { name: 'Download alphaTex file' });
  if (browserName === 'webkit') {
    // WebKit's Tab skips buttons unless the system's keyboard navigation is on.
    await exportButton(page).focus();
  } else {
    await alphaTex.focus();
    await page.keyboard.press('Tab');
  }
  await expect(exportButton(page)).toBeFocused();
  const [first] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(first.suggestedFilename()).toMatch(/\.mhd\.json$/);
  await expect(exportButton(page)).toBeFocused();

  if (browserName === 'webkit') await copyButton(page).focus();
  else await page.keyboard.press('Tab');
  await expect(copyButton(page)).toBeFocused();
  const [second] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Space')]);
  expect(second.suggestedFilename()).toMatch(/\(copy\)\.mhd\.json$/);
  await expect(copyButton(page)).toBeFocused();
  await expect(page.getByTestId('export-result')).toHaveAttribute('data-variant', 'success');
});
