import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectDownloadFilename, recordRequestedDownloads } from './support/download-filename';

// Page scrolling of `/studio/local` (MUSIC_ENGINE.md §5 *Browser playback*): loading a score must
// not scroll the page (alphaTab 1.9.0's default handler smooth-scrolled it by about 50 px to the
// newly placed cursor, so a click right after loading could miss its target), while playback still
// follows the cursor and manual scrolling stays the user's. Against the production build;
// Playwright Chromium, Firefox and WebKit (WebKit is not Safari; the Firefox run found the
// post-load scroll race fixed in `LoadStableScrollHandler.forceScrollTo`). These tests
// deliberately do not use waitForScoreSettled before clicking: the controls must work as soon as
// the score is ready.
const SHORT = path.resolve(import.meta.dirname, 'fixtures/guitar-and-piano.musicxml');
// 12 bars at 120 bpm (24 s): several systems, so playback has somewhere to follow.
const LONG = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');

/** Counts every scroll of the document from the first script on. */
async function recordScrolls(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { scrolls: number[] };
    w.scrolls = [];
    window.addEventListener('scroll', () => w.scrolls.push(window.scrollY), { passive: true });
  });
}

const scrolls = (page: Page) =>
  page.evaluate(() => (window as unknown as { scrolls: number[] }).scrolls.length);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

async function open(page: Page, file: string) {
  await page.goto('/studio/local');
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'idle');
  await page.getByLabel('Score file').setInputFiles(file);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
}

/** alphaTab has placed its beat cursor (taller than its 1 px placeholder): the moment it scrolled before. */
async function cursorPlaced(page: Page) {
  await page.waitForFunction(() => {
    const cursor = document.querySelector('.at-cursor-beat');
    return cursor !== null && cursor.getBoundingClientRect().height > 2;
  });
}

/** Resolves after `count` animation frames (a smooth scroll advances every frame). */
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

/** The document's scroll position is unchanged for 10 consecutive frames. */
async function scrollSettled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = window.scrollY;
        let still = 0;
        const tick = () => {
          if (window.scrollY === last) still += 1;
          else {
            still = 0;
            last = window.scrollY;
          }
          if (still >= 10) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

test('loading a score does not scroll the page; the cursor is placed on the first beat', async ({
  page,
}) => {
  await recordScrolls(page);
  await open(page, SHORT);
  await cursorPlaced(page);
  await frames(page, 20);
  expect(await scrollY(page)).toBe(0);
  expect(await scrolls(page)).toBe(0);

  // The beat cursor is inside the score, at the first bar.
  const [cursor, score] = await Promise.all([
    page.locator('.at-cursor-beat').boundingBox(),
    page.getByTestId('score').boundingBox(),
  ]);
  if (!cursor || !score) throw new Error('not rendered');
  expect(cursor.y).toBeGreaterThanOrEqual(score.y);
  expect(cursor.x).toBeGreaterThanOrEqual(score.x);
  expect(cursor.x).toBeLessThan(score.x + score.width / 2);
});

test('the controls work as soon as the score is ready (no settling wait)', async ({
  page,
  browserName,
}) => {
  await recordRequestedDownloads(page);
  await open(page, SHORT);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Guitar Pro file' }).click(),
  ]);
  await expectDownloadFilename(page, download, browserName, 'Guitar and piano.gp');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('clock-state')).toHaveAttribute(
    'data-state',
    /^(waiting|playing)$/,
  );
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByTestId('clock-state')).toHaveAttribute('data-state', 'stopped');
});

test('playback follows the cursor; pausing with the cursor in view does not move the page', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 600 });
  await open(page, LONG);
  await cursorPlaced(page);
  expect(await scrollY(page)).toBe(0);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // Play does not move the page while the first system is shown; when the cursor reaches the next
  // system (about 8 s into the 24 s score), the page follows it (alphaTab's continuous rule).
  await frames(page, 20);
  expect(await scrollY(page)).toBe(0);
  await expect.poll(() => scrollY(page), { timeout: 20_000 }).toBeGreaterThan(0);
  const cursorInView = () =>
    page.evaluate(() => {
      const r = document.querySelector('.at-cursor-beat')?.getBoundingClientRect();
      return r !== undefined && r.top >= 0 && r.top < window.innerHeight;
    });
  await expect.poll(cursorInView).toBe(true);
  // The follow scroll is smooth; Pause is clicked once it has finished (a click during any smooth
  // page scroll can miss, see the limitation in MUSIC_ENGINE.md §5).
  await scrollSettled(page);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByTestId('clock-state')).toHaveAttribute('data-state', 'paused');
  const atPause = await scrollY(page);
  await frames(page, 20);
  expect(await scrollY(page)).toBe(atPause);
  expect(await cursorInView()).toBe(true);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('manual scrolling stays where the user put it after loading', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await open(page, LONG);
  await cursorPlaced(page);
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
  await frames(page, 10);
  const scrolled = await scrollY(page);
  await frames(page, 20);
  expect(await scrollY(page)).toBe(scrolled);
  await page.mouse.wheel(0, -2000);
  await expect.poll(() => scrollY(page)).toBe(0);
});
