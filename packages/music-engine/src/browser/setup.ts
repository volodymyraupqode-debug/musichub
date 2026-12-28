// Internal setup of the browser entry of music-engine (owner decisions O1–O4, 2026-12-02; ADR-0004; MUSIC_ENGINE.md
// §5 *Browser playback*). It creates alphaTab's browser API with the ADR-0004 settings, served
// from one versioned asset directory, and the existing PlaybackController over it (Phase 1
// all-tracks renderer, Render and Playback Score, `midiLoad` hook). Nothing of alphaTab leaves
// this module: the public result is the controller contract and `dispose`.
//
// alphaTab 1.9.0 in the browser (verified in its dist): the page bundle (Turbopack) starts the
// render workers itself (`new Worker(new URL('./alphaTab.worker.mjs', import.meta.url))`); the
// audio worklet is not bundled and loads `core.scriptFile` (`alphaTab.mjs`, which imports
// `alphaTab.core.mjs` next to it); fonts come from `core.fontDirectory` (`Bravura.woff2`,
// `.woff`, `.otf` by default); the SoundFont from `player.soundFont`. `AlphaTabApi.destroy()`
// stops the player, terminates the workers and removes the elements alphaTab added.
import * as alphaTab from '@coderline/alphatab';
import type { PlaybackController } from '../playback/controller-types.js';
import {
  MAX_SCALE,
  MIN_SCALE,
  type BrowserPlayback,
  type BrowserPlaybackOptions,
  type NotationColors,
  type RenderProgress,
  type RenderStage,
  type ScoreLayout,
  type ScoreView,
} from './types.js';
import {
  createPlaybackController,
  type ControllerTarget,
  type Schedule,
} from '../playback/controller.js';
import type { TimeSource } from '../playback/clock.js';
import { renderScoreOf, type RenderTarget } from '../playback/renderer.js';
import type { RenderRequest } from '../playback/controller-types.js';
import { LoadStableScrollHandler } from './scroll-handler.js';

/** The alphaTab version whose assets `assetBaseUrl` must serve (`/alphatab/<version>/`, O4). */
export const ALPHATAB_ASSET_VERSION = '1.9.0';

/** alphaTab's render events this module observes (S3 browser benchmark; observation only). */
export type RenderEventsTarget = {
  readonly renderStarted: { on(listener: (resize: boolean) => void): () => void };
  readonly renderFinished: { on(listener: (result: unknown) => void): () => void };
  readonly postRenderFinished: { on(listener: () => void): () => void };
  readonly renderer: {
    readonly partialRenderFinished: { on(listener: (result: { id: string }) => void): () => void };
    /**
     * A render failed (alphaTab 1.9.0, verified in its dist): the render worker's own errors
     * (`alphaTab.error`, e.g. a Score it cannot rebuild) and the main thread's. Player errors are
     * not reported here (they reach `AlphaTabApi.error` only).
     */
    readonly error: { on(listener: (error: Error) => void): () => void };
  };
  /**
   * The bounds of the last finished render (public since 1.5.0). In 1.9.0 it is set before
   * `postRenderFinished` and its bars are the bars of the Score that render drew — the only
   * public way to tell which `renderScore` a finished render belongs to.
   */
  readonly boundsLookup: {
    readonly staffSystems: readonly {
      readonly bars: readonly { readonly bars: readonly { readonly bar: alphaTab.model.Bar }[] }[];
    }[];
  } | null;
};

/**
 * When alphaTab can render at once (public API since 0.9.4, behaviour verified in 1.9.0's dist):
 * `AlphaTabApiBase.render` sends a Score to the render worker only once the music fonts are loaded
 * (`uiFacade.canRender`; otherwise it re-sends the *current* Score on `canRenderChanged`, one send
 * per deferred call), and the worker skips a render at width 0 without any answer (no event, no
 * error) until alphaTab's own resize render. `container.width` is the element's `offsetWidth`;
 * `container.resize` is alphaTab's ResizeObserver event.
 */
export type RenderGateTarget = {
  readonly uiFacade: {
    readonly canRender: boolean;
    readonly canRenderChanged: { on(listener: () => void): () => void };
  };
  readonly container: {
    readonly width: number;
    readonly resize: { on(listener: () => void): () => void };
  };
};

/** The part of `AlphaTabApi` this module uses. */
export type BrowserApi = ControllerTarget &
  RenderTarget &
  RenderEventsTarget &
  RenderGateTarget & {
    /** Applies changed `settings` (same player mode: no player or MIDI change, verified in 1.9.0). */
    updateSettings(): void;
    /** Renders the shown Score again with its current tracks (no MIDI). */
    render(): void;
    destroy(): void;
  };

