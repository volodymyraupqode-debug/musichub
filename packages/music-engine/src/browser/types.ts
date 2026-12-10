// Public types of the browser entry (MUSIC_ENGINE.md §5 *Browser playback*). No alphaTab type.
import type { Unsubscribe } from '@musichub/music-model';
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

/**
 * A step of the score's rendering (S3 browser benchmark; MUSIC_ENGINE.md §6 *Render progress*).
 * Observation only: nothing here changes how or when the score is rendered.
 *
 * - `requested`: the controller asked the renderer to render a new Render Score (one per load
 *   that reaches the renderer); starts a new generation.
 * - `started`: alphaTab began a render (layout) of the current generation.
 * - `layout-finished`: alphaTab laid out the whole sheet (its `renderFinished`).
 * - `partial-committed`: alphaTab put a rendered part of the current layout into the page (its
 *   `partialRenderFinished`, after alphaTab's own DOM update); results of an older layout that no
 *   longer have a place in the page are not reported.
 * - `finished`: alphaTab's `postRenderFinished` (layout done and its handlers ran). With lazy
 *   loading, parts that are not on screen are drawn only when they come into view.
 */
export type RenderStage =
  'requested' | 'started' | 'layout-finished' | 'partial-committed' | 'finished';

export type RenderProgress = {
  /**
   * Counts the renders the controller requested (1 for the first load). Events of a render
   * alphaTab starts by itself (a resize) carry the generation of the Score being shown.
   */
  readonly generation: number;
  readonly stage: RenderStage;
  /** True when alphaTab started this render by itself (a resize), not for a load. */
  readonly selfStarted: boolean;
  /** The time source of the controller (`performance.now()` in the browser), in ms. */
  readonly time: number;
};

export type BrowserPlayback = {
  readonly controller: PlaybackController;
  /** The latest render generation (0 before the first load reaches the renderer). */
  readonly renderGeneration: number;
  /** Calls `listener` with every render step (see `RenderStage`); returns its removal. */
  onRender(listener: (progress: RenderProgress) => void): Unsubscribe;
  /**
   * Whether every part of the current layout that is on screen shows its rendered result (false
   * before a layout exists or while an on-screen part waits for its rendering). A DOM check for
   * measurements; it reads geometry, so call it only when measuring.
   */
  viewportRendered(): boolean;
  /** Disposes the controller and destroys the alphaTab API. Idempotent. */
  dispose(): void;
};
