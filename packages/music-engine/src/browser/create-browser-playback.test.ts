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
import {
  Emitter,
  EmitterOfT,
  quietSettings,
  renderMidi,
  yieldSchedule,
} from '../test-support/playback-midi.js';
import {
  ALPHATAB_ASSET_VERSION,
  browserSettings,
  createBrowserPlaybackWith,
  type BrowserApi,
  notationResources,
} from './setup.js';
import { EXPECTED_ALPHATAB_VERSION } from '../../scripts/copy-alphatab-assets.mjs';

const CONTAINER = { nodeName: 'DIV' } as unknown as HTMLElement;
const OTHER_ID = '0195f2a4-7c3e-7a10-9b2d-000000000002';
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
      soundFontLoadFailed: new EmitterOfT<Error>(),
      midiLoadFailed: new EmitterOfT<Error>(),
    },
    midiLoad: new EmitterOfT<alphaTab.midi.MidiFile>(),
    playerReady: new Emitter(),
    midiLoaded: new EmitterOfT<PlayerPosition>(),
    playerStateChanged: new EmitterOfT<PlayerStateChange>(),
    playerPositionChanged: new EmitterOfT<PlayerPosition>(),
    renderStarted: new EmitterOfT<boolean>(),
    renderFinished: new EmitterOfT<unknown>(),
    postRenderFinished: new Emitter(),
    renderer: {
      partialRenderFinished: new EmitterOfT<{ id: string }>(),
      error: new EmitterOfT<Error>(),
    },
    boundsLookup: null as BrowserApi['boundsLookup'],
    // The render gate's inputs (fonts loaded, container width); tests change them.
    uiFacade: { canRender: true as boolean, canRenderChanged: new Emitter() },
    container: { width: 900, resize: new Emitter() },
    isReadyForPlayback: true,
    tickPosition: 0,
    timePosition: 0,
    masterVolume: 1,
    metronomeVolume: 0,
    countInVolume: 0,
    isLooping: false,
    playbackRange: null as alphaTab.synth.PlaybackRange | null,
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
      // alphaTab 1.9.0 loads MIDI only for a new Score; the same Score is only rendered again.
      if (score === api.score) return;
      api.score = score;
      api.midiLoad.trigger(renderMidi(score, api.settings).file);
    },
    updateSettings() {
      calls.push(
        `updateSettings ${String(api.settings.display.layoutMode)} ${api.settings.display.scale}`,
      );
    },
    render() {
      calls.push('render again');
    },
    loadMidiForScore() {
      calls.push('loadMidiForScore');
      if (api.score) api.midiLoad.trigger(renderMidi(api.score, api.settings).file);
    },
    destroy() {
      calls.push('destroy');
      if (state.destroyThrows) throw new Error('destroy failed');
    },
  } satisfies BrowserApi;
  /** The render worker's answer: `score` (default: the API's) is drawn. */
  const draw = (score = api.score) => {
    const bar = score?.tracks[0]?.staves[0]?.bars[0];
    api.boundsLookup = bar ? { staffSystems: [{ bars: [{ bars: [{ bar }] }] }] } : null;
    api.postRenderFinished.trigger();
  };
  /** The workers' answers to a load: the score is drawn, the player has its MIDI. */
  const deliver = () => {
    draw();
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
    api.playerPositionChanged.size +
    api.renderStarted.size +
    api.renderFinished.size +
    api.postRenderFinished.size +
    api.renderer.partialRenderFinished.size +
    api.renderer.error.size +
    api.uiFacade.canRenderChanged.size +
    api.container.resize.size;
  return { api, calls, rendered, state, draw, deliver, listeners };
}

/**
 * A container with alphaTab's placeholders (`.at-surface > div` with its expando properties):
 * each part has a box (top, height) in a 1000 × 800 viewport.
 */
function surface() {
  type Part = { layoutResultId?: string; renderedResultId?: string; top: number; height: number };
  const parts: Part[] = [];
  const element = (part: Part) =>
    Object.assign(part, {
      getBoundingClientRect: () => ({
        top: part.top,
        bottom: part.top + part.height,
        left: 0,
        right: 900,
        width: 900,
        height: part.height,
      }),
    });
  const container = {
    nodeName: 'DIV',
    querySelectorAll: (selector: string) => {
      expect(selector).toBe('.at-surface > div');
      return parts.map(element);
    },
  } as unknown as HTMLElement;
  return { container, parts };
}

