// Test seam for a failed player load in `/studio/local` (Playwright only; MUSIC_ENGINE.md §3.4b
// *Studio*). Inert unless the page sets `window.__MUSICHUB_TEST_LOAD_FAILURE__` before the app runs
// (`addInitScript`), as the S3 benchmark does with `__MUSICHUB_PERF__`. When set, a load of a
// document whose title matches runs normally through the real controller — the player really
// switches to the new score — and is then reported as failed with the given reason, so the
// Studio's rollback (a real reload of the previous document) is exercised deterministically. A
// real render or player failure cannot be produced on demand in a browser.
import type {
  PlaybackController,
  PlaybackLoadFailure,
  PlaybackLoadResult,
} from '@musichub/music-engine';
import type { MhdDocument } from '@musichub/music-model';

export type SimulatedLoadFailure = { title: string; reason: PlaybackLoadFailure };

declare global {
  interface Window {
    __MUSICHUB_TEST_LOAD_FAILURE__?: SimulatedLoadFailure;
  }
}

function simulated(document: MhdDocument): SimulatedLoadFailure | undefined {
  if (typeof window === 'undefined') return undefined;
  const seam = window.__MUSICHUB_TEST_LOAD_FAILURE__;
  return seam && seam.title === document.meta.title ? seam : undefined;
}

/** `controller.load(document)`, unless the test seam reports this document's load as failed. */
export async function loadDocument(
  controller: Pick<PlaybackController, 'load'>,
  document: MhdDocument,
): Promise<PlaybackLoadResult> {
  const result = await controller.load(document);
  const failure = simulated(document);
  if (!result.ok || !failure) return result;
  return {
    ok: false,
    reason: failure.reason,
    detail: 'Simulated by the test seam.',
    diagnostics: [],
    issues: [],
  };
}
