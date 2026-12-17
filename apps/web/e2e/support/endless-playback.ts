import { expect, type Page } from '@playwright/test';

/**
 * Turns on the Studio's A–B loop over the whole score (bars 1 to `bars`), so playback cannot end by
 * itself while a test is still about to press Pause or Stop.
 *
 * Why: the end of the score stops alphaTab's player, and the clock then correctly reads `stopped`
 * at the start (MUSIC_ENGINE.md §5). The short fixtures last 2–4 s; under parallel load the gap
 * between a test's Play and its next control could exceed that, so the test pressed Pause on a
 * score that had already ended (traced 2026-12-16: Playing, audio positions, then alphaTab's own
 * stop before the Pause; docs/audits/2026-12-16-phase1-closure-decision-package.md §2). With the
 * loop on, the transport the test drives is always running — no waiting, no timing assumption.
 */
export async function loopWholeScore(page: Page, bars: number): Promise<void> {
  // The loop controls need the bar navigation, built right after the score is ready.
  await expect(page.getByTestId('loop-a')).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId('loop-a').fill('1');
  await page.getByTestId('loop-b').fill(String(bars));
  await page.getByTestId('loop-enabled').check();
  await expect(page.getByTestId('loop-message')).toHaveText(
    `Looping from Bar 1 to the end of Bar ${bars}.`,
  );
}
