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
import type { BrowserPlayback, BrowserPlaybackOptions, NotationColors } from './types.js';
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

/** The part of `AlphaTabApi` this module uses. */
export type BrowserApi = ControllerTarget & RenderTarget & { destroy(): void };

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
  },
): BrowserPlayback {
  const settings = browserSettings(options.assetBaseUrl, options.notation);
  const api = dependencies.createApi(options.container, settings);
  let controller: PlaybackController;
  try {
    controller = createPlaybackController({
      api,
      renderer: allTracksRenderer(api),
      time: dependencies.time,
      ...(dependencies.schedule ? { schedule: dependencies.schedule } : {}),
    });
  } catch (error) {
    api.destroy();
    throw error;
  }
  let disposed = false;
  return {
    controller,
    dispose() {
      if (disposed) return;
      disposed = true;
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