/** Stands for the browser's IntersectionObserver: `report` is what it tells its callback. */
type FakeObserver = {
  targets: Element[];
  connected: boolean;
  report: (isIntersecting: boolean, targets?: Element[]) => void;
};

function setup(container: HTMLElement = CONTAINER, clock = { now: 0 }) {
  const observers: FakeObserver[] = [];
  const fake = fakeApi();
  const timers = yieldSchedule();
  const created: { container: HTMLElement; settings: alphaTab.json.SettingsJson }[] = [];
  const playback = createBrowserPlaybackWith(
    { container, assetBaseUrl: ASSETS },
    {
      createApi: (container, settings) => {
        created.push({ container, settings });
        return fake.api;
      },
      time: () => clock.now,
      schedule: timers.schedule,
      viewport: () => ({ width: 1000, height: 800 }),
      observeVisibility: (changed) => {
        const observer: FakeObserver = { targets: [], connected: true, report: () => {} };
        observer.report = (isIntersecting, targets = observer.targets) => {
          if (observer.connected) changed(targets.map((target) => ({ target, isIntersecting })));
        };
        observers.push(observer);
        return {
          observe: (element) => observer.targets.push(element),
          disconnect: () => (observer.connected = false),
        };
      },
    },
  );
  /** The first Play's preparation (ADR-0008): alphaTab's MIDI load, the worker's answer. */
  const prepare = async () => {
    await timers.settle();
    fake.deliver();
    await timers.settle();
  };
  return { ...fake, created, observers, playback, prepare };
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

const NOTATION = { ink: '#16191F', inkMuted: '#5A6272', staffLine: '#8C929C' };

describe('notation colours (owner decisions Q1–Q4)', () => {
  it('maps the three colours onto all six alphaTab colour resources', () => {
    expect(notationResources(NOTATION)).toEqual({
      staffLineColor: '#8C929C',
      barSeparatorColor: '#16191F',
      mainGlyphColor: '#16191F',
      scoreInfoColor: '#16191F',
      secondaryGlyphColor: '#5A6272',
      barNumberColor: '#5A6272',
    });
  });

  it('puts them in display.resources next to the unchanged core and player settings', () => {
    const plain = browserSettings(ASSETS);
    const themed = browserSettings(ASSETS, NOTATION);
    expect(themed).toEqual({ ...plain, display: { resources: notationResources(NOTATION) } });
    expect(plain).not.toHaveProperty('display'); // without notation: alphaTab defaults, as before
  });

  it('accepts lower-case hex digits', () => {
    expect(
      notationResources({ ink: '#16191f', inkMuted: '#5a6272', staffLine: '#8c929c' })
        .staffLineColor,
    ).toBe('#8c929c');
  });

  it.each([
    [
      'a missing value',
      { ink: '#16191F', inkMuted: '#5A6272' },
      /notation\.staffLine must be a #RRGGBB colour, got undefined/,
    ],
    [
      'a short hex',
      { ...NOTATION, ink: '#000' },
      /notation\.ink must be a #RRGGBB colour, got "#000"/,
    ],
    [
      'an alpha channel',
      { ...NOTATION, inkMuted: '#5A6272FF' },
      /notation\.inkMuted must be a #RRGGBB/,
    ],
    ['a colour name', { ...NOTATION, staffLine: 'gray' }, /notation\.staffLine must be a #RRGGBB/],
    ['no hash', { ...NOTATION, ink: '16191F' }, /notation\.ink must be a #RRGGBB/],
    ['a number', { ...NOTATION, ink: 0x16191f }, /notation\.ink must be a #RRGGBB/],
    ['null', null, /notation must be an object/],
  ])('rejects %s with a TypeError', (_name, notation, message) => {
    expect(() => notationResources(notation as never)).toThrow(TypeError);
    expect(() => notationResources(notation as never)).toThrow(message);
  });

  it('applies the colours to the alphaTab API it creates', () => {
    const created: alphaTab.json.SettingsJson[] = [];
    const fake = fakeApi();
    createBrowserPlaybackWith(
      { container: CONTAINER, assetBaseUrl: ASSETS, notation: NOTATION },
      {
        createApi: (_container, settings) => {
          created.push(settings);
          return fake.api;
        },
        time: () => 0,
      },
    );
    expect(created).toEqual([browserSettings(ASSETS, NOTATION)]);
    expect(created[0]?.display?.resources?.staffLineColor).toBe('#8C929C');
  });

  it('invalid notation fails with a TypeError before any API is created', () => {
    let created = 0;
    expect(() =>
      createBrowserPlaybackWith(
        {
          container: CONTAINER,
          assetBaseUrl: ASSETS,
          notation: { ...NOTATION, staffLine: '#8C929' },
        },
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
    const { playback, deliver, calls, prepare } = setup();
    const load = playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    deliver();
    await load;
    expect(playback.controller.play()).toBe(true);
    await prepare(); // the first Play loads the Playback MIDI through alphaTab, then plays
    playback.controller.pause();
    playback.controller.stop();
    expect(
      calls.filter((call) => ['loadMidiForScore', 'play', 'pause', 'stop'].includes(call)),
    ).toEqual(['loadMidiForScore', 'play', 'pause', 'stop']);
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
      // NotationColors and the notation option are declared here too: plain strings, no alphaTab.
      const source = readFileSync(path.join(import.meta.dirname, file), 'utf8');
      expect(source, file).not.toContain('@coderline/alphatab');
    }
  });
});

describe('render progress (S3 browser benchmark; observation only)', () => {
  /** A load whose render the fake alphaTab answers with the given steps. */
  function rendered(s: ReturnType<typeof setup>) {
    const seen: string[] = [];
    const off = s.playback.onRender((p) =>
      seen.push(`${p.generation} ${p.stage}${p.selfStarted ? ' self' : ''} @${p.time}`),
    );
    return { seen, off };
  }

  it('a generation per render the controller requests; alphaTab steps carry it', () => {
    const clock = { now: 5 };
    const { container, parts } = surface();
    const s = setup(container, clock);
    const { seen } = rendered(s);
    expect(s.playback.renderGeneration).toBe(0);
    void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    expect(s.playback.renderGeneration).toBe(1);
    clock.now = 6;
    s.api.renderStarted.trigger(false);
    parts.push({ layoutResultId: 'a', top: 0, height: 300 });
    s.api.renderFinished.trigger({});
    parts[0] = { ...parts[0], renderedResultId: 'a', top: 0, height: 300 };
    clock.now = 9;
    s.api.renderer.partialRenderFinished.trigger({ id: 'a' });
    s.api.postRenderFinished.trigger();
    void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    expect(seen).toEqual([
      '1 requested @5',
      '1 started @6',
      '1 layout-finished @6',
      '1 partial-committed @9',
      '1 finished @9',
      '2 requested @9',
    ]);
  });

  it('a partial result that has no place in the current layout is not reported (stale)', () => {
    const { container, parts } = surface();
    const s = setup(container);
    const { seen } = rendered(s);
    parts.push({ layoutResultId: 'new', top: 0, height: 100 });
    s.api.renderer.partialRenderFinished.trigger({ id: 'old' }); // alphaTab drops it too
    expect(seen).toEqual([]);
  });

  it('a render alphaTab starts by itself (a resize) keeps the generation and is marked', () => {
    const s = setup();
    const { seen } = rendered(s);
    void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    s.api.renderStarted.trigger(false);
    s.api.postRenderFinished.trigger();
    s.api.renderStarted.trigger(true);
    s.api.postRenderFinished.trigger();
    expect(seen.map((line) => line.replace(/ @.*/, ''))).toEqual([
      '1 requested',
      '1 started',
      '1 finished',
      '1 started self',
      '1 finished self',
    ]);
  });

  it('listeners: a throwing one changes nothing, removal and dispose detach everything', () => {
    const s = setup();
    s.playback.onRender(() => {
      throw new Error('listener failed');
    });
    const { seen, off } = rendered(s);
    expect(() =>
      s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml')),
    ).not.toThrow();
    off();
    s.api.renderStarted.trigger(false);
    expect(seen).toHaveLength(1);
    s.playback.dispose();
    expect(s.listeners()).toBe(0);
    expect(s.playback.onRender(() => seen.push('after dispose'))).toBeTypeOf('function');
    s.api.postRenderFinished.trigger();
    expect(seen).toHaveLength(1);
    expect(s.playback.viewportRendered()).toBe(false);
  });

  it('viewportRendered: every on-screen part of the current layout shows its result', () => {
    const { container, parts } = surface();
    const s = setup(container);
    expect(s.playback.viewportRendered()).toBe(false); // no layout yet
    parts.push(
      { layoutResultId: 'a', top: 0, height: 400 },
      { layoutResultId: 'b', top: 400, height: 400 },
      { layoutResultId: 'c', top: 900, height: 400 }, // below the 800 px viewport
    );
    expect(s.playback.viewportRendered()).toBe(false);
    Object.assign(parts[0] ?? {}, { renderedResultId: 'a' });
    expect(s.playback.viewportRendered()).toBe(false);
    Object.assign(parts[1] ?? {}, { renderedResultId: 'b' });
    expect(s.playback.viewportRendered()).toBe(true); // c is off screen (lazy loading)
    Object.assign(parts[1] ?? {}, { layoutResultId: 'b2' }); // a new layout of that part
    expect(s.playback.viewportRendered()).toBe(false);
  });

  it('viewportRendered: false when no part of the layout is on screen (nothing is presented)', () => {
    const { container, parts } = surface();
    const s = setup(container);
    parts.push({ layoutResultId: 'a', renderedResultId: 'a', top: 900, height: 400 });
    expect(s.playback.viewportRendered()).toBe(false);
    Object.assign(parts[0] ?? {}, { top: 700 });
    expect(s.playback.viewportRendered()).toBe(true);
  });
});

describe('render readiness and render errors (D-3)', () => {
  /** Lets the controller see a settled promise. */
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const answerPlayer = (s: ReturnType<typeof setup>) => {
    s.api.midiLoaded.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: 2000,
      endTick: 3840,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120,
    });
    s.api.playerReady.trigger();
  };

  it('the player being ready is not enough: the load is ready once the score is drawn', async () => {
    const s = setup();
    let settled: unknown;
    void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml')).then((r) => {
      settled = r;
    });
    answerPlayer(s);
    await flush();
    expect(settled).toBeUndefined();
    expect(s.playback.controller.status).toBe('loading');
    expect(s.playback.controller.play()).toBe(false);
    s.draw();
    await flush();
    expect(settled).toMatchObject({ ok: true });
    expect(s.playback.controller.status).toBe('ready');
  });

  it('laid out is not drawn: the load waits until every on-screen part shows its drawing', async () => {
    const { container, parts } = surface();
    const s = setup(container);
    let settled: unknown;
    void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml')).then((r) => {
      settled = r;
    });
    answerPlayer(s);
    parts.push(
      { layoutResultId: 'a', top: 0, height: 300 },
      { layoutResultId: 'b', top: 300, height: 300 },
      { layoutResultId: 'c', top: 2000, height: 300 }, // below the 800 px viewport: drawn later
    );
    s.draw();
    await flush();
    expect(settled).toBeUndefined();
    parts[0] = { ...parts[0], top: 0, height: 300, renderedResultId: 'a' };
    s.api.renderer.partialRenderFinished.trigger({ id: 'a' });
    await flush();
    expect(settled).toBeUndefined();
    parts[1] = { ...parts[1], top: 300, height: 300, renderedResultId: 'b' };
    s.api.renderer.partialRenderFinished.trigger({ id: 'b' });
    await flush();
    expect(settled).toMatchObject({ ok: true });
  });

  describe('a part leaves the screen before alphaTab draws it (WebKit CI hang, 2026-12-27)', () => {
    /** A load that is laid out with one on-screen part alphaTab has not drawn. */
    const waitingLoad = async () => {
      const { container, parts } = surface();
      const s = setup(container);
      const result: { value?: unknown } = {};
      void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml')).then((r) => {
        result.value = r;
      });
      answerPlayer(s);
      const part = { layoutResultId: 'a', top: 790, height: 70 } as (typeof parts)[number];
      parts.push(part);
      s.draw();
      await flush();
      expect(result.value).toBeUndefined();
      expect(s.observers).toHaveLength(1);
      const [observer] = s.observers;
      if (!observer) throw new Error('nothing is observed');
      return { s, parts, part, result, observer };
    };

    it('the browser reports it off screen: the load is ready with no further alphaTab event', async () => {
      const { part, result, observer } = await waitingLoad();
      part.top = 820; // the page above the score grew by 30 px; the window is 800 px high
      observer.report(false);
      await flush();
      expect(result.value).toMatchObject({ ok: true });
      expect(observer.connected).toBe(false);
    });

    it('the browser’s report decides over the box: a part clipped by its scroll area is not drawn', async () => {
      const { result, observer } = await waitingLoad();
      observer.report(false);
      await flush();
      expect(result.value).toMatchObject({ ok: true });
    });

    it('reported on screen: the load still waits for the drawing', async () => {
      const { s, part, result, observer } = await waitingLoad();
      observer.report(true);
      await flush();
      expect(result.value).toBeUndefined();
      part.renderedResultId = 'a';
      s.api.renderer.partialRenderFinished.trigger({ id: 'a' });
      await flush();
      expect(result.value).toMatchObject({ ok: true });
      expect(observer.connected).toBe(false);
    });

    it('a new layout forgets the reports of the earlier one', async () => {
      const { s, parts, result, observer } = await waitingLoad();
      parts.push({ layoutResultId: 'b', top: 100, height: 70 });
      s.draw();
      expect(observer.connected).toBe(false);
      observer.report(false);
      await flush();
      expect(result.value).toBeUndefined();
      expect(s.observers).toHaveLength(2);
    });

    it('a newer load and dispose stop observing', async () => {
      const first = await waitingLoad();
      void first.s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
      expect(first.observer.connected).toBe(false);
      const second = await waitingLoad();
      second.s.playback.dispose();
      expect(second.observer.connected).toBe(false);
    });
  });

  it('drawn before the player answers: the load waits for the player, as before', async () => {
    const s = setup();
    let settled: unknown;
    void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml')).then((r) => {
      settled = r;
    });
    s.draw();
    await flush();
    expect(settled).toBeUndefined();
    answerPlayer(s);
    await flush();
    expect(settled).toMatchObject({ ok: true });
  });

  it('a finished render of another Score (an earlier view render) does not make the load ready', async () => {
    const s = setup();
    const first = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    s.deliver();
    expect(await first).toMatchObject({ ok: true });
    const earlier = s.api.score;
    let settled: unknown;
    void s.playback.controller.load(importFixture('mx01-notes-rests.musicxml')).then((r) => {
      settled = r;
    });
    answerPlayer(s);
    s.draw(earlier); // the worker finishes the render it was busy with first
    await flush();
    expect(settled).toBeUndefined();
    s.draw();
    await flush();
    expect(settled).toMatchObject({ ok: true });
  });

  it('a render worker error fails the load with render-failed and the worker’s message', async () => {
    const s = setup();
    const seen: string[] = [];
    s.playback.onRender((p) => seen.push(`${p.stage}${p.error ? `: ${p.error}` : ''}`));
    const load = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    answerPlayer(s);
    s.api.renderer.error.trigger(
      new TypeError("Cannot set properties of undefined (setting 'slurDestination')"),
    );
    const result = await load;
    expect(result).toMatchObject({ ok: false, reason: 'render-failed' });
    expect(!result.ok && result.detail).toBe(
      "The renderer failed: alphaTab could not draw the score: Cannot set properties of undefined (setting 'slurDestination')",
    );
    expect(s.playback.controller.status).toBe('failed');
    expect(s.playback.controller.play()).toBe(false);
    expect(seen.at(-1)).toBe(
      "failed: alphaTab could not draw the score: Cannot set properties of undefined (setting 'slurDestination')",
    );
  });

  it('the worker error of an overtaken load does not fail the newer load', async () => {
    const s = setup();
    const seen: string[] = [];
    s.playback.onRender((p) => seen.push(p.stage));
    const a = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    const b = s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
    expect(await a).toMatchObject({ ok: false, reason: 'superseded' });
    s.api.renderer.error.trigger(new Error('the first score could not be rebuilt')); // A's answer
    answerPlayer(s);
    answerPlayer(s);
    s.draw();
    expect(await b).toMatchObject({ ok: true });
    expect(seen).toContain('failed'); // reported, not dropped
  });

  it('a part drawn after the layout that fails fails a load still waiting for it', async () => {
    const { container, parts } = surface();
    const s = setup(container);
    const load = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    answerPlayer(s);
    parts.push({ layoutResultId: 'a', top: 0, height: 300 });
    s.draw();
    s.api.renderer.error.trigger(new Error('part a failed'));
    expect(await load).toMatchObject({ ok: false, reason: 'render-failed' });
  });

  it('after a failed render the next load succeeds (recovery)', async () => {
    const s = setup();
    const failing = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    answerPlayer(s); // the player loaded its MIDI; only the drawing failed
    s.api.renderer.error.trigger(new Error('worker failed'));
    expect(await failing).toMatchObject({ ok: false, reason: 'render-failed' });
    const next = s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
    s.deliver();
    expect(await next).toMatchObject({ ok: true });
    expect(s.playback.controller.status).toBe('ready');
  });

  it('latest load wins: the earlier one is superseded, its drawing never readies the later one', async () => {
    const s = setup();
    const a = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    const scoreA = s.api.score;
    const b = s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
    expect(await a).toMatchObject({ ok: false, reason: 'superseded' });
    answerPlayer(s); // the answer to A's MIDI load
    answerPlayer(s); // the answer to B's
    s.draw(scoreA);
    await flush();
    expect(s.playback.controller.status).toBe('loading');
    s.draw();
    expect(await b).toMatchObject({ ok: true });
  });

  it('a render error with no load waiting (a view change) is reported, the loaded score stays ready', async () => {
    const s = setup();
    const seen: string[] = [];
    s.playback.onRender((p) => seen.push(`${p.stage}${p.error ? `: ${p.error}` : ''}`));
    const load = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    s.deliver();
    expect(await load).toMatchObject({ ok: true });
    s.api.renderer.error.trigger(new Error('lazy part failed'));
    expect(seen.at(-1)).toBe('failed: alphaTab could not draw the score: lazy part failed');
    expect(s.playback.controller.status).toBe('ready');
  });

  describe('interleavings: every answer goes to the Score it belongs to (final review)', () => {
    const mx = () => importFixture('mx09-multiple-parts.musicxml');
    const mx1 = () => importFixture('mx01-notes-rests.musicxml');

    it('A, B and C in a row; C is drawn first, then A and B fail late: only C loads, nothing else fails', async () => {
      const s = setup();
      const seen: string[] = [];
      s.playback.onRender((p) => seen.push(p.stage));
      const a = s.playback.controller.load(mx());
      const scoreA = s.api.score;
      const b = s.playback.controller.load(mx1());
      const c = s.playback.controller.load(mx());
      expect(await a).toMatchObject({ reason: 'superseded' });
      expect(await b).toMatchObject({ reason: 'superseded' });
      answerPlayer(s);
      answerPlayer(s);
      answerPlayer(s);
      s.draw(); // C
      expect(await c).toMatchObject({ ok: true });
      s.draw(scoreA); // A late: changes nothing
      s.api.renderer.error.trigger(new Error('A failed late'));
      s.api.renderer.error.trigger(new Error('B failed late'));
      expect(s.playback.controller.status).toBe('ready');
      expect(seen.filter((stage) => stage === 'failed')).toHaveLength(2); // reported, not dropped
    });

    it('A, B and C; A and B fail in order, then C is drawn: C loads', async () => {
      const s = setup();
      void s.playback.controller.load(mx());
      void s.playback.controller.load(mx1());
      const c = s.playback.controller.load(mx());
      s.api.renderer.error.trigger(new Error('A'));
      s.api.renderer.error.trigger(new Error('B'));
      answerPlayer(s);
      answerPlayer(s);
      answerPlayer(s);
      s.draw();
      expect(await c).toMatchObject({ ok: true });
    });

    it('A, B and C; A and B fail, then C fails: C fails with its own error', async () => {
      const s = setup();
      void s.playback.controller.load(mx());
      void s.playback.controller.load(mx1());
      const c = s.playback.controller.load(mx());
      s.api.renderer.error.trigger(new Error('A'));
      s.api.renderer.error.trigger(new Error('B'));
      s.api.renderer.error.trigger(new Error('C'));
      expect(await c).toMatchObject({
        ok: false,
        reason: 'render-failed',
        detail: 'The renderer failed: alphaTab could not draw the score: C',
      });
    });

    it('known limit: an error from a part of the loaded Score drawn while the next load waits fails that load (loudly)', async () => {
      // alphaTab's worker errors carry no identity; a lazily drawn part has no request this
      // module sees. Such an error before B's first answer is taken as B's: B fails with
      // render-failed (the Studio then restores A). Never silent, never applied to A.
      const s = setup();
      const a = s.playback.controller.load(mx());
      s.deliver();
      expect(await a).toMatchObject({ ok: true });
      const b = s.playback.controller.load(mx1());
      s.api.renderer.error.trigger(new Error('a part of A'));
      expect(await b).toMatchObject({ ok: false, reason: 'render-failed' });
    });
  });

  describe('render gate: fonts and a measurable container (zero width)', () => {
    it('width 0: nothing is sent, the load stays loading (stage waiting: size); a width sends it once', async () => {
      const s = setup();
      const seen: string[] = [];
      s.playback.onRender((p) => seen.push(`${p.stage}${p.waitingFor ? `:${p.waitingFor}` : ''}`));
      s.api.container.width = 0;
      const box: { value?: unknown } = {};
      void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml')).then((v) => {
        box.value = v;
      });
      expect(s.rendered).toHaveLength(0);
      expect(seen).toEqual(['requested', 'waiting:size']);
      expect(s.playback.controller.status).toBe('loading');
      s.api.container.resize.trigger(); // a resize that is still 0 wide changes nothing
      expect(s.rendered).toHaveLength(0);
      s.api.container.width = 900;
      s.api.container.resize.trigger();
      expect(s.rendered).toHaveLength(1);
      s.deliver();
      await flush();
      expect(box.value).toMatchObject({ ok: true });
    });

    it('a newer load while the first waits for a width: only the newer Score is ever sent', async () => {
      const s = setup();
      s.api.container.width = 0;
      const a = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
      const b = s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
      expect(await a).toMatchObject({ reason: 'superseded' });
      s.api.container.width = 900;
      s.api.container.resize.trigger();
      expect(s.rendered).toHaveLength(1);
      s.deliver();
      expect(await b).toMatchObject({ ok: true });
    });

    it('a genuine error of the newer load is not swallowed after an earlier load waited for a width', async () => {
      const s = setup();
      s.api.container.width = 0;
      void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
      s.api.container.width = 900;
      const b = s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
      expect(s.rendered).toHaveLength(1); // only B was sent
      s.api.renderer.error.trigger(new Error('B cannot be rebuilt'));
      expect(await b).toMatchObject({ ok: false, reason: 'render-failed' });
    });

    it('fonts not loaded: two loads send only the latest, once, when the fonts are ready; its error fails it', async () => {
      const s = setup();
      const seen: string[] = [];
      s.playback.onRender((p) => seen.push(`${p.stage}${p.waitingFor ? `:${p.waitingFor}` : ''}`));
      s.api.uiFacade.canRender = false;
      const a = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
      const b = s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
      expect(await a).toMatchObject({ reason: 'superseded' });
      expect(seen).toContain('waiting:fonts');
      s.api.uiFacade.canRender = true;
      s.api.uiFacade.canRenderChanged.trigger();
      expect(s.rendered).toHaveLength(1);
      s.api.renderer.error.trigger(new Error('B cannot be rebuilt'));
      expect(await b).toMatchObject({ ok: false, reason: 'render-failed' });
    });

    it('while a load waits, Play and seek do not act on the previous document', async () => {
      const s = setup();
      const a = s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
      s.deliver();
      expect(await a).toMatchObject({ ok: true });
      s.api.container.width = 0;
      void s.playback.controller.load(importFixture('mx01-notes-rests.musicxml'));
      expect(s.playback.controller.status).toBe('loading');
      expect(s.playback.controller.play()).toBe(false);
      expect(s.playback.controller.seek(0)).toBe(false);
      expect(s.calls).not.toContain('play');
    });

    it('dispose while waiting sends nothing later and detaches the gate listeners', () => {
      const s = setup();
      s.api.container.width = 0;
      void s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
      s.playback.dispose();
      expect(s.listeners()).toBe(0);
      s.api.container.width = 900;
      s.api.container.resize.trigger();
      expect(s.rendered).toHaveLength(0);
    });
  });

  it('renderScore throwing on the main thread fails the load the same way', async () => {
    const s = setup();
    s.api.renderScore = () => {
      throw new Error('main thread failed');
    };
    const result = await s.playback.controller.load(importFixture('mx09-multiple-parts.musicxml'));
    expect(result).toMatchObject({
      ok: false,
      reason: 'render-failed',
      detail: 'The renderer failed: alphaTab could not draw the score: main thread failed',
    });
  });
});

