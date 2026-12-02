// The browser entry (owner decisions O2–O4; ADR-0004; MUSIC_ENGINE.md §5 *Browser playback*) with
// a fake AlphaTabApi: settings, controller creation, the import → load orchestration, lifecycle
// and failure cleanup. The fake renders MIDI with alphaTab's real generator and fires `midiLoad`
// synchronously, as alphaTab does; `deliver()` stands for the worker's `midiLoaded` and
// `playerReady`. No browser, workers, audio worklet or audio output are involved.
import type * as alphaTab from '@coderline/alphatab';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from '../index.js';
import { importScore } from '../import/index.js';
import type { PlayerPosition, PlayerStateChange } from '../playback/clock-driver.js';
import { DOCUMENT_ID, fixtureBytes, sequentialIds } from '../test-support/fixtures.js';
import { Emitter, EmitterOfT, quietSettings, renderMidi } from '../test-support/playback-midi.js';
import {
  ALPHATAB_ASSET_VERSION,
  browserSettings,
  createBrowserPlaybackWith,
  type BrowserApi,
} from './setup.js';
import { EXPECTED_ALPHATAB_VERSION } from '../../scripts/copy-alphatab-assets.mjs';

const CONTAINER = { nodeName: 'DIV' } as unknown as HTMLElement;
const ASSETS = '/alphatab/1.9.0/';

function fakeApi() {
  const calls: string[] = [];
  const rendered: { score: alphaTab.model.Score; tracks: number[] | undefined }[] = [];
  const state = { destroyThrows: false };
  const api = {
    score: null as alphaTab.model.Score | null,
    settings: quietSettings(),
    player: {
      applyTranspositionPitches: () => calls.push('pitches'),
      setChannelVolume: () => calls.push('volume'),
      setChannelMute: () => calls.push('mute'),
      setChannelSolo: () => calls.push('solo'),
      resetChannelStates: () => calls.push('reset'),
    },
    midiLoad: new EmitterOfT<alphaTab.midi.MidiFile>(),
    playerReady: new Emitter(),
    midiLoaded: new EmitterOfT<PlayerPosition>(),
    playerStateChanged: new EmitterOfT<PlayerStateChange>(),
    playerPositionChanged: new EmitterOfT<PlayerPosition>(),
    isReadyForPlayback: true,
    tickPosition: 0,
    playbackSpeed: 1,
    play: () => {
      calls.push('play');
      return true;
    },
    pause: () => calls.push('pause'),
    stop: () => calls.push('stop'),
    renderScore(score: alphaTab.model.Score, tracks?: number[]) {
      calls.push('render');
      rendered.push({ score, tracks });
      api.score = score;
      api.midiLoad.trigger(renderMidi(score, api.settings).file);
    },
    destroy() {
      calls.push('destroy');
      if (state.destroyThrows) throw new Error('destroy failed');
    },
  } satisfies BrowserApi;
  const deliver = () => {
    api.midiLoaded.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: 2000,
      endTick: 3840,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120,
    });
    api.playerReady.trigger();
  };
  const listeners = () =>
    api.midiLoad.size +
    api.playerReady.size +
    api.midiLoaded.size +
    api.playerStateChanged.size +
    api.playerPositionChanged.size;
  return { api, calls, rendered, state, deliver, listeners };
}

function setup() {
  const fake = fakeApi();
  const created: { container: HTMLElement; settings: alphaTab.json.SettingsJson }[] = [];
  const playback = createBrowserPlaybackWith(
    { container: CONTAINER, assetBaseUrl: ASSETS },
    {
      createApi: (container, settings) => {
        created.push({ container, settings });
        return fake.api;
      },
      time: () => 0,
    },
  );
  return { ...fake, created, playback };
}

