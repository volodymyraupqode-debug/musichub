import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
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
  await expect(page.getByTestId('tracks').getByRole('listitem')).toHaveText(['Flute', 'Cello']);
  const score = page.getByTestId('score');
  await expect(score.locator('svg').first()).toBeVisible({ timeout: 30_000 });
  await expect(score.locator('svg text', { hasText: /^Flute$/ })).toHaveCount(1);
  await expect(score.locator('svg text', { hasText: /^Cello$/ })).toHaveCount(1);

  const clock = page.getByTestId('clock-state');
  await expect(clock).toHaveAttribute('data-state', 'stopped');
  await waitForScoreSettled(page);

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
