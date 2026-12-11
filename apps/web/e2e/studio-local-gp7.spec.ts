import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cursorX, expectPlaybackAdvances } from './support/playback-progress';
import { waitForScoreSettled } from './support/score-settled';

// `/studio/local` with Guitar Pro 7 files (MUSIC_ENGINE.md §4.1a, §4.4; ADR-0002 A44–A49). The
// files are MusicHub's own committed GP7 export fixtures (`packages/music-engine/fixtures/export/
// gp7/`, written by `exportGp7`, own work): alphaTab wrote them and alphaTab reads them here, so
// this is browser evidence for the GP7 import path, not evidence that Guitar Pro opens them.
// Automated runs in Playwright's Chromium, Firefox and WebKit only: not Google Chrome, a Firefox
// release or Safari, nothing listened to.
const GP7 = (name: string) =>
  path.resolve(
    import.meta.dirname,
    `../../../packages/music-engine/fixtures/export/gp7/${name}.gp`,
  );

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function open(page: Page, file: string) {
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(file);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(page.getByTestId('score').locator('svg').first()).toBeVisible({ timeout: 30_000 });
}

test('imports, renders and plays a Guitar Pro 7 file with guitar, bass and drums', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page, GP7('band'));
  await expect(page.getByTestId('tracks').getByTestId('track-name')).toHaveText([
    'Guitar',
    'Bass',
    'Drums',
  ]);
  const score = page.getByTestId('score');
  // alphaTab draws a tuning legend for the stringed tracks ("Guitar" over "Guitar Standard
  // Tuning", the tunings read back from the file) and each track's name at its system.
  await expect(score.locator('svg text', { hasText: /^Guitar Standard Tuning$/ })).toHaveCount(1);
  await expect(score.locator('svg text', { hasText: /^Bass Standard Tuning$/ })).toHaveCount(1);
  await expect(score.locator('svg text', { hasText: /^Guitar$/ })).toHaveCount(2);
  await expect(score.locator('svg text', { hasText: /^Bass$/ })).toHaveCount(2);
  await expect(score.locator('svg text', { hasText: /^Drums$/ })).toHaveCount(1);

  const clock = page.getByTestId('clock-state');
  await waitForScoreSettled(page);
  const start = await cursorX(page);
  await page.getByRole('button', { name: 'Play' }).click();
  await expectPlaybackAdvances(page, start);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(clock).toHaveAttribute('data-state', 'stopped');
  expect(errors).toEqual([]);
});

test('draws the left-hand fingers of a Guitar Pro 7 file (A49: 1–4 and the thumb)', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page, GP7('synthetic-fingering'));
  // SMuFL fingering glyphs alphaTab 1.9.0 draws for a guitar's left hand: U+ED11–U+ED14 for the
  // fingers 1–4 (index … little) and U+ED18 for the thumb; finger 0 is not in the file (A49).
  // alphaTab paints after "ready": wait until the score has settled and the first fingering glyph
  // is painted (as the attribution spec waits for its mark), then check the exact counts once.
  const glyphText = () =>
    page
      .getByTestId('score')
      .locator('svg text')
      .evaluateAll((nodes) => nodes.map((node) => node.textContent ?? '').join(''));
  await waitForScoreSettled(page);
  await expect
    .poll(async () => (await glyphText()).includes('\u{ed11}'), { timeout: 30_000 })
    .toBe(true);
  const glyphs = await glyphText();
  const count = (codePoint: number) =>
    [...glyphs].filter((char) => char.codePointAt(0) === codePoint).length;
  expect([0xed11, 0xed12, 0xed13, 0xed14, 0xed18].map(count)).toEqual([1, 1, 1, 1, 1]);
  expect(count(0xed10)).toBe(0); // the "0" (open string) glyph: not written to GP7
  expect(errors).toEqual([]);
});

test('reports a truncated Guitar Pro file', async ({ page }) => {
  const errors = collectErrors(page);
  const { readFileSync } = await import('node:fs');
  const bytes = readFileSync(GP7('band'));
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles({
    name: 'broken.gp',
    mimeType: 'application/octet-stream',
    buffer: bytes.subarray(0, Math.floor(bytes.length / 2)),
  });
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'failed', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('viewer-error')).toHaveText('The file could not be imported.');
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled();
  expect(
    errors.filter((error) => !error.includes('[AlphaTab][ScoreLoader] Score import failed')),
  ).toEqual([]);
});
