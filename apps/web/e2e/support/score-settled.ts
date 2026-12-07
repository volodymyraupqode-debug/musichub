import type { Page } from '@playwright/test';

/**
 * Waits until the page has settled after a score became ready in `/studio/local`, before a test
 * clicks a control.
 *
 * Why: when alphaTab 1.9.0 first places its beat cursor after a load, its default scroll handler
 * scrolls the page to the cursor with a smooth `scrollTo` (about 50 px in these tests). That can
 * happen shortly before or after the viewer reports "ready". A pointer press during the smooth
 * scroll lands on one element and the release on another, so the browser sends the click to their
 * common ancestor and the intended button never receives it (observed in Playwright WebKit:
 * `mousedown` on the button, `mouseup`/`click` on the surrounding section).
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