/**
 * A placeholder alphaTab 1.9.0 puts in its `.at-surface` element for each laid-out part of the
 * sheet (verified in its dist, `BrowserUiFacade.beginAppendRenderResults` and
 * `beginUpdateRenderResults`): expando properties name the layout result it stands for and the
 * result whose drawing it shows. Read only for `viewportRendered`.
 */
type Placeholder = Element & { layoutResultId?: string; renderedResultId?: string };

/** The page's visible area (tests inject one). */
export type Viewport = () => { width: number; height: number };

const windowViewport: Viewport = () => ({
  width: globalThis.innerWidth ?? 0,
  height: globalThis.innerHeight ?? 0,
});

function placeholders(container: HTMLElement): Placeholder[] {
  if (typeof container.querySelectorAll !== 'function') return [];
  return Array.from(container.querySelectorAll<Placeholder>('.at-surface > div'));
}

/** Every on-screen placeholder of the current layout shows its result (see `BrowserPlayback`). */
export function viewportRendered(container: HTMLElement, viewport: Viewport): boolean {
  const parts = placeholders(container).filter((part) => part.layoutResultId !== undefined);
  if (parts.length === 0) return false;
  const { width, height } = viewport();
  const onScreen = parts.filter((part) => {
    const box = part.getBoundingClientRect();
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.bottom > 0 &&
      box.right > 0 &&
      box.top < height &&
      box.left < width
    );
  });
  // No part on screen: nothing of the score is presented, so the viewport is not "rendered".
  if (onScreen.length === 0) return false;
  return onScreen.every((part) => part.renderedResultId === part.layoutResultId);
}

/** The Score the last finished render drew, from its bounds (see `RenderEventsTarget`). */
function drawnScore(api: RenderEventsTarget): alphaTab.model.Score | undefined {
  return api.boundsLookup?.staffSystems[0]?.bars[0]?.bars[0]?.bar.staff.track.score;
}

/** The part of `IntersectionObserver` render readiness uses (tests inject one). */
export type VisibilityObserver = {
  observe(element: Element): void;
  disconnect(): void;
};
export type ObserveVisibility = (
  changed: (entries: readonly { target: Element; isIntersecting: boolean }[]) => void,
) => VisibilityObserver;

const browserVisibility: ObserveVisibility = (changed) => new IntersectionObserver(changed);

/**
 * The parts of the current layout a load still waits for (render readiness, D-3): on screen and not
 * showing their drawing. None when no part is on screen (alphaTab draws a part when it comes into
 * view) or the container has no parts. alphaTab asks for a drawing only when an
 * `IntersectionObserver` reports the part, so such a report (`reported`) decides over the box.
 */
function undrawnOnScreen(
  container: HTMLElement,
  viewport: Viewport,
  reported: ReadonlyMap<Element, boolean>,
): Placeholder[] {
  const { width, height } = viewport();
  return placeholders(container).filter((part) => {
    if (part.layoutResultId === undefined || part.renderedResultId === part.layoutResultId) {
      return false;
    }
    const visible = reported.get(part);
    if (visible !== undefined) return visible;
    const box = part.getBoundingClientRect();
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.bottom > 0 &&
      box.right > 0 &&
      box.top < height &&
      box.left < width
    );
  });
}

/** Whether a partial render result is the drawing of a part of the current layout. */
function committed(container: HTMLElement, id: string): boolean {
  return placeholders(container).some(
    (part) => part.layoutResultId === id && part.renderedResultId === id,
  );
}

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
const NOTATION_KEYS = ['ink', 'inkMuted', 'staffLine'] as const;

/**
 * alphaTab's colour resources for the notation colours (owner decisions Q3, 2026-12-03; DESIGN_SYSTEM.md
 * §5). All six colour resources of alphaTab 1.9.0 are set: staff lines (and with them the
 * attribution, through the global setting only: PROJECT_SPEC.md §7); bar separators, main glyphs
 * and score information in ink; secondary glyphs and bar numbers in muted ink. Throws a TypeError
 * when a value is missing or not `#RRGGBB`.
 */
export function notationResources(notation: NotationColors): alphaTab.json.RenderingResourcesJson {
  if (typeof notation !== 'object' || notation === null) {
    throw new TypeError('notation must be an object with ink, inkMuted and staffLine colours');
  }
  for (const key of NOTATION_KEYS) {
    const value: unknown = notation[key];
    if (typeof value !== 'string' || !HEX_COLOR.test(value)) {
      throw new TypeError(`notation.${key} must be a #RRGGBB colour, got ${JSON.stringify(value)}`);
    }
  }
  return {
    staffLineColor: notation.staffLine,
    barSeparatorColor: notation.ink,
    mainGlyphColor: notation.ink,
    scoreInfoColor: notation.ink,
    secondaryGlyphColor: notation.inkMuted,
    barNumberColor: notation.inkMuted,
  };
}

