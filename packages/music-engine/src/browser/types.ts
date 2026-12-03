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
  /**
   * Notation colours applied once when alphaTab is created (owner decisions Q1–Q4, 2026-12-03;
   * DESIGN_SYSTEM.md §5): every value `#RRGGBB`. Without it alphaTab's default colours apply.
   * There is no runtime re-theming; the colours stay the same for the life of this instance.
   */
  notation?: NotationColors;
};

/**
 * The notation colours (design tokens `notation.ink`, `notation.inkMuted`, `notation.staffLine`),
 * supplied by the caller as plain `#RRGGBB` strings. alphaTab paints the "♪ alphaTab.net"
 * attribution in `staffLine` (PROJECT_SPEC.md §7: ≥ 3:1 against the notation paper).
 */
export type NotationColors = {
  /** Main glyphs, bar separators and score information (title, subtitle, copyright). */
  ink: string;
  /** Secondary glyphs and bar numbers. */
  inkMuted: string;
  /** Staff lines, and with them the attribution (global setting only, never per bar). */
  staffLine: string;
};

export type BrowserPlayback = {
  readonly controller: PlaybackController;
  /** Disposes the controller and destroys the alphaTab API. Idempotent. */
  dispose(): void;
};