describe('score view (Studio view mode; display only)', () => {
  /** A loaded document with three tracks (MHD ids). */
  async function three() {
    const s = setup();
    const doc = importFixture('mx09-multiple-parts.musicxml');
    const load = s.playback.controller.load(doc);
    s.api.renderStarted.trigger(false); // alphaTab starts the load's render
    s.deliver();
    await load;
    return { s, doc, ids: doc.tracks.map((track) => track.id) };
  }

  it('a load shows every track in document order (alphaTab "all tracks")', async () => {
    const { s, ids } = await three();
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(s.rendered.at(-1)?.tracks).toEqual([-1]);
    expect(s.playback.view).toEqual({
      layout: 'page',
      scale: 1,
      trackOrder: ids,
      hiddenTracks: [],
    });
  });

  it('hiding and reordering re-render the same Render Score: no reload, no MIDI', async () => {
    const { s, ids } = await three();
    const score = s.rendered.at(-1)?.score;
    s.calls.length = 0;
    const [first, second, ...rest] = ids;
    if (!first || !second) throw new Error('two tracks expected');
    expect(s.playback.setTrackView(ids, [first])).toBe(true);
    expect(s.rendered.at(-1)).toEqual({ score, tracks: [1, ...rest.map((_, i) => i + 2)] });
    expect(s.playback.setTrackView([second, first, ...rest], [])).toBe(true);
    expect(s.rendered.at(-1)?.tracks).toEqual([1, 0, ...rest.map((_, i) => i + 2)]);
    expect(s.playback.view).toMatchObject({
      trackOrder: [second, first, ...rest],
      hiddenTracks: [],
    });
    expect(s.calls.filter((c) => c === 'loadMidiForScore' || c === 'stop')).toEqual([]);
    expect(s.playback.controller.status).toBe('ready');
  });

  it('refuses a view that is not exactly the loaded tracks or hides every track', async () => {
    const { s, ids } = await three();
    const before = s.rendered.length;
    expect(s.playback.setTrackView(ids.slice(1), [])).toBe(false);
    expect(s.playback.setTrackView([...ids, 'other'], [])).toBe(false);
    expect(s.playback.setTrackView([ids[0] ?? '', ...ids.slice(0, -1)], [])).toBe(false);
    expect(s.playback.setTrackView(ids, ['other'])).toBe(false);
    expect(s.playback.setTrackView(ids, ids)).toBe(false);
    expect(s.rendered.length).toBe(before);
  });

  it('the same document id loaded again keeps the view; another document starts afresh', async () => {
    const { s, doc, ids } = await three();
    const hidden = ids[0] ?? '';
    s.playback.setTrackView(ids, [hidden]);
    const again = s.playback.controller.load(structuredClone(doc));
    s.deliver();
    await again;
    expect(s.playback.view.hiddenTracks).toEqual([hidden]);
    expect(s.rendered.at(-1)?.tracks).not.toEqual([-1]);
    const other = s.playback.controller.load({ ...structuredClone(doc), id: OTHER_ID });
    s.deliver();
    await other;
    expect(s.playback.view.hiddenTracks).toEqual([]);
    expect(s.rendered.at(-1)?.tracks).toEqual([-1]);
  });

  it('layout and zoom: settings applied, the shown Score rendered again; no MIDI; marked as not a load', async () => {
    const { s } = await three();
    const seen: string[] = [];
    s.playback.onRender((p) => seen.push(`${p.stage}${p.selfStarted ? ' self' : ''}`));
    s.calls.length = 0;
    s.playback.setLayout('horizontal');
    s.api.renderStarted.trigger(false);
    s.playback.setScale(1.5);
    s.playback.setLayout('horizontal'); // unchanged: nothing
    expect(s.calls).toEqual([
      'updateSettings 1 1',
      'render again',
      'updateSettings 1 1.5',
      'render again',
    ]);
    expect(seen).toEqual(['started self']);
    expect(s.playback.view).toMatchObject({ layout: 'horizontal', scale: 1.5 });
    expect(() => s.playback.setScale(0.1)).toThrow(RangeError);
    expect(() => s.playback.setScale(Number.NaN)).toThrow(RangeError);
    expect(s.playback.renderGeneration).toBe(1);
  });

  it('the scroll offset keeps room under a sticky bar when the page follows the cursor', () => {
    const s = setup();
    s.calls.length = 0;
    s.playback.setScrollOffset(96);
    expect(s.api.settings.player.scrollOffsetY).toBe(-96);
    s.playback.setScrollOffset(96); // unchanged: no settings update
    expect(s.calls.filter((c) => c.startsWith('updateSettings'))).toHaveLength(1);
    expect(() => s.playback.setScrollOffset(-1)).toThrow(RangeError);
    expect(() => s.playback.setScrollOffset(Number.NaN)).toThrow(RangeError);
  });

  it('before a load the view only stores settings; after dispose nothing happens', () => {
    const s = setup();
    s.playback.setScale(0.75);
    expect(s.calls).toEqual(['updateSettings 0 0.75']);
    expect(s.playback.setTrackView([], [])).toBe(false);
    s.playback.dispose();
    s.calls.length = 0;
    s.playback.setLayout('horizontal');
    expect(s.calls).toEqual([]);
  });
});
