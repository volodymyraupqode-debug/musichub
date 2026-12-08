import { expect, type Page } from '@playwright/test';

/**
 * Playback that really runs, not only a pressed button. `/studio/local`'s clock is `waiting` from
 * Play until alphaTab reports played audio, and becomes `playing` only when the browser's audio
 * output renders (MUSIC_ENGINE.md §5.1). A browser without a working audio output stays
 * `waiting` forever: Playwright's Firefox on Linux without a sound server never starts an
 * AudioContext (the first Firefox CI run; the CI e2e job provides a PulseAudio null sink). So a
 * check that accepts `waiting` cannot tell started playback from silence; this one cannot pass
 * unless the clock runs, its position passes 0 and the beat cursor moves.
 */

/** The beat cursor's horizontal position on the screen. */
export function cursorX(page: Page): Promise<number> {
  return page.evaluate(
    () => document.querySelector('.at-cursor-beat')?.getBoundingClientRect().x ?? Number.NaN,
  );
}

/** After Play: the clock is `playing`, the position advances and the cursor leaves `startX`. */
export async function expectPlaybackAdvances(page: Page, startX: number): Promise<void> {
  const clock = page.getByTestId('clock-state');
  await expect(clock, 'the audio clock runs (alphaTab reports played audio)').toHaveAttribute(
    'data-state',
    'playing',
  );
  await expect
    .poll(async () => Number(await clock.getAttribute('data-ms')), {
      message: 'the playback position advances',
    })
    .toBeGreaterThan(0);
  await expect.poll(() => cursorX(page), { message: 'the beat cursor moves' }).not.toBe(startX);
}
