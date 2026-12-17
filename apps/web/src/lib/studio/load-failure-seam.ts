// Test seam for the player load in `/studio/local` (Playwright only; MUSIC_ENGINE.md §3.4b
// *Studio*). Compiled in only when the app is built with `NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1` (the
// Playwright build: root `pnpm test:e2e`, the CI e2e job); a production build contains neither the
// check nor the property name (`scripts/check-test-hooks.mjs`). In a test build it is inert unless
// the page sets `window.__MUSICHUB_TEST_LOADS__` (`addInitScript` or `page.evaluate`).
//
// Every load runs through the real controller first — the player really switches to the document.
// Then, for a document whose title is listed:
// - `gate[title]`: the result is held until the test resolves that promise (a slow load on
//   demand, for stale-completion tests without sleeps);
// - `fail[title]`: the result is reported as failed with that reason.
// A real player failure cannot be produced on demand in a browser (a real render failure can: the
// render-reliability spec corrupts what the page posts to alphaTab's render worker, without any
// hook here). The app installs no controls of its own: it only reads what the test provides.
import type {
  PlaybackController,
  PlaybackLoadFailure,
  PlaybackLoadResult,
} from '@musichub/music-engine';
import type { MhdDocument } from '@musichub/music-model';

export type TestLoadControls = {
  /** Document title → the failure reason reported after the real load. */
  fail?: Record<string, PlaybackLoadFailure>;
  /** Document title → a promise the result waits for after the real load. */
  gate?: Record<string, Promise<unknown>>;
};

declare global {
  interface Window {
    __MUSICHUB_TEST_LOADS__?: TestLoadControls;
  }
}

function controls(): TestLoadControls | undefined {
  // Build-time gate (the literal is inlined by Next.js, next.config.ts): a production build folds
  // this to `return undefined` and drops the window property and its name.
  if (process.env.NEXT_PUBLIC_MUSICHUB_TEST_HOOKS !== '1') return undefined;
  if (typeof window === 'undefined') return undefined;
  return window.__MUSICHUB_TEST_LOADS__;
}

/** `controller.load(document)`, then the test seam's gate and simulated failure, if any. */
export async function loadDocument(
  controller: Pick<PlaybackController, 'load'>,
  document: MhdDocument,
): Promise<PlaybackLoadResult> {
  const result = await controller.load(document);
  const seam = controls();
  if (!seam) return result;
  const title = document.meta.title;
  const gate = seam.gate?.[title];
  if (gate) await gate;
  const reason = seam.fail?.[title];
  if (!result.ok || !reason) return result;
  return {
    ok: false,
    reason,
    detail: 'Simulated by the test seam.',
    diagnostics: [],
    issues: [],
  };
}
