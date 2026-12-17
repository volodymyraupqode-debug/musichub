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
 * - `waiting`: the render is held until alphaTab can render it at once — its music fonts loaded
 *   (`waitingFor` `fonts`) and the container measurable (`size`: width 0, e.g. hidden with
 *   `display: none`); it is sent as soon as both hold, without a timer. A load stays `loading`
 *   meanwhile (never `ready` before the notation is drawn).
 * - `failed`: alphaTab reported a render error (its render worker could not rebuild or lay out
 *   the Score); `RenderProgress.error` says why. A failure during a load also fails that load
 *   (`render-failed`); later ones (a view change, a resize) are reported only here.
 */
export type RenderStage =
  | 'requested'
  | 'waiting'
  | 'started'
  | 'layout-finished'
  | 'partial-committed'
  | 'finished'
  | 'failed';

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
  /** Stage `failed` only: what went wrong. */
  readonly error?: string;
  /** Stage `waiting` only: what the render waits for (the music fonts, or a container width). */
  readonly waitingFor?: 'fonts' | 'size';
};

/** alphaTab 1.9.0's two layout modes: systems wrapped to the width, or one horizontal line. */
export type ScoreLayout = 'page' | 'horizontal';

/**
 * How the score is shown (Studio view mode; MUSIC_ENGINE.md §5 *Score view*). Display only: it
 * never changes the document, the Render or Playback Score, the MIDI or the playback position.
 */
export type ScoreView = {
  readonly layout: ScoreLayout;
  /** alphaTab's `display.scale` (1 = 100 %). */
  readonly scale: number;
  /** MHD track ids of the loaded document in display order (empty before a load). */
  readonly trackOrder: readonly string[];
  /** MHD track ids that are not shown. At least one track is always shown. */
  readonly hiddenTracks: readonly string[];
};

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;

export type BrowserPlayback = {
  readonly controller: PlaybackController;
  readonly view: ScoreView;
  /** Re-renders the shown Score in `layout` (no reload, no MIDI). */
  setLayout(layout: ScoreLayout): void;
  /** Re-renders at `scale`; throws a RangeError outside 0.25–3 (`MIN_SCALE`–`MAX_SCALE`). */
  setScale(scale: number): void;
  /**
   * Shows the loaded document's tracks in `order`, without `hidden` (MHD ids). Re-renders the same
   * Render Score (no reload, no MIDI; playback and mute/solo are not affected). False, and nothing
   * changes, when `order` is not exactly the loaded tracks or every track would be hidden. The
   * view of a document is kept while the same document id is loaded again with the same tracks;
   * another document starts with every track in document order.
   */
  setTrackView(order: readonly string[], hidden: readonly string[]): boolean;
  /**
   * Keeps `pixels` free at the top of the window when the page follows the playing system (e.g.
   * under a sticky transport bar): alphaTab's `player.scrollOffsetY` becomes `-pixels`. Display
   * only; throws a RangeError for a negative or non-finite value.
   */
  setScrollOffset(pixels: number): void;
  /** The latest render generation (0 before the first load reaches the renderer). */
  readonly renderGeneration: number;
  /** Calls `listener` with every render step (see `RenderStage`); returns its removal. */
  onRender(listener: (progress: RenderProgress) => void): Unsubscribe;
  /**
   * Whether every part of the current layout that is on screen shows its rendered result (false
   * before a layout exists, when no part of it is on screen, or while an on-screen part waits for
   * its rendering). A DOM check for
   * measurements; it reads geometry, so call it only when measuring.
   */
  viewportRendered(): boolean;
  /** Disposes the controller and destroys the alphaTab API. Idempotent. */
  dispose(): void;
};
