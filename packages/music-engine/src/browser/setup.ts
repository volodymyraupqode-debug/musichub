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
import type {
  BrowserPlayback,
  BrowserPlaybackOptions,
  NotationColors,
  RenderProgress,
  RenderStage,
} from './types.js';
import {
  createPlaybackController,
  type ControllerTarget,
  type Schedule,
} from '../playback/controller.js';
import type { TimeSource } from '../playback/clock.js';
import { allTracksRenderer, type RenderTarget } from '../playback/renderer.js';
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
  };
};

/** The part of `AlphaTabApi` this module uses. */
export type BrowserApi = ControllerTarget & RenderTarget & RenderEventsTarget & { destroy(): void };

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
  return parts.every((part) => {
    const box = part.getBoundingClientRect();
    const onScreen =
      box.width > 0 &&
      box.height > 0 &&
      box.bottom > 0 &&
      box.right > 0 &&
      box.top < height &&
      box.left < width;
    return !onScreen || part.renderedResultId === part.layoutResultId;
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
  },
): BrowserPlayback {
  const settings = browserSettings(options.assetBaseUrl, options.notation);
  const api = dependencies.createApi(options.container, settings);
  const viewport = dependencies.viewport ?? windowViewport;
  // Render progress (observation only): a generation per render the controller requests.
  const renderListeners = new Set<(progress: RenderProgress) => void>();
  let generation = 0;
  let selfStarted = false;
  const emit = (stage: RenderStage) => {
    if (renderListeners.size === 0) return;
    const progress: RenderProgress = { generation, stage, selfStarted, time: dependencies.time() };
    for (const listener of [...renderListeners]) {
      try {
        listener(progress);
      } catch {
        // A measuring listener never affects rendering or playback.
      }
    }
  };
  const base = allTracksRenderer(api);
  let pendingRequest = false;
  const offRenderEvents = [
    api.renderStarted.on((resize) => {
      selfStarted = !pendingRequest && resize;
      pendingRequest = false;
      emit('started');
    }),
    api.renderFinished.on(() => emit('layout-finished')),
    api.renderer.partialRenderFinished.on((result) => {
      if (renderListeners.size > 0 && committed(options.container, result.id)) {
        emit('partial-committed');
      }
    }),
    api.postRenderFinished.on(() => emit('finished')),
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
          return base.render(request);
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
  let disposed = false;
  return {
    controller,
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
  api.customScrollHandler = new LoadStableScrollHandler(api, container, window);
  return api;
}
