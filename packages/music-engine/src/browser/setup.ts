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
import type { BrowserPlayback, BrowserPlaybackOptions } from './types.js';
import { createPlaybackController, type ControllerTarget } from '../playback/controller.js';
import type { TimeSource } from '../playback/clock.js';
import { allTracksRenderer, type RenderTarget } from '../playback/renderer.js';

/** The alphaTab version whose assets `assetBaseUrl` must serve (`/alphatab/<version>/`, O4). */
export const ALPHATAB_ASSET_VERSION = '1.9.0';

/** The part of `AlphaTabApi` this module uses. */
export type BrowserApi = ControllerTarget & RenderTarget & { destroy(): void };

/** The alphaTab settings for an asset directory (ADR-0004; MUSIC_ENGINE.md §5). */
export function browserSettings(assetBaseUrl: string): alphaTab.json.SettingsJson {
  if (typeof assetBaseUrl !== 'string' || assetBaseUrl.trim() === '') {
    throw new TypeError('assetBaseUrl must be a non-empty URL of the alphaTab asset directory');
  }
  const base = assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`;
  return {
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
  },
): BrowserPlayback {
  const settings = browserSettings(options.assetBaseUrl);
  const api = dependencies.createApi(options.container, settings);
  let controller: PlaybackController;
  try {
    controller = createPlaybackController({
      api,
      renderer: allTracksRenderer(api),
      time: dependencies.time,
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

/** alphaTab's browser API in `container` (browser only). */
export function createAlphaTabApi(
  container: HTMLElement,
  settings: alphaTab.json.SettingsJson,
): BrowserApi {
  return new alphaTab.AlphaTabApi(container, settings);
}
