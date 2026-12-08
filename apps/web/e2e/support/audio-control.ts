import type { Page } from '@playwright/test';

/**
 * A controlled audio failure for e2e tests. Until `allowAudio`, every AudioContext the page creates
 * is held suspended and its `resume()` never settles: what Playwright's Firefox on Linux without a
 * sound server does (MUSIC_ENGINE.md §5 *Audio start*). `allowAudio` removes the condition: the next
 * `resume()` (alphaTab calls it on Play) runs the context normally. Call before `page.goto`.
 */
export async function blockAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const flags = window as unknown as { audioAllowed: boolean };
    flags.audioAllowed = false;
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (!flags.audioAllowed) void super.suspend();
      }
      override resume(): Promise<void> {
        return flags.audioAllowed ? super.resume() : new Promise<void>(() => {});
      }
    };
  });
}

/** Lifts the block of `blockAudio`. */
export async function allowAudio(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { audioAllowed: boolean }).audioAllowed = true;
  });
}
