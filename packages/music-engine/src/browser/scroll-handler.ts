// The scroll handler of the browser playback (internal; MUSIC_ENGINE.md §5 *Browser playback*).
//
// alphaTab 1.9.0 calls the scroll handler of `ScrollMode.Continuous` (the default):
// - `onBeatCursorUpdating` while playing, to follow the cursor: when the playing system changes,
//   the system's top is scrolled to `scrollOffsetY`;
// - `onBeatCursorUpdating` also after every render (`_onPostRenderFinished` updates the cursor with
//   `shouldScroll`), the player not playing: after a score has loaded, the default scrolled the
//   page to the first system, a smooth scroll of the distance between the score and the top of the
//   window (about 50 px in /studio/local), so a click right after loading could press one element
//   and release on another;
// - `forceScrollTo` from `scrollToCursor()`, which alphaTab also calls when the player becomes
//   paused without stopping (a load, the user pausing).
//
// This handler is set through alphaTab's public `customScrollHandler` (since 1.8). While the player
// plays it follows the cursor exactly like the default (same target, speed and once-per-system
// rule). After a render while not playing (e.g. a load) it never scrolls: a system at least partly
// in the window counts as shown, so Play moves the page only at the next system; a system out of
// the window is scrolled to when Play starts. `forceScrollTo` (`scrollToCursor()`) scrolls only
// after playback (the user's pause), and only when the cursor's system is entirely out of the
// window; a system in the window counts as shown there too. Without playback since the render (a
// load, rendering, replacing a score, a rollback) it never scrolls, whatever the order of the two
// calls after a load: loading never moves the page. (A "fully visible" rule was not
// enough: the first system of a score near the bottom of the window is borderline, and the
// render can finish before the page's own layout above the score has settled.) For the same
// reason a system found out of the window before Play is checked again at Play: the Studio's
// layout above the score shrinks when the score becomes ready, after alphaTab rendered, so the
// earlier verdict can be stale. Manual scrolling is never touched. With
// `ScrollMode.Off` it does nothing. In the horizontal layout (Studio view mode) it follows the
// cursor bar by bar like the default continuous handler, inside the score's own horizontal
// scroller when the page has one (`horizontalScroller`), otherwise in alphaTab's scroll element.
// Vertically it assumes alphaTab's default scroll element, the document.
import * as alphaTab from '@coderline/alphatab';

/** The part of `AlphaTabApi` the handler uses. */
export type ScrollApi = {
  readonly settings: alphaTab.Settings;
  readonly playerState: alphaTab.synth.PlayerState;
  readonly uiFacade: Pick<
    alphaTab.platform.IUiFacade<unknown>,
    'getScrollContainer' | 'getOffset' | 'scrollToY' | 'scrollToX'
  >;
  readonly container: alphaTab.platform.IContainer;
};

/** The visible area of the document's scroll element: the window. */
export type Viewport = { readonly innerHeight: number };

/** An element that scrolls the score sideways (the Studio's score pane in the horizontal layout). */
export type HorizontalScroller = {
  scrollTo(options: { left: number; behavior: 'smooth' }): void;
};

type BeatBounds = alphaTab.rendering.BeatBounds;

export class LoadStableScrollHandler implements alphaTab.IScrollHandler {
  private lastScroll = -1;
  /**
   * The last decision before Play found the cursor's system out of the window: a render update that
   * did not scroll, or `forceScrollTo` that scrolled towards it. Either was judged with the layout
   * of that moment, and the page above the score can change before Play (the Studio removes a hint
   * when the score becomes ready, after alphaTab rendered). So the first playing update checks the
   * window again and scrolls only if the system is still out of it.
   */
  private recheckAtPlay = false;
  /**
   * The player has played (a cursor update while playing) since the last update while not playing
   * (a render). alphaTab calls `scrollToCursor()` only when the player reports Paused without
   * stopping: after playback that is the user's pause; without playback since the render it is an
   * automatic call (Firefox sends one while a score loads), which must not move the page.
   */
  private playedSinceRender = false;