/** The alphaTab settings for an asset directory and optional notation colours (ADR-0004; MUSIC_ENGINE.md §5). */
export function browserSettings(
  assetBaseUrl: string,
  notation?: NotationColors,
): alphaTab.json.SettingsJson {
  if (typeof assetBaseUrl !== 'string' || assetBaseUrl.trim() === '') {
    throw new TypeError('assetBaseUrl must be a non-empty URL of the alphaTab asset directory');
  }
  const base = assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`;
  const resources = notation === undefined ? undefined : notationResources(notation);
  return {
    ...(resources ? { display: { resources } } : {}),
    core: {
      scriptFile: `${base}alphaTab.mjs`,
      fontDirectory: `${base}font/`,
      useWorkers: true,
    },
    player: {
      playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
      outputMode: alphaTab.PlayerOutputMode.WebAudioAudioWorklets,
      soundFont: `${base}soundfont/sonivox.sf2`,
      enableCursor: true,
    },
  };
}

/** Internal: the factory with an injectable API constructor and time source (tests). */
export function createBrowserPlaybackWith(
  options: BrowserPlaybackOptions,
  dependencies: {
    createApi: (container: HTMLElement, settings: alphaTab.json.SettingsJson) => BrowserApi;
    time: TimeSource;
    /** Timers of the controller (tests inject a deterministic one). */
    schedule?: Schedule;
    /** The visible area for `viewportRendered` (tests inject one). */
    viewport?: Viewport;
    /** Reports parts entering and leaving the visible area (tests inject one). */
    observeVisibility?: ObserveVisibility;
  },
): BrowserPlayback {
  const settings = browserSettings(options.assetBaseUrl, options.notation);
  const api = dependencies.createApi(options.container, settings);
  const viewport = dependencies.viewport ?? windowViewport;
  const observeVisibility = dependencies.observeVisibility ?? browserVisibility;
  // Render progress (observation only): a generation per render the controller requests.
  const renderListeners = new Set<(progress: RenderProgress) => void>();
  let generation = 0;
  let selfStarted = false;
  const emit = (stage: RenderStage, error?: string, waitingFor?: 'fonts' | 'size') => {
    if (renderListeners.size === 0) return;
    const progress: RenderProgress = {
      generation,
      stage,
      selfStarted,
      time: dependencies.time(),
      ...(error === undefined ? {} : { error }),
      ...(waitingFor === undefined ? {} : { waitingFor }),
    };
    for (const listener of [...renderListeners]) {
      try {
        listener(progress);
      } catch {
        // A measuring listener never affects rendering or playback.
      }
    }
  };
  // The score view (display only). The renderer shows the Render Score of each load with the
  // track view of its document: kept for the same document id and tracks, reset otherwise.
  let disposed = false;
  let shown: { request: RenderRequest; ids: string[] } | undefined;
  let layout: ScoreLayout = 'page';
  let scale = 1;
  let trackOrder: string[] = [];
  let hiddenTracks: string[] = [];
  let viewDocument: string | undefined;
  let pendingView = false;
  const indexesOf = (): number[] => {
    const ids = shown?.ids ?? [];
    const hidden = new Set(hiddenTracks);
    const inOrder = trackOrder.every((id, index) => ids[index] === id);
    // alphaTab's "all tracks" when nothing is hidden or reordered (the Phase 1 renderer's call).
    if (hidden.size === 0 && inOrder) return [-1];
    return trackOrder.filter((id) => !hidden.has(id)).map((id) => ids.indexOf(id));
  };
  const renderShown = () => {
    if (!shown || disposed) return;
    pendingView = true;
    requestSend();
  };
  let pendingRequest = false;
  // The render of the latest load (D-3, MUSIC_ENGINE.md §5 *Render readiness*): the controller's
  // load is ready only once alphaTab has drawn this Score — its layout finished (the bounds name
  // this Score) and every part of it on screen shows its drawing (alphaTab draws visible parts
  // just after the layout) — and fails when the render fails. A later load replaces it (the
  // earlier load is superseded in the controller already).
  let loadRender:
    | {
        score: alphaTab.model.Score;
        laidOut: boolean;
        resolve: () => void;
        reject: (error: Error) => void;
      }
    | undefined;
  // The Scores sent to the render worker and not answered yet, oldest first. The worker handles
  // its messages in order and answers each `renderScore` with a finished render (whose bounds name
  // the Score) or an error, so an error belongs to the oldest unanswered Score: the error of an
  // earlier load that a newer one overtook never fails the newer load.
  const unanswered: alphaTab.model.Score[] = [];
  const sendScore = (score: alphaTab.model.Score, trackIndexes: number[]) => {
    unanswered.push(score);
    api.renderScore(score, trackIndexes);
  };
  // The render gate (D-3): the shown Score is sent only when alphaTab renders it at once — fonts
  // loaded and the container measurable — so every send gets exactly one answer from the worker
  // (a finished render naming the Score, or an error) and `unanswered` stays exact. Until then the
  // latest wanted render waits (stage `waiting`, with what it waits for); alphaTab's public
  // `canRenderChanged` and container `resize` events release it. No timer.
  let sendWanted = false;
  const renderable = () => api.uiFacade.canRender && api.container.width > 0;
  const flushSend = () => {
    if (!sendWanted || disposed || !shown || !renderable()) return;
    sendWanted = false;
    const score = renderScoreOf(shown.request.score);
    try {
      sendScore(score, indexesOf());
    } catch (error) {
      if (unanswered.at(-1) === score) unanswered.pop();
      const failure = renderFailure(error);
      const waiting = loadRender;
      if (waiting?.score === score) {
        loadRender = undefined;
        waiting.reject(failure);
      }
      emit('failed', failure.message);
    }
  };
  const requestSend = () => {
    sendWanted = true;
    if (renderable()) flushSend();
    else emit('waiting', undefined, api.uiFacade.canRender ? 'size' : 'fonts');
  };
  // A part can leave the screen after the layout and before alphaTab's IntersectionObserver reports
  // it: the page above the score changes, the window is resized, the user scrolls. alphaTab then
  // never draws it and sends no event, so the load also listens to the browser's own reports about
  // the parts it waits for. They hold for one layout.
  const reported = new Map<Element, boolean>();
  let partObserver: VisibilityObserver | undefined;
  let observed = new WeakSet<Element>();
  const stopObservingParts = () => {
    partObserver?.disconnect();
    partObserver = undefined;
    observed = new WeakSet();
    reported.clear();
  };
  const settleLoadRender = () => {
    const waiting = loadRender;
    if (!waiting?.laidOut) return;
    const missing = undrawnOnScreen(options.container, viewport, reported);
    if (missing.length === 0) {
      loadRender = undefined;
      stopObservingParts();
      waiting.resolve();
      return;
    }
    partObserver ??= observeVisibility((entries) => {
      for (const entry of entries) reported.set(entry.target, entry.isIntersecting);
      settleLoadRender();
    });
    for (const part of missing) {
      if (observed.has(part)) continue;
      observed.add(part);
      partObserver.observe(part);
    }
  };
  const renderFailure = (error: unknown): Error =>
    new Error(
      `alphaTab could not draw the score: ${error instanceof Error ? error.message : String(error)}`,
    );
  const offRenderEvents = [
    api.uiFacade.canRenderChanged.on(flushSend),
    api.container.resize.on(flushSend),
    api.renderStarted.on((resize) => {
      selfStarted = !pendingRequest && (resize || pendingView);
      pendingRequest = false;
      pendingView = false;
      emit('started');
    }),
    api.renderFinished.on(() => emit('layout-finished')),
    api.renderer.partialRenderFinished.on((result) => {
      if (renderListeners.size > 0 && committed(options.container, result.id)) {
        emit('partial-committed');
      }
      settleLoadRender();
    }),
    api.postRenderFinished.on(() => {
      const drawn = drawnScore(api);
      const answered = drawn === undefined ? -1 : unanswered.indexOf(drawn);
      if (answered >= 0) unanswered.splice(0, answered + 1);
      if (loadRender && drawn === loadRender.score) loadRender.laidOut = true;
      stopObservingParts(); // a new layout: earlier reports no longer hold
      emit('finished');
      settleLoadRender();
    }),
    api.renderer.error.on((error) => {
      // The error of the load's own Score fails that load; any other (an overtaken load, a view
      // change, a resize, a lazily drawn part) is reported to the render listeners. Never dropped.
      const failure = renderFailure(error);
      const owner = unanswered.shift();
      const waiting = loadRender;
      // With every Score answered, the error is a part drawn after the layout (lazy drawing): it
      // fails a load still waiting for its on-screen parts.
      if (waiting && (owner === waiting.score || (owner === undefined && waiting.laidOut))) {
        loadRender = undefined;
        stopObservingParts();
        waiting.reject(failure);
      }
      emit('failed', failure.message);
    }),
  ];
  let controller: PlaybackController;
  try {
    controller = createPlaybackController({
      api,
      renderer: {
        render: (request) => {
          generation++;
          pendingRequest = true;
          selfStarted = false;
          emit('requested');
          const ids = request.document.tracks.map((track) => track.id);
          const sameTracks =
            request.documentId === viewDocument &&
            ids.length === trackOrder.length &&
            ids.every((id) => trackOrder.includes(id));
          if (!sameTracks) {
            trackOrder = ids;
            hiddenTracks = [];
          }
          viewDocument = request.documentId;
          shown = { request, ids };
          const score = renderScoreOf(request.score);
          loadRender?.reject(new Error('A later load replaced this render'));
          stopObservingParts();
          return new Promise<void>((resolve, reject) => {
            loadRender = { score, laidOut: false, resolve, reject };
            requestSend(); // a send failure rejects through `loadRender`
          });
        },
      },
      time: dependencies.time,
      ...(dependencies.schedule ? { schedule: dependencies.schedule } : {}),
    });
  } catch (error) {
    for (const off of offRenderEvents) off();
    api.destroy();
    throw error;
  }
  return {
    controller,
    get view(): ScoreView {
      return { layout, scale, trackOrder: [...trackOrder], hiddenTracks: [...hiddenTracks] };
    },
    setLayout(next) {
      if (next !== 'page' && next !== 'horizontal')
        throw new RangeError(`Unknown layout ${String(next)}`);
      if (disposed || next === layout) return;
      layout = next;
      api.settings.display.layoutMode =
        next === 'page' ? alphaTab.LayoutMode.Page : alphaTab.LayoutMode.Horizontal;
      api.updateSettings();
      if (shown) {
        pendingView = true;
        api.render();
      }
    },
    setScale(next) {
      if (!Number.isFinite(next) || next < MIN_SCALE || next > MAX_SCALE) {
        throw new RangeError(`Scale ${next} is outside ${MIN_SCALE}–${MAX_SCALE}`);
      }
      if (disposed || next === scale) return;
      scale = next;
      api.settings.display.scale = next;
      api.updateSettings();
      if (shown) {
        pendingView = true;
        api.render();
      }
    },
    setScrollOffset(pixels) {
      if (!Number.isFinite(pixels) || pixels < 0) {
        throw new RangeError(`Scroll offset ${pixels} must be a non-negative number of pixels`);
      }
      if (disposed || api.settings.player.scrollOffsetY === -pixels) return;
      api.settings.player.scrollOffsetY = -pixels;
      api.updateSettings();
    },
    setTrackView(order, hidden) {
      if (disposed || !shown) return false;
      const ids = shown.ids;
      const unique = new Set(order);
      if (order.length !== ids.length || unique.size !== ids.length) return false;
      if (!order.every((id) => ids.includes(id))) return false;
      if (!hidden.every((id) => ids.includes(id))) return false;
      if (order.every((id) => hidden.includes(id))) return false;
      trackOrder = [...order];
      hiddenTracks = [...new Set(hidden)];
      renderShown();
      return true;
    },
    get renderGeneration() {
      return generation;
    },
    onRender(listener) {
      if (disposed) return () => {};
      const entry = (progress: RenderProgress) => listener(progress);
      renderListeners.add(entry);
      return () => {
        renderListeners.delete(entry);
      };
    },
    viewportRendered: () => !disposed && viewportRendered(options.container, viewport),
    dispose() {
      if (disposed) return;
      disposed = true;
      renderListeners.clear();
      loadRender = undefined; // the controller's dispose fails the pending load
      stopObservingParts();
      for (const off of offRenderEvents) off();
      // Both steps always run; the first failure is reported after the API is destroyed.
      try {
        controller.dispose();
      } finally {
        api.destroy();
      }
    },
  };
}

/** alphaTab's browser API in `container` (browser only), with the load-stable scroll handler. */
export function createAlphaTabApi(
  container: HTMLElement,
  settings: alphaTab.json.SettingsJson,
): BrowserApi {
  const api = new alphaTab.AlphaTabApi(container, settings);
  // Loading a score no longer scrolls the page; cursor-following during playback is unchanged
  // (scroll-handler.ts).
  api.customScrollHandler = new LoadStableScrollHandler(api, container, window, () =>
    horizontalScrollerOf(container),
  );
  return api;
}

/** The nearest ancestor of `element` that scrolls horizontally (`overflow-x` auto or scroll). */
function horizontalScrollerOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowX;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return null;
}
