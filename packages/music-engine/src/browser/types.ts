// Public types of the browser entry (MUSIC_ENGINE.md §5 *Browser playback*). No alphaTab type.
import type { PlaybackController } from '../playback/controller-types.js';

export type BrowserPlaybackOptions = {
  /** The element alphaTab renders the score into; owned by the caller. */
  container: HTMLElement;
  /**
   * URL of the directory with the copied alphaTab assets (`copy-alphatab-assets`), e.g.
   * `/alphatab/1.9.0/`: `alphaTab.mjs`, `alphaTab.core.mjs`, `font/`, `soundfont/sonivox.sf2`.
   */
  assetBaseUrl: string;
};

export type BrowserPlayback = {
  readonly controller: PlaybackController;
  /** Disposes the controller and destroys the alphaTab API. Idempotent. */
  dispose(): void;
};
