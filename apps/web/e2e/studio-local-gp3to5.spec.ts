import path from 'node:path';
import { expect, test } from '@playwright/test';
import { loopWholeScore } from './support/endless-playback';

// Guitar Pro 3, 4 and 5 files in `/studio/local` (MUSIC_ENGINE.md §4.2). alphaTab repeats the header
// tempo of these formats on bar 1, which made every such file fail to import until 2026-12-24. The
// fixtures are our own (packages/music-engine/fixtures/import/SOURCES.md), not written by Guitar Pro;
// Playwright Chromium, Firefox and WebKit (WebKit is not Safari), nothing is listened to.
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/guitar-pro',
);

for (const file of ['two-tracks.gp3', 'two-tracks.gp4', 'two-tracks.gp5']) {
  test(`${file}: opens, is drawn and plays`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto('/studio/local');
    await page.getByLabel('Score file').setInputFiles(path.join(FIXTURES, file));
    await expect(page.getByTestId('viewer-status')).toHaveText(
      `${file} is ready to play: 2 tracks.`,
      { timeout: 30_000 },
    );
    await expect(page.getByTestId('viewer-error')).toHaveCount(0);
    await expect(page.getByTestId('track-name')).toHaveText(['Guitar', 'Bass']);
    await expect
      .poll(() => page.getByTestId('score').locator('svg path, svg text').count())
      .toBeGreaterThan(10);

    await loopWholeScore(page, 4);
    const clock = page.getByTestId('clock-state');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(clock).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
    await expect
      .poll(async () => Number(await clock.getAttribute('data-ms')), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(clock).toHaveAttribute('data-state', 'stopped');
    expect(errors).toEqual([]);
  });
}