function importFixture(file: string) {
  const result = importScore(fixtureBytes(file), {
    documentId: DOCUMENT_ID,
    generateId: sequentialIds(),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.document;
}

describe('browserSettings (ADR-0004)', () => {
  it('serves every asset from the versioned directory', () => {
    expect(browserSettings('/alphatab/1.9.0/')).toEqual({
      core: {
        scriptFile: '/alphatab/1.9.0/alphaTab.mjs',
        fontDirectory: '/alphatab/1.9.0/font/',
        useWorkers: true,
      },
      player: {
        playerMode: 2, // PlayerMode.EnabledSynthesizer
        outputMode: 0, // PlayerOutputMode.WebAudioAudioWorklets
        soundFont: '/alphatab/1.9.0/soundfont/sonivox.sf2',
        enableCursor: true,
      },
    });
  });

  it('adds a missing trailing slash and keeps absolute URLs', () => {
    expect(browserSettings('/alphatab/1.9.0').core?.scriptFile).toBe(
      '/alphatab/1.9.0/alphaTab.mjs',
    );
    expect(browserSettings('https://cdn.example/at/1.9.0/').player?.soundFont).toBe(
      'https://cdn.example/at/1.9.0/soundfont/sonivox.sf2',
    );
  });

  it.each(['', '   ', undefined, 42])('rejects the asset base URL %s', (value) => {
    expect(() => browserSettings(value as unknown as string)).toThrow(TypeError);
  });

  it('names the same alphaTab version as the copy script and the installed package', () => {
    expect(ALPHATAB_ASSET_VERSION).toBe(EXPECTED_ALPHATAB_VERSION);
    const manifest = JSON.parse(
      readFileSync(
        path.join(import.meta.dirname, '../../node_modules/@coderline/alphatab/package.json'),
        'utf8',
      ),
    ) as { version: string };
    expect(manifest.version).toBe(ALPHATAB_ASSET_VERSION);
  });
});

describe('createBrowserPlayback (fake AlphaTabApi)', () => {
  it('creates one API in the container with the settings, and an empty controller', () => {
    const { created, playback, calls } = setup();
    expect(created).toEqual([{ container: CONTAINER, settings: browserSettings(ASSETS) }]);
    expect(playback.controller.status).toBe('empty');
    expect(playback.controller.clock.now().state).toBe('stopped');
    expect(calls).toEqual([]);
  });

  it('imports a fixture and loads it: the Render Score of every track, then ready', async () => {
    const { playback, rendered, deliver, api } = setup();
    const doc = importFixture('mx09-multiple-parts.musicxml');
    const load = playback.controller.load(doc);
    expect(playback.controller.status).toBe('loading');
    expect(rendered).toHaveLength(1);
    expect(rendered[0]?.tracks).toEqual([-1]);
    expect(rendered[0]?.score.tracks.map((track) => track.name)).toEqual(
      doc.tracks.map((track) => track.name),
    );
    deliver();
    await expect(load).resolves.toMatchObject({ ok: true });
    expect(playback.controller.status).toBe('ready');
    expect(api.score).toBe(rendered[0]?.score);
  });

  it('plays, pauses and stops through the controller', async () => {
    const { playback, deliver, calls } = setup();
    const load = playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    deliver();
    await load;
    expect(playback.controller.play()).toBe(true);
    playback.controller.pause();
    playback.controller.stop();
    expect(calls.filter((call) => ['play', 'pause', 'stop'].includes(call))).toEqual([
      'play',
      'pause',
      'stop',
    ]);
  });

  it('dispose: the controller is disposed, its listeners detached and the API destroyed once', async () => {
    const { playback, calls, listeners } = setup();
    const before = listeners();
    expect(before).toBeGreaterThan(0);
    const load = playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    playback.dispose();
    playback.dispose();
    await expect(load).resolves.toMatchObject({ ok: false, reason: 'disposed' });
    expect(playback.controller.status).toBe('disposed');
    expect(listeners()).toBe(0);
    expect(calls.filter((call) => call === 'destroy')).toEqual(['destroy']);
    expect(playback.controller.play()).toBe(false);
  });

  it('dispose destroys the API also when it fails, and reports the failure once', () => {
    const { playback, calls, state } = setup();
    state.destroyThrows = true;
    expect(() => playback.dispose()).toThrow('destroy failed');
    expect(() => playback.dispose()).not.toThrow();
    expect(calls.filter((call) => call === 'destroy')).toHaveLength(1);
    expect(playback.controller.status).toBe('disposed');
  });

  it('a failing API constructor leaves nothing to clean up and rethrows', () => {
    expect(() =>
      createBrowserPlaybackWith(
        { container: CONTAINER, assetBaseUrl: ASSETS },
        {
          createApi: () => {
            throw new Error('no AudioContext');
          },
          time: () => 0,
        },
      ),
    ).toThrow('no AudioContext');
  });

  it('a failing controller setup destroys the API it created and rethrows', () => {
    const fake = fakeApi();
    const broken = { ...fake.api, midiLoad: undefined } as unknown as BrowserApi;
    expect(() =>
      createBrowserPlaybackWith(
        { container: CONTAINER, assetBaseUrl: ASSETS },
        { createApi: () => broken, time: () => 0 },
      ),
    ).toThrow();
    expect(fake.calls).toEqual(['destroy']);
  });

  it('an invalid asset URL fails before any API is created', () => {
    let created = 0;
    expect(() =>
      createBrowserPlaybackWith(
        { container: CONTAINER, assetBaseUrl: '' },
        {
          createApi: () => {
            created++;
            return fakeApi().api;
          },
          time: () => 0,
        },
      ),
    ).toThrow(TypeError);
    expect(created).toBe(0);
  });
});

describe('public API (O2)', () => {
  it('exports the browser factory and no alphaTab value, settings or internal setup', () => {
    expect(entry.createBrowserPlayback).toBeTypeOf('function');
    expect(Object.keys(entry)).not.toContain('browserSettings');
    expect(Object.keys(entry)).not.toContain('createBrowserPlaybackWith');
    expect(Object.keys(entry)).not.toContain('createAlphaTabApi');
  });

  it('declares its public types and the public factory without alphaTab', () => {
    for (const file of ['types.ts', 'create-browser-playback.ts']) {
      const source = readFileSync(path.join(import.meta.dirname, file), 'utf8');
      expect(source, file).not.toContain('@coderline/alphatab');
    }
  });
});
