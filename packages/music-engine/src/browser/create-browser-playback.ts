// The public browser entry of music-engine (owner decisions O1–O4, 2026-12-02; ADR-0004;
// MUSIC_ENGINE.md §5 *Browser playback*). Its declarations name no alphaTab type, so consumers
// compile without alphaTab; the alphaTab setup is internal (`setup.ts`).
import { createAlphaTabApi, createBrowserPlaybackWith } from './setup.js';
import type { BrowserPlayback, BrowserPlaybackOptions } from './types.js';

export type {
  BrowserPlayback,
  BrowserPlaybackOptions,
  NotationColors,
  RenderProgress,
  RenderStage,
  ScoreLayout,
  ScoreView,
} from './types.js';

/**
 * Creates alphaTab's browser API in `container` and a PlaybackController over it. Browser only;
 * call it after the container is mounted and `dispose` the result when it unmounts.
 */
export function createBrowserPlayback(options: BrowserPlaybackOptions): BrowserPlayback {
  return createBrowserPlaybackWith(options, {
    createApi: createAlphaTabApi,
    time: () => performance.now(),
  });
}
