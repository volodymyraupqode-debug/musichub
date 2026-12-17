import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectDownloadFilename, recordRequestedDownloads } from './support/download-filename';

// Page scrolling of `/studio/local` (MUSIC_ENGINE.md §5 *Browser playback*): loading a score must
// not scroll the page (alphaTab 1.9.0's default handler smooth-scrolled it by about 50 px to the
// newly placed cursor, so a click right after loading could miss its target), while playback still
// follows the cursor and manual scrolling stays the user's. Against the production build;
// Playwright Chromium, Firefox and WebKit (WebKit is not Safari; the Firefox run found the
// post-load scroll race fixed in `LoadStableScrollHandler.forceScrollTo`). The contract: opening,
// loading, rendering or replacing a score never scrolls the page; Play brings the first system into
// view only if it is out of the window then; following, pause and manual scrolling are unchanged.
// Tests that depend on where the first system is size the window from the measured layout. These tests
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

test('Play does not move the page when the first system is in the window, although the render saw it below the window', async ({
  page,
}) => {
  // The Studio shows a hint above the score until the score is ready; alphaTab renders (and the
  // scroll handler judges the first system) before that, so the system is drawn lower than where it
  // is when the user presses Play. Here the window is sized so that the first system is below it
  // while the hint is shown and partly in it once the score is ready (CI failure of 2026-12-17:
  // WebKit scrolled the page by 466 px at Play). Play must judge the window as it is then.
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.addInitScript(() => {
    const w = window as unknown as { loadingTop: number | null };
    w.loadingTop = null;
    new MutationObserver(() => {
      const status = document.querySelector('[data-testid=viewer-status]');
      const score = document.querySelector('[data-testid=score]');
      if (w.loadingTop === null && status?.getAttribute('data-state') === 'loading' && score) {
        w.loadingTop = score.getBoundingClientRect().top + window.scrollY;
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
  });
  await open(page, LONG);
  await cursorPlaced(page);
  const geometry = await page.evaluate(() => {
    const score = document.querySelector('[data-testid=score]');
    const system = document.querySelector('.at-cursor-bar');
    return {
      loadingTop: (window as unknown as { loadingTop: number | null }).loadingTop,
      readyTop: score?.getBoundingClientRect().top ?? null,
      system: system?.getBoundingClientRect().top ?? null,
      scrollY: window.scrollY,
    };
  });
  expect(geometry.scrollY).toBe(0);
  if (geometry.loadingTop === null) throw new Error('the loading state was not observed');
  if (geometry.readyTop === null || geometry.system === null) throw new Error('not rendered');
  const shift = geometry.loadingTop - geometry.readyTop;
  expect(shift, 'the layout above the score changes when the score becomes ready').toBeGreaterThan(
    1,
  );
  // Below the window while loading (system + shift ≥ height), partly in it once ready.
  const height = Math.round(geometry.system + Math.min(shift / 2, 15));
  await page.setViewportSize({ width: 1280, height });
  await open(page, LONG);
  await cursorPlaced(page);
  await scrollSettled(page);
  const before = await scrollY(page);
  const systemInWindow = await page.evaluate(() => {
    const r = document.querySelector('.at-cursor-bar')?.getBoundingClientRect();
    return r !== undefined && r.top < window.innerHeight && r.bottom > 0;
  });
  expect(systemInWindow).toBe(true);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('clock-state')).toHaveAttribute('data-state', 'playing');
  await frames(page, 20);
  expect(await scrollY(page)).toBe(before);
  // Following is unchanged: the page moves when the cursor reaches the next system.
  await expect.poll(() => scrollY(page), { timeout: 20_000 }).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});

/**
 * Loads LONG at 1280 × 600 and measures the first system's top at ready and how far the layout above
 * the score moves when the score becomes ready (the transport hint goes away).
 */
async function firstSystemGeometry(page: Page) {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.addInitScript(() => {
    const w = window as unknown as { loadingTop: number | null };
    w.loadingTop = null;
    new MutationObserver(() => {
      const status = document.querySelector('[data-testid=viewer-status]');
      const score = document.querySelector('[data-testid=score]');
      if (w.loadingTop === null && status?.getAttribute('data-state') === 'loading' && score) {
        w.loadingTop = score.getBoundingClientRect().top + window.scrollY;
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
  });
  await open(page, LONG);
  await cursorPlaced(page);
  const g = await page.evaluate(() => {
    const score = document.querySelector('[data-testid=score]');
    const system = document.querySelector('.at-cursor-bar');
    return {
      loadingTop: (window as unknown as { loadingTop: number | null }).loadingTop,
      readyTop: score?.getBoundingClientRect().top ?? null,
      system: system?.getBoundingClientRect().top ?? null,
    };
  });
  if (g.loadingTop === null || g.readyTop === null || g.system === null) {
    throw new Error('the load was not observed');
  }
  return { system: g.system, shift: g.loadingTop - g.readyTop };
}

/** Opens a file in the open Studio (a replacement: no navigation) and waits until it is ready. */
async function replace(page: Page, file: string) {
  await page.getByLabel('Score file').setInputFiles(file);
  await expect(page.getByTestId('viewer-status')).toHaveText(
    new RegExp(`^${path.basename(file).replace('.', '\\.')} is ready to play`),
    { timeout: 30_000 },
  );
}

const cursorSystemInWindow = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('.at-cursor-bar')?.getBoundingClientRect();
    return r !== undefined && r.top < window.innerHeight && r.bottom > 0;
  });

// Loading never scrolls the page (MUSIC_ENGINE.md §5 *Page scrolling*): Firefox's post-load
// scrollToCursor used to scroll by ≈ 500 px when the first system was at or below the bottom of the
// window under the loading layout. Window heights come from the measured layout: "borderline" puts
// the first system below the window while the hint is shown and in it once ready; "below" keeps it
// below the window when ready too. Every scroll of the document is recorded from the first script.
for (const placement of ['borderline', 'below'] as const) {
  test(`loading never scrolls the page (first system ${placement}): open, ready, replace; Play shows the system`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const g = await firstSystemGeometry(page);
    expect(
      g.shift,
      'the layout above the score changes when the score becomes ready',
    ).toBeGreaterThan(1);
    const height = Math.round(
      placement === 'borderline' ? g.system + Math.min(g.shift / 2, 15) : g.system - 60,
    );
    await page.setViewportSize({ width: 1280, height });
    await recordScrolls(page);

    // Opening: no scroll while loading, at ready, or after it (alphaTab's post-load calls).
    await open(page, LONG);
    await cursorPlaced(page);
    await frames(page, 30);
    expect(await scrollY(page)).toBe(0);
    expect(await scrolls(page)).toBe(0);
    expect(await cursorSystemInWindow(page)).toBe(placement === 'borderline');

    // Replacing the score, twice: still no scroll.
    await replace(page, SHORT);
    await cursorPlaced(page);
    await frames(page, 30);
    await replace(page, LONG);
    await cursorPlaced(page);
    await frames(page, 30);
    expect(await scrollY(page)).toBe(0);
    expect(await scrolls(page)).toBe(0);

    // Play: a system in the window stays where it is; one below the window is brought into view.
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByTestId('clock-state')).toHaveAttribute('data-state', 'playing');
    if (placement === 'borderline') {
      await frames(page, 20);
      expect(await scrollY(page)).toBe(0);
    } else {
      await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
      await scrollSettled(page);
      expect(await cursorSystemInWindow(page)).toBe(true);
    }
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
  });
}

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
