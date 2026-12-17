import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cursorX, expectPlaybackAdvances } from './support/playback-progress';
import { loopWholeScore } from './support/endless-playback';
import { waitForScoreSettled } from './support/score-settled';

// `/studio/local` (owner decision O5) against a production build: import a MusicXML fixture,
// render every track with alphaTab, load it into the PlaybackController and drive the transport.
// Evidence of automated runs in Playwright's Chromium, Firefox and WebKit only: not Google Chrome,
// a Firefox release or Safari, and no audible output is checked (the clock follows alphaTab's
// player events, not the speakers).
const FIXTURE = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);

const LONG_FIXTURE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');

/** Well below one beat (500 ms at the fixture's 120 bpm). */
const STOP_TOLERANCE_MS = 50;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test('imports, renders and plays a local MusicXML file', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await expect(page).toHaveTitle('Local file — MusicHub');
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'idle');

  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);

  // Every track: listed from the document and drawn by alphaTab (track names in the SVG).
  await expect(page.getByTestId('tracks').getByTestId('track-name')).toHaveText(['Flute', 'Cello']);
  const score = page.getByTestId('score');
  await expect(score.locator('svg').first()).toBeVisible({ timeout: 30_000 });
  await expect(score.locator('svg text', { hasText: /^Flute$/ })).toHaveCount(1);
  await expect(score.locator('svg text', { hasText: /^Cello$/ })).toHaveCount(1);

  const clock = page.getByTestId('clock-state');
  await expect(clock).toHaveAttribute('data-state', 'stopped');
  await waitForScoreSettled(page);
  // The fixture lasts 2 s: loop it, so it cannot end before Pause under load (support helper).
  await loopWholeScore(page, 1);

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(clock).toHaveAttribute('data-state', /^(waiting|playing)$/);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(clock).toHaveAttribute('data-state', 'paused');

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(clock).toHaveAttribute('data-state', /^(waiting|playing)$/);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(clock).toHaveAttribute('data-state', 'stopped');
  // Stop resets the position to the start. alphaTab 1.9.0 then still reports the samples of one
  // output buffer as played (observed: about 10.7 ms in Chromium, 512 samples at 48 kHz), and the
  // clock follows its player (MUSIC_ENGINE.md §5.1), so the reading is near 0, not exactly 0.
  await expect
    .poll(async () => Number(await clock.getAttribute('data-ms')))
    .toBeLessThan(STOP_TOLERANCE_MS);

  expect(errors).toEqual([]);
});

test('Play really plays: the audio clock runs and the cursor moves; Pause holds, Play resumes, Stop resets', async ({
  page,
}) => {
  // A 24 s score (12 bars at 120 bpm), so playback cannot end before the checks (mx09 lasts 2 s).
  // Regression for the first Firefox CI run: Play was accepted but no audio ever ran (no sound
  // server on Linux), the clock stayed `waiting` and a `waiting|playing` check could not see it.
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(LONG_FIXTURE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  const clock = page.getByTestId('clock-state');
  await waitForScoreSettled(page);

  await page.getByRole('button', { name: 'Play' }).click();
  await expectPlaybackAdvances(page, await cursorX(page));
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(clock).toHaveAttribute('data-state', 'paused');
  const pausedAt = Number(await clock.getAttribute('data-ms'));
  const pausedX = await cursorX(page);
  await expect.poll(async () => Number(await clock.getAttribute('data-ms'))).toBe(pausedAt);

  await page.getByRole('button', { name: 'Play' }).click();
  await expectPlaybackAdvances(page, pausedX);
  await expect
    .poll(async () => Number(await clock.getAttribute('data-ms')))
    .toBeGreaterThan(pausedAt);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(clock).toHaveAttribute('data-state', 'stopped');
  await expect
    .poll(async () => Number(await clock.getAttribute('data-ms')))
    .toBeLessThan(STOP_TOLERANCE_MS);
  expect(errors).toEqual([]);
});

test('reports a file that is not a score', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a score'),
  });
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'failed');
  await expect(page.getByTestId('viewer-error')).toHaveText('The file could not be imported.');
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled();
  // alphaTab's own importer logs the failed parse (its ScoreLoader) before importScore reports it;
  // nothing else may appear.
  expect(
    errors.filter((error) => !error.includes('[AlphaTab][ScoreLoader] Score import failed')),
  ).toEqual([]);
});
