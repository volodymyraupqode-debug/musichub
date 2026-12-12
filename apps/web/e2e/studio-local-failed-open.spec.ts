import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { waitForScoreSettled } from './support/score-settled';

// A file that cannot be opened never replaces the open score (MUSIC_ENGINE.md §3.4b *Studio*;
// DESIGN_SYSTEM.md §6): the new file is read, imported or parsed and validated completely before
// anything is replaced, and on failure the score, its document id, the transport (paused position)
// and the session state (track visibility, mixer, speed, zoom, A–B loop) stay as they were; only the
// danger Alert reports the file. Regression tests for broken Guitar Pro and MusicXML files (and a
// file that is no score) after a valid score. Playwright Chromium, Firefox and WebKit only (WebKit
// is not Safari).
const TWO_PARTS = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);
const GP7_BAND = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/export/gp7/band.gp',
);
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
const clock = (page: Page) => page.getByTestId('clock-state');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Everything a failed open must leave as it was. */
async function snapshot(page: Page, track: string) {
  return {
    status: await status(page).textContent(),
    documentId: await page.locator('.studio-local').getAttribute('data-document-id'),
    tracks: await page.getByTestId('track-name').allTextContents(),
    summary: await page.getByTestId('tracks-summary').textContent(),
    trackShown: await page.getByRole('checkbox', { name: `Show ${track}` }).isChecked(),
    trackMute: await page
      .getByRole('group', { name: `${track} mixer` })
      .getByRole('button', { name: 'Muted' })
      .getAttribute('aria-pressed'),
    speed: await page.getByTestId('speed').inputValue(),
    zoom: await page.getByTestId('zoom-level').textContent(),
    loopA: await page.getByTestId('loop-a').inputValue(),
    loopB: await page.getByTestId('loop-b').inputValue(),
    loopMessage: await page.getByTestId('loop-message').textContent(),
    clockState: await clock(page).getAttribute('data-state'),
    clockMs: await clock(page).getAttribute('data-ms'),
    notes: await page.getByTestId('diagnostics').count(),
  };
}

const truncatedGp = () => {
  const bytes = readFileSync(GP7_BAND);
  return bytes.subarray(0, Math.floor(bytes.length / 2));
};
const brokenMusicXml = () =>
  Buffer.from(
    readFileSync(TWO_PARTS, 'utf8')
      .slice(0, 900)
      .replace(/<part-list>[\s\S]*$/, '<part-list><score-part id="P1">'),
  );

const CASES: { name: string; mimeType: string; content: () => Buffer }[] = [
  { name: 'broken.gp', mimeType: 'application/octet-stream', content: truncatedGp },
  {
    name: 'broken.musicxml',
    mimeType: 'application/vnd.recordare.musicxml+xml',
    content: brokenMusicXml,
  },
  { name: 'notes.txt', mimeType: 'text/plain', content: () => Buffer.from('not a score') },
];

test('a broken Guitar Pro, MusicXML or other file after a valid score leaves the score, transport and session state unchanged', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await page.getByLabel('Score file').setInputFiles(GP7_BAND);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await waitForScoreSettled(page);
  const names = await page.getByTestId('track-name').allTextContents();
  expect(names.length).toBeGreaterThan(1);
  const track = names[1] ?? '';

  // Session state: mixer, visibility, speed, zoom, loop; then play and pause somewhere.
  await page
    .getByRole('group', { name: `${track} mixer` })
    .getByRole('button', { name: 'Mute' })
    .click();
  await page.getByRole('checkbox', { name: `Show ${track}` }).uncheck();
  await page.getByTestId('zoom-in').click();
  // The score lasts 4 s: pause early, well before its end.
  await button(page, 'Play').click();
  await expect
    .poll(async () => Number(await clock(page).getAttribute('data-ms')), { timeout: 15_000 })
    .toBeGreaterThan(500);
  await button(page, 'Pause').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'paused');
  // The 4 Hz reader has written the paused position: two readings 300 ms apart agree.
  await expect
    .poll(async () => {
      const first = await clock(page).getAttribute('data-ms');
      await page.waitForTimeout(300);
      return first === (await clock(page).getAttribute('data-ms'));
    })
    .toBe(true);
  // Speed and the loop points (not turned on) are set after Pause.
  await page.getByTestId('speed').selectOption({ label: '50 %' });
  await expect(page.getByTestId('loop-a')).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId('loop-a').fill('1');
  await page.getByTestId('loop-b').fill('2');
  await expect(page.getByTestId('loop-message')).toHaveText(
    'Loop points set. Turn the loop on to repeat them.',
  );
  const before = await snapshot(page, track);
  expect(before.trackShown).toBe(false);
  expect(before.trackMute).toBe('true');
  expect(Number(before.clockMs)).toBeGreaterThan(0);

  for (const { name, mimeType, content } of CASES) {
    await page.getByLabel('Score file').setInputFiles({ name, mimeType, buffer: content() });
    const error = page.getByTestId('viewer-error');
    await expect(error, name).toHaveText(`The file could not be imported. ${KEPT}`, {
      timeout: 30_000,
    });
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(status(page)).toHaveAttribute('data-state', 'ready');
    expect(await snapshot(page, track), name).toEqual(before);
    await expect(button(page, 'Play')).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Download Guitar Pro file' })).toBeEnabled();
  }

  // The kept score still plays from where it was paused, with its session state.
  await button(page, 'Play').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 10_000 });
  await expect(clock(page)).toHaveAttribute('data-speed', '0.5');
  await button(page, 'Stop').click();

  // A valid file still replaces the score, as before, and clears the error.
  await page.getByLabel('Score file').setInputFiles(TWO_PARTS);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(page.getByTestId('track-name')).toHaveText(['Flute', 'Cello']);
  expect(errors()).toEqual([]);
});

test('without an open score a broken Guitar Pro or MusicXML file shows the failed state, as before', async ({
  page,
}) => {
  const errors = collectErrors(page);
  for (const { name, mimeType, content } of CASES.slice(0, 2)) {
    await page.goto('/studio/local');
    await page.getByLabel('Score file').setInputFiles({ name, mimeType, buffer: content() });
    await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
    await expect(page.getByTestId('viewer-error')).toHaveText('The file could not be imported.');
    await expect(button(page, 'Play')).toBeDisabled();
  }
  expect(errors()).toEqual([]);
});