  constructor(
    private readonly api: ScrollApi,
    /** The score container element (its position on the screen). */
    private readonly element: { getBoundingClientRect(): { top: number } },
    private readonly viewport: Viewport,
    /** The score's horizontal scroller, looked up when needed; null: alphaTab's scroll element. */
    private readonly horizontalScroller: () => HorizontalScroller | null = () => null,
  ) {}

  [Symbol.dispose](): void {}

  private get mode(): alphaTab.ScrollMode {
    return this.api.settings.player.scrollMode;
  }

  private get horizontal(): boolean {
    return this.api.settings.display.layoutMode === alphaTab.LayoutMode.Horizontal;
  }

  /**
   * Playing: alphaTab's continuous rule, once per system. Not playing (after a render, e.g. a
   * load): never scroll; a system partly or fully in the window counts as shown. A system found out
   * of the window then is checked again by the window at Play: it is scrolled to only if it is
   * still out of the window.
   */
  onBeatCursorUpdating(startBeat: BeatBounds): void {
    if (this.mode === alphaTab.ScrollMode.Off) return;
    const key = this.key(startBeat);
    if (this.api.playerState !== alphaTab.synth.PlayerState.Playing && !this.horizontal) {
      this.playedSinceRender = false;
      this.recheckAtPlay = this.outOfView(startBeat);
      this.lastScroll = this.recheckAtPlay ? -1 : key;
      return;
    }
    this.playedSinceRender = true;
    const recheck = this.recheckAtPlay && !this.horizontal;
    this.recheckAtPlay = false;
    if (key === this.lastScroll) return;
    this.lastScroll = key;
    if (recheck && !this.outOfView(startBeat)) return;
    this.scroll(startBeat);
  }

  private key(beat: BeatBounds): number {
    return this.horizontal
      ? beat.barBounds.masterBarBounds.visualBounds.x
      : beat.barBounds.masterBarBounds.realBounds.y;
  }

  /**
   * `scrollToCursor()`, which alphaTab calls when the player reports Paused without stopping.
   * - After playback (the user paused): scroll only when the cursor's system is out of the window.
   *   A system in the window counts as shown: playing on in it does not move the page.
   * - Without playback since the render (an automatic call while a score loads; observed in
   *   Firefox, before or after the post-render update): never scroll. The verdict is recorded as
   *   after a render, so Play scrolls to a system only if it is still out of the window then.
   */
  forceScrollTo(currentBeatBounds: BeatBounds): void {
    if (this.mode === alphaTab.ScrollMode.Off) return;
    if (!this.horizontal && !this.playedSinceRender) {
      this.recheckAtPlay = this.outOfView(currentBeatBounds);
      this.lastScroll = this.recheckAtPlay ? -1 : this.key(currentBeatBounds);
      return;
    }
    this.playedSinceRender = false;
    if (!this.horizontal && !this.outOfView(currentBeatBounds)) {
      this.recheckAtPlay = false;
      this.lastScroll = this.key(currentBeatBounds);
      return;
    }
    this.scroll(currentBeatBounds);
    // As alphaTab's default after a scroll: the next playback update scrolls again, unless the
    // system is in the window by then (the scroll arrived, or the layout moved it there).
    this.lastScroll = -1;
    this.recheckAtPlay = !this.horizontal;
  }

  /** No part of the beat's system is inside the window. */
  private outOfView(beat: BeatBounds): boolean {
    const bar = beat.barBounds.masterBarBounds.visualBounds;
    const top = this.element.getBoundingClientRect().top + bar.y;
    return top >= this.viewport.innerHeight || top + bar.h <= 0;
  }

  /** alphaTab's continuous scroll target and speed (vertical or horizontal). */
  private scroll(beat: BeatBounds): void {
    const ui = this.api.uiFacade;
    const player = this.api.settings.player;
    const scroll = ui.getScrollContainer();
    if (this.horizontal) {
      const left = beat.barBounds.masterBarBounds.realBounds.x + player.scrollOffsetX;
      const own = this.horizontalScroller();
      if (own) own.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      else ui.scrollToX(scroll, left, player.scrollSpeed);
      return;
    }
    const offset = ui.getOffset(scroll, this.api.container);
    ui.scrollToY(
      scroll,
      offset.y + beat.barBounds.masterBarBounds.realBounds.y + player.scrollOffsetY,
      player.scrollSpeed,
    );
  }
}
