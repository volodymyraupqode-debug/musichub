import type { Page } from '@playwright/test';

/**
 * Waits until the page has settled after a score became ready in `/studio/local`, before a test
 * clicks a control.
 *
 * Why: alphaTab 1.9.0 places its beat cursor shortly before or after the viewer reports "ready",
 * and its default scroll handler then smooth-scrolled the page to the cursor (about 50 px). A press
 * during a smooth scroll lands on one element and the release on another, so the click goes to
 * their common ancestor (observed in Playwright WebKit). The production fix is music-engine's
 * `LoadStableScrollHandler`: loading no longer scrolls the page
 * (apps/web/e2e/studio-local-scroll.spec.ts checks that without this helper). This helper stays as
 * test synchronization for tests that need the score fully placed (cursor placed, page at rest)
 * before they interact.
 *
 * The wait uses observable conditions only: the beat cursor has been placed (its box is taller than
 * alphaTab's 1 px placeholder; the scroll starts in the same task), then the scroll position has not
 * changed for `frames` consecutive animation frames.
 */
export async function waitForScoreSettled(page: Page, frames = 10): Promise<void> {
  await page.waitForFunction(() => {
    const cursor = document.querySelector('.at-cursor-beat');
    return cursor !== null && cursor.getBoundingClientRect().height > 2;
  });
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let last = window.scrollY;
        let still = 0;
        const tick = () => {
          if (window.scrollY === last) {
            still += 1;
            if (still >= count) {
              resolve();
              return;
            }
          } else {
            still = 0;
            last = window.scrollY;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    frames,
  );
}
