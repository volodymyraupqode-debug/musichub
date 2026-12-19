import path from 'node:path';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { loopWholeScore } from './support/endless-playback';

// The status line after loads and transport changes (F-2, docs/audits/2026-12-17-phase1-release-
// candidate-validation.md §11.3; `trackerPoll` in src/lib/studio-status.ts). A newly committed score
// says it is ready to play until Play is pressed on it; a Stop pressed just before a replacement (or
// the load's own stop of the player) reaches the clock only after the new score is committed in
// Firefox, and was shown as "Stopped <new file>." (3 of 18 loads before the fix). Playwright
// Chromium, Firefox and WebKit on the test build (WebKit is not Safari).
const REPO = path.resolve(import.meta.dirname, '../../..');
const MX = path.join(REPO, 'packages/music-engine/fixtures/import/musicxml');
const MHD = path.join(REPO, 'packages/music-model/fixtures/v1');
const FILES = [
  {
    file: path.join(MHD, 'band-repeats.mhd.json'),
    ready: 'band-repeats.mhd.json is ready to play: 4 tracks.',
  },
  {
    file: path.join(MX, 'mx09-multiple-parts.musicxml'),
    ready: 'mx09-multiple-parts.musicxml is ready to play: 2 tracks.',
  },
  {
    file: path.join(MHD, 'piano-grand-staff.mhd.json'),
    ready: 'piano-grand-staff.mhd.json is ready to play: 1 track.',
  },
] as const;

const status = (page: Page) => page.getByTestId('viewer-status');
const clock = (page: Page) => page.getByTestId('clock-state');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Resolves after `count` animation frames. */
async function frames(page: Page, count: number) {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    count,
  );
}

/**
 * The status line once the clock has settled at `stopped`: the timer that writes the clock's
 * `data-state` also hands its settled state to React, so after the attribute reads `stopped` and
 * React has rendered (two frames), a late Stop would already show.
 */
async function settledStatus(page: Page) {
  await expect(clock(page)).toHaveAttribute('data-state', 'stopped');
  await frames(page, 2);
  return status(page).textContent();
}

async function open(page: Page, file: string) {
  await page.getByLabel('Score file').setInputFiles(file);
}

test('initial load: ready to play; Play, Pause and Stop are shown after Play', async ({ page }) => {
  await page.goto('/studio/local');
  await open(page, path.join(MX, 'mx09-multiple-parts.musicxml'));
  await expect(status(page)).toHaveText(
    'mx09-multiple-parts.musicxml is ready to play: 2 tracks.',
    {
      timeout: 30_000,
    },
  );
  expect(await settledStatus(page)).toBe(
    'mx09-multiple-parts.musicxml is ready to play: 2 tracks.',
  );
  await loopWholeScore(page, 1);
  await button(page, 'Play').click();
  await expect(status(page)).toHaveText('Playing mx09-multiple-parts.musicxml.');
  await button(page, 'Pause').click();
  await expect(status(page)).toHaveText('Paused mx09-multiple-parts.musicxml.');
  await button(page, 'Stop').click();
  await expect(status(page)).toHaveText('Stopped mx09-multiple-parts.musicxml.');
});

test('repeated replacements right after Stop: every new score is ready to play, never "Stopped"', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/studio/local');
  await open(page, path.join(MX, 'mx11-percussion.musicxml'));
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  for (let i = 0; i < 6; i += 1) {
    const { file, ready } = FILES[i % FILES.length] ?? FILES[0];
    await button(page, 'Play').click();
    await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
    await button(page, 'Stop').click();
    // No wait for the Stop to reach the clock: the next file is opened at once (the F-2 trace).
    await open(page, file);
    await expect(status(page)).toHaveText(ready, { timeout: 30_000 });
    expect(await settledStatus(page), `load ${i + 1}`).toBe(ready);
  }
});

test('a replacement while playing: the new score is ready to play', async ({ page }) => {
  await page.goto('/studio/local');
  await open(page, path.join(MX, 'mx09-multiple-parts.musicxml'));
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await loopWholeScore(page, 1);
  await button(page, 'Play').click();
  await expect(status(page)).toHaveText('Playing mx09-multiple-parts.musicxml.');
  const { file, ready } = FILES[2];
  await open(page, file);
  await expect(status(page)).toHaveText(ready, { timeout: 30_000 });
  expect(await settledStatus(page)).toBe(ready);
});

test('a failed import keeps the open score and its status', async ({ page }) => {
  await page.goto('/studio/local');
  await open(page, path.join(MX, 'mx09-multiple-parts.musicxml'));
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await loopWholeScore(page, 1);
  await button(page, 'Play').click();
  await expect(status(page)).toHaveText('Playing mx09-multiple-parts.musicxml.');
  await button(page, 'Stop').click();
  await expect(status(page)).toHaveText('Stopped mx09-multiple-parts.musicxml.');
  await page.getByLabel('Score file').setInputFiles({
    name: 'broken.gp',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a score'),
  });
  await expect(page.getByTestId('viewer-error')).toContainText('The open score was not changed.');
  // The open score was not replaced: its own transport state stays shown.
  expect(await settledStatus(page)).toBe('Stopped mx09-multiple-parts.musicxml.');
});

test('a failed replacement restores the previous score, which is ready to play', async ({
  page,
}) => {
  const failing = JSON.parse(readFileSync(path.join(MHD, 'band-repeats.mhd.json'), 'utf8')) as {
    meta: { title: string };
  };
  await page.addInitScript((title) => {
    (window as unknown as Record<string, unknown>)['__MUSICHUB_TEST_LOADS__'] = {
      fail: { [title]: 'render-failed' },
    };
  }, failing.meta.title);
  await page.goto('/studio/local');
  await open(page, path.join(MHD, 'guitar-basic.mhd.json'));
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await button(page, 'Play').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await button(page, 'Stop').click();
  await open(page, path.join(MHD, 'band-repeats.mhd.json'));
  await expect(page.getByTestId('viewer-error')).toContainText('The previous score was restored.', {
    timeout: 30_000,
  });
  await expect(status(page)).toHaveText('guitar-basic.mhd.json is ready to play: 1 track.');
  expect(await settledStatus(page)).toBe('guitar-basic.mhd.json is ready to play: 1 track.');
});

test('a stale completion: two files opened at once after Stop; the last one is shown ready', async ({
  page,
}) => {
  await page.goto('/studio/local');
  await open(page, path.join(MX, 'mx11-percussion.musicxml'));
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await button(page, 'Play').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await button(page, 'Stop').click();
  await open(page, FILES[0].file);
  await open(page, FILES[1].file);
  await expect(status(page)).toHaveText(FILES[1].ready, { timeout: 30_000 });
  expect(await settledStatus(page)).toBe(FILES[1].ready);
});
