// PlaybackController orchestration with a fake AlphaTabApi (MUSIC_ENGINE.md §5; ADR-0002
// A30–A32). The fake generates MIDI with alphaTab's real generator and fires `midiLoad`
// synchronously, as alphaTab does; `deliver()` stands for the worker's later `midiLoaded` and
// `readyForPlayback`. Behaviour that depends on alphaTab's synthesizer is in
// `controller-offline.test.ts`.
import type * as alphaTab from '@coderline/alphatab';
import type { MhdDocument, Track } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_ID } from '../test-support/fixtures.js';
import {
  Emitter,
  EmitterOfT,
  notes,
  quietSettings,
  renderMidi,
} from '../test-support/playback-midi.js';
import {
  manyTracksDocument,
  melodicTracksDocument,
  repeatAfterRepeatDocument,
} from '../test-support/playback-synthetic.js';
import type { PlayerPosition, PlayerStateChange } from './clock-driver.js';
import { createPlaybackController, type ControllerTarget } from './controller.js';
import type { RenderRequest, ScoreRenderer } from './controller-types.js';
import * as entry from '../index.js';
import { allTracksRenderer, renderScoreOf, type RenderTarget } from './renderer.js';

const OTHER_ID = '0195f2a4-7c3e-7a10-9b2d-000000000002';

function fakeApi() {
  const calls: string[] = [];
  const files: alphaTab.midi.MidiFile[] = [];
  const state = { ready: true, playResult: true as boolean | undefined };
  let speed = 1;
  let tick = 0;
  const api = {
    score: null as alphaTab.model.Score | null,
    settings: quietSettings(),
    player: {
      applyTranspositionPitches: (pitches: Map<number, number>) => {
        calls.push(`pitches ${JSON.stringify([...pitches])}`);
      },
      setChannelVolume: (channel: number, volume: number) => {
        calls.push(`volume ${channel} ${volume}`);
      },
      setChannelMute: (channel: number, mute: boolean) => {
        calls.push(`mute ${channel} ${mute}`);
      },
      setChannelSolo: (channel: number, solo: boolean) => {
        calls.push(`solo ${channel} ${solo}`);
      },
      resetChannelStates: () => {
        calls.push('reset');
      },
    },
    midiLoad: new EmitterOfT<alphaTab.midi.MidiFile>(),
    playerReady: new Emitter(),
    midiLoaded: new EmitterOfT<PlayerPosition>(),
    playerStateChanged: new EmitterOfT<PlayerStateChange>(),
    playerPositionChanged: new EmitterOfT<PlayerPosition>(),
    get isReadyForPlayback() {
      return state.ready;
    },
    get tickPosition() {
      return tick;
    },
    set tickPosition(value: number) {
      calls.push(`seek ${value}`);
      tick = value;
    },
    get playbackSpeed() {
      return speed;
    },
    set playbackSpeed(value: number) {
      calls.push(`speed ${value}`);
      speed = value;
    },
    play: () => {
      calls.push('play');
      return state.playResult;
    },
    pause: () => {
      calls.push('pause');
    },
    stop: () => {
      calls.push('stop');
    },
    renderScore(score: alphaTab.model.Score) {
      calls.push('render');
      api.score = score;
      const midi = renderMidi(score, api.settings);
      files.push(midi.file);
      api.midiLoad.trigger(midi.file);
    },
  } satisfies ControllerTarget & { renderScore: (score: alphaTab.model.Score) => void };
  /** The worker's answer to the last MIDI load: `midiLoaded`, then `readyForPlayback`. */
  const deliver = (endTime = 2000, endTick = 3840) => {
    api.midiLoaded.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime,
      endTick,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120 * speed,
    });
    if (state.ready) api.playerReady.trigger();
  };
  return { api, calls, files, state, deliver };
}

function setup(renderer?: (api: ReturnType<typeof fakeApi>['api']) => ScoreRenderer) {
  let time = 0;
  const fake = fakeApi();
  const requests: RenderRequest[] = [];
  const base = renderer ? renderer(fake.api) : allTracksRenderer(fake.api);
  const controller = createPlaybackController({
    api: fake.api,
    renderer: {
      render: (request) => {
        requests.push(request);
        return base.render(request);
      },
    },
    time: () => time,
  });
  const position = (t: number, e: Partial<PlayerPosition>) => {
    time = t;
    fake.api.playerPositionChanged.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: 2000,
      endTick: 3840,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120,
      ...e,
    });
  };
  const playing = (t: number) => {
    time = t;
    fake.api.playerStateChanged.trigger({ state: 1, stopped: false });
  };
  const at = (t: number) => {
    time = t;
    return controller.clock.now();
  };
  return { ...fake, controller, requests, position, playing, at };
}

/** Channel state after the log: mute and solo since the last reset, the last volume per channel. */
function channelState(calls: string[]) {
  const mute = new Map<number, boolean>();
  const solo = new Map<number, boolean>();
  const volume = new Map<number, number>();
  for (const call of calls) {
    const [kind, channel, value] = call.split(' ');
    if (kind === 'reset') {
      mute.clear();
      solo.clear();
    } else if (kind === 'mute') mute.set(Number(channel), value === 'true');
    else if (kind === 'solo') solo.set(Number(channel), value === 'true');
    else if (kind === 'volume') volume.set(Number(channel), Number(value));
  }
  const on = (map: Map<number, boolean>) =>
    [...map]
      .filter(([, v]) => v)
      .map(([c]) => c)
      .sort((a, b) => a - b);
  return { muted: on(mute), soloed: on(solo), volume };
}

const flush = () => Promise.resolve().then(() => undefined);

/** The element at `index`; a test failure instead of a non-null assertion. */
function item<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new Error(`no item ${index}`);
  return value;
}

function withMixer(doc: MhdDocument, index: number, mixer: Partial<Track['mixer']>): MhdDocument {
  const copy = structuredClone(doc);
  const track = copy.tracks[index];
  if (!track) throw new Error(`no track ${index}`);
  track.mixer = { ...track.mixer, ...mixer };
  return copy;
}

const idOf = (doc: MhdDocument, index: number): string => {
  const track = doc.tracks[index];
  if (!track) throw new Error(`no track ${index}`);
  return track.id;
};

async function loaded(s: ReturnType<typeof setup>, doc: MhdDocument) {
  const result = s.controller.load(doc);
  s.deliver();
  await flush();
  return result;
}

describe('PlaybackController: renderer boundary and load', () => {
  it('builds both Scores, renders through the injected renderer and waits for the player', async () => {
    const s = setup();
    const doc = melodicTracksDocument(2);
    const result = s.controller.load(doc);
    expect(s.requests).toHaveLength(1);
    expect(s.requests[0]).toMatchObject({ documentId: DOCUMENT_ID, document: doc });
    expect(s.controller.status).toBe('loading'); // MIDI rewritten, worker not answered yet
    expect(s.controller.play()).toBe(false);
    s.deliver();
    await expect(result).resolves.toMatchObject({ ok: true, documentId: DOCUMENT_ID });
    expect(s.controller.status).toBe('ready');
    // The rendered Score is the Render Score (every track), the player got the Playback MIDI.
    expect(renderScoreOf(item(s.requests, 0).score).tracks).toHaveLength(2);
    expect(notes(item(s.files, 0)).length).toBeGreaterThan(0);
  });

  it('works with any ScoreRenderer, including an asynchronous one', async () => {
    const s = setup((api) => ({
      render: async (request) => {
        await flush();
        api.renderScore(renderScoreOf(request.score));
      },
    }));
    const result = s.controller.load(melodicTracksDocument(1));
    await flush();
    await flush();
    s.deliver();
    await expect(result).resolves.toMatchObject({ ok: true });
  });

  it('a renderer that throws or rejects fails the load; play stays refused', async () => {
    const throwing = setup(() => ({
      render: () => {
        throw new Error('no canvas');
      },
    }));
    await expect(throwing.controller.load(melodicTracksDocument(1))).resolves.toMatchObject({
      ok: false,
      reason: 'render-failed',
      detail: 'The renderer failed: no canvas',
    });
    expect(throwing.controller.status).toBe('failed');
    expect(throwing.controller.play()).toBe(false);
    const rejecting = setup(() => ({ render: () => Promise.reject(new Error('lost context')) }));
    await expect(rejecting.controller.load(melodicTracksDocument(1))).resolves.toMatchObject({
      ok: false,
      reason: 'render-failed',
    });
  });

  it('an invalid document fails without rendering or touching the player', async () => {
    const s = setup();
    await loaded(s, melodicTracksDocument(1));
    const callsBefore = s.calls.length;
    const invalid = { ...melodicTracksDocument(1), tracks: [] };
    await expect(s.controller.load(invalid)).resolves.toMatchObject({
      ok: false,
      reason: 'invalid-document',
    });
    expect(s.requests).toHaveLength(1);
    expect(s.calls.length).toBe(callsBefore);
    expect(s.controller.status).toBe('ready'); // the loaded document is still playable
  });

  it('fails closed when alphaTab loads MIDI for a Score this load did not build', async () => {
    const s = setup((api) => ({
      render: () => {
        api.renderScore(renderScoreOf(item(s2.requests, 0).score)); // a Score of another controller
      },
    }));
    const s2 = setup();
    void s2.controller.load(melodicTracksDocument(1));
    const result = s.controller.load(melodicTracksDocument(1));
    s.deliver();
    await expect(result).resolves.toMatchObject({ ok: false, reason: 'playback-failed' });
    expect(item(s.files, 0).tracks).toHaveLength(0); // the hook emptied the Render MIDI
    expect(s.controller.status).toBe('failed');
    expect(s.controller.play()).toBe(false);
  });

  it('a later load supersedes an unfinished one', async () => {
    const s = setup();
    const first = s.controller.load(melodicTracksDocument(1));
    const second = s.controller.load(melodicTracksDocument(2));
    await expect(first).resolves.toMatchObject({ ok: false, reason: 'superseded' });
    s.deliver(); // the first load's midiLoaded: not current yet
    expect(s.controller.status).toBe('loading');
    s.deliver();
    await expect(second).resolves.toMatchObject({ ok: true });
  });

  it('waits for readyForPlayback when the player is not ready at midiLoaded', async () => {
    const s = setup();
    s.state.ready = false;
    const result = s.controller.load(melodicTracksDocument(1));
    s.deliver();
    expect(s.controller.status).toBe('loading');
    expect(s.controller.play()).toBe(false);
    s.state.ready = true;
    s.api.playerReady.trigger();
    await expect(result).resolves.toMatchObject({ ok: true });
  });

  it('reports the Playback Score policy diagnostics (repeat order, A29)', async () => {
    const s = setup();
    const result = await loaded(s, repeatAfterRepeatDocument());
    expect(result.ok && result.diagnostics.map((d) => d.feature)).toEqual(['masterBar.repeatEnd']);
    expect(s.controller.diagnostics.map((d) => d.feature)).toEqual(['masterBar.repeatEnd']);
  });
});

describe('PlaybackController: transport', () => {
  it('delegates play, pause, stop, seek and speed once ready', async () => {
    const s = setup();
    await loaded(s, melodicTracksDocument(1));
    s.calls.length = 0;
    expect(s.controller.play()).toBe(true);
    s.controller.pause();
    s.controller.stop();
    expect(s.controller.seek(960)).toBe(true);
    s.controller.setSpeed(0.5);
    expect(s.calls).toEqual(['play', 'pause', 'stop', 'seek 960', 'speed 0.5']);
    expect(s.controller.speed).toBe(0.5);
  });

  it("returns false when alphaTab's play() refuses", async () => {
    const s = setup();
    await loaded(s, melodicTracksDocument(1));
    s.state.playResult = false;
    expect(s.controller.play()).toBe(false);
    s.state.playResult = undefined;
    expect(s.controller.play()).toBe(false);
  });

  it('rejects invalid seeks and speeds', async () => {
    const s = setup();
    expect(s.controller.seek(0)).toBe(false); // nothing loaded
    await loaded(s, melodicTracksDocument(1));
    expect(s.controller.seek(-1)).toBe(false);
    expect(s.controller.seek(Number.NaN)).toBe(false);
    expect(() => s.controller.setSpeed(0.2)).toThrow(RangeError);
    expect(() => s.controller.setSpeed(2.5)).toThrow(RangeError);
    expect(s.controller.speed).toBe(1);
  });
});

describe('PlaybackController: clock', () => {
  it('feeds the clock from the current load, with the rate from each event', async () => {
    const s = setup();
    await loaded(s, melodicTracksDocument(1));
    s.playing(0);
    s.position(100, { currentTime: 0, currentTick: 1, originalTempo: 120, modifiedTempo: 240 });
    expect(s.at(110)).toMatchObject({ ms: 20, speed: 2, state: 'playing' });
    expect(s.at(110).tick).toBeCloseTo(1 + 38.4, 9); // 3840 ticks/s, speed applied once
  });

  it('a load is a seek to 0; events of the old MIDI cannot reach the new clock', async () => {
    const s = setup();
    const seeks: number[] = [];
    s.controller.clock.onSeek((ms) => seeks.push(ms));
    await loaded(s, melodicTracksDocument(1));
    s.playing(0);
    s.position(100, { currentTime: 500, currentTick: 961 });
    expect(s.at(100).ms).toBe(500);
    const second = s.controller.load(melodicTracksDocument(2));
    expect(seeks.at(-1)).toBe(0);
    // Still in flight from the old MIDI, then the new load's stop: refused until midiLoaded.
    s.position(110, { currentTime: 510, currentTick: 980 });
    s.api.playerStateChanged.trigger({ state: 0, stopped: true });
    expect(s.at(120)).toMatchObject({ ms: 0, tick: 0, state: 'stopped' });
    s.deliver();
    await second;
    s.playing(200);
    s.position(210, { currentTime: 0, currentTick: 1 });
    expect(s.at(220)).toMatchObject({ ms: 10, state: 'playing' });
  });

  it('the score end comes from the loaded MIDI; an empty MIDI holds at 0', async () => {
    const s = setup();
    const result = s.controller.load(melodicTracksDocument(1));
    s.deliver(0, 0); // what alphaTab reports for an emptied MIDI
    await result;
    s.playing(0);
    s.position(100, { currentTime: 0, currentTick: 0 });
    expect(s.at(5000)).toMatchObject({ ms: 0, tick: 0 });
  });

  it('the public clock object is stable across loads', async () => {
    const s = setup();
    const clock = s.controller.clock;
    await loaded(s, melodicTracksDocument(1));
    await loaded(s, melodicTracksDocument(2));
    expect(s.controller.clock).toBe(clock);
  });
});

describe('PlaybackController: settings follow the MHD document id (owner decision 2)', () => {
  it('reloading the same id keeps overrides and speed; removed tracks lose theirs', async () => {
    const s = setup();
    const doc = melodicTracksDocument(3);
    await loaded(s, doc);
    s.controller.setTrackMix(idOf(doc, 0), { mute: true });
    s.controller.setTrackMix(idOf(doc, 2), { volume: 0.1 });
    s.controller.setSpeed(1.5);
    // An edit removed track 2; same document id.
    const edited = { ...structuredClone(doc), tracks: structuredClone(doc.tracks.slice(0, 2)) };
    await loaded(s, edited);
    expect(s.controller.trackMix(idOf(doc, 0))).toMatchObject({ mute: true });
    expect(s.controller.speed).toBe(1.5);
    expect(s.api.playbackSpeed).toBe(1.5);
    // Track 2 comes back: its override is gone.
    await loaded(s, doc);
    expect(s.controller.trackMix(idOf(doc, 2))).toMatchObject({ volume: 0.75 });
  });

  it('another document id resets overrides and speed to the document defaults', async () => {
    const s = setup();
    const doc = melodicTracksDocument(2);
    await loaded(s, doc);
    s.controller.setTrackMix(idOf(doc, 0), { mute: true, solo: true, volume: 0 });
    s.controller.setSpeed(0.5);
    await loaded(s, { ...structuredClone(doc), id: OTHER_ID });
    expect(s.controller.trackMix(idOf(doc, 0))).toMatchObject({
      mute: false,
      solo: false,
      volume: 0.75,
    });
    expect(s.controller.speed).toBe(1);
    expect(s.api.playbackSpeed).toBe(1);
  });

  it('settings change only when a load reaches the player (a failed load keeps them)', async () => {
    const s = setup();
    const doc = melodicTracksDocument(2);
    await loaded(s, doc);
    s.controller.setTrackMix(idOf(doc, 0), { mute: true });
    await s.controller.load({ ...structuredClone(doc), id: OTHER_ID, tracks: [] }); // invalid
    expect(s.controller.trackMix(idOf(doc, 0))).toMatchObject({ mute: true });
  });

  it('resets every channel and re-applies the settings after each MIDI load', async () => {
    const s = setup();
    const doc = melodicTracksDocument(2);
    await loaded(s, doc);
    s.controller.setTrackMix(idOf(doc, 1), { mute: true });
    const channel = s.controller.trackMix(idOf(doc, 1));
    expect(channel).toMatchObject({ mute: true, playable: true });
    expect(channelState(s.calls).muted).toEqual([2, 3]); // track 1: channels 2/3 (P2 pairs)
    s.calls.length = 0;
    await loaded(s, { ...structuredClone(doc), id: OTHER_ID });
    const reset = s.calls.indexOf('reset');
    expect(reset).toBeGreaterThanOrEqual(0);
    expect(s.calls.slice(0, reset).some((call) => call.startsWith('mute'))).toBe(false);
    expect(channelState(s.calls).muted).toEqual([]);
    // After a reset the hook re-applies the Playback transposition pitches.
    expect(s.calls[reset + 1]).toMatch(/^pitches /);
  });
});

describe('PlaybackController: shared channels (owner decision 3, P3, P4)', () => {
  // manyTracksDocument: 0–6 melodic, 7 Drums 1, 8–15 melodic, 16 program 3 (shares with 3),
  // 17 Drums 2 (channel 9), 18 program 99 (excluded).
  const doc = manyTracksDocument();
  const drums1 = idOf(doc, 7);
  const drums2 = idOf(doc, 17);

  it('mute: the last sharer in document order decides, with a diagnostic', async () => {
    const s = setup();
    await loaded(s, withMixer(doc, 7, { mute: true }));
    expect(channelState(s.calls).muted).toEqual([]);
    const conflict = s.controller.diagnostics.find((d) => d.feature === 'track.mixer.mute');
    expect(conflict).toMatchObject({
      code: 'engine-policy',
      severity: 'warning',
      aspect: 'playback',
      mhdIds: [drums1, drums2],
    });
    const t = setup();
    await loaded(t, withMixer(doc, 17, { mute: true }));
    expect(channelState(t.calls).muted).toEqual([9]);
  });

  it('solo: the same rule', async () => {
    const s = setup();
    await loaded(s, withMixer(doc, 17, { solo: true }));
    expect(channelState(s.calls).soloed).toEqual([9]);
    expect(s.controller.diagnostics.find((d) => d.feature === 'track.mixer.solo')).toMatchObject({
      mhdIds: [drums1, drums2],
    });
    const t = setup();
    await loaded(t, withMixer(doc, 7, { solo: true }));
    expect(channelState(t.calls).soloed).toEqual([]);
  });

  it('a melodic shared channel follows the same rule', async () => {
    const s = setup();
    await loaded(s, withMixer(doc, 16, { mute: true }));
    const shared = s.controller.trackMix(idOf(doc, 16))?.channelSharers ?? [];
    expect(shared).toEqual([idOf(doc, 3), idOf(doc, 16)]);
    expect(s.controller.diagnostics.some((d) => d.feature === 'track.mixer.mute')).toBe(true);
    expect(channelState(s.calls).muted.length).toBeGreaterThan(0);
  });

  it('volume keeps the existing precedence: the last sharer wins, no diagnostic', async () => {
    const s = setup();
    await loaded(s, withMixer(withMixer(doc, 7, { volume: 0.25 }), 17, { volume: 1 }));
    expect(channelState(s.calls).volume.get(9)).toBe(1);
    expect(s.controller.diagnostics.some((d) => d.feature === 'track.mixer.volume')).toBe(false);
  });

  it('a session change applies to every sharer (P4), so it creates no conflict', async () => {
    const s = setup();
    await loaded(s, doc);
    expect(s.controller.setTrackMix(drums1, { mute: true })).toEqual({
      status: 'applied',
      affectedTrackIds: [drums1, drums2],
    });
    expect(s.controller.trackMix(drums2)).toMatchObject({ mute: true });
    expect(channelState(s.calls).muted).toEqual([9]);
    expect(s.controller.diagnostics.some((d) => d.feature === 'track.mixer.mute')).toBe(false);
    s.controller.setTrackMix(drums2, { volume: 0.5 });
    expect(channelState(s.calls).volume.get(9)).toBe(0.5);
    expect(s.controller.clearTrackMix(drums1).status).toBe('applied');
    expect(s.controller.trackMix(drums2)).toMatchObject({ mute: false, volume: 0.75 });
    expect(channelState(s.calls).muted).toEqual([]);
  });

  it('an excluded track causes no channel operation', async () => {
    const s = setup();
    await loaded(s, doc);
    const excluded = idOf(doc, 18);
    s.calls.length = 0;
    expect(s.controller.setTrackMix(excluded, { mute: true, volume: 0 })).toEqual({
      status: 'excluded',
      affectedTrackIds: [],
    });
    expect(s.calls).toEqual([]);
    expect(s.controller.trackMix(excluded)).toMatchObject({
      playable: false,
      mute: true,
      channelSharers: [],
    });
  });

  it('unknown tracks and invalid volumes', async () => {
    const s = setup();
    expect(s.controller.setTrackMix(drums1, { mute: true }).status).toBe('unknown');
    await loaded(s, doc);
    expect(s.controller.setTrackMix('NOPE00000000', { mute: true }).status).toBe('unknown');
    expect(() => s.controller.setTrackMix(drums1, { volume: 1.5 })).toThrow(RangeError);
    expect(() => s.controller.setTrackMix(drums1, { volume: Number.NaN })).toThrow(RangeError);
  });
});

describe('PlaybackController: lifecycle', () => {
  it('repeated loads keep one listener set; dispose removes all and is idempotent', async () => {
    const s = setup();
    for (let i = 0; i < 5; i++) await loaded(s, melodicTracksDocument(1 + (i % 2)));
    expect(s.api.midiLoad.size).toBe(2); // hook + controller
    expect(s.api.midiLoaded.size).toBe(2); // controller + one clock driver
    expect(s.api.playerPositionChanged.size).toBe(1);
    expect(s.api.playerStateChanged.size).toBe(1);
    expect(s.api.playerReady.size).toBe(2); // hook + controller
    s.controller.dispose();
    s.controller.dispose();
    expect(
      [
        s.api.midiLoad,
        s.api.midiLoaded,
        s.api.playerPositionChanged,
        s.api.playerStateChanged,
        s.api.playerReady,
      ].map((e) => e.size),
    ).toEqual([0, 0, 0, 0, 0]);
    expect(s.controller.status).toBe('disposed');
  });

  it('after dispose: no rewrite, no clock movement, everything refused', async () => {
    const s = setup();
    await loaded(s, melodicTracksDocument(1));
    s.playing(0);
    s.position(100, { currentTime: 0, currentTick: 1 });
    s.controller.dispose();
    expect(s.at(500)).toMatchObject({ ms: 0, tick: 0, state: 'stopped' });
    s.position(600, { currentTime: 500, currentTick: 961 });
    expect(s.at(600).ms).toBe(0);
    s.calls.length = 0;
    expect(s.controller.play()).toBe(false);
    expect(s.controller.seek(0)).toBe(false);
    s.controller.pause();
    s.controller.stop();
    s.controller.setSpeed(1);
    expect(s.calls).toEqual([]);
    await expect(s.controller.load(melodicTracksDocument(1))).resolves.toMatchObject({
      reason: 'disposed',
    });
    // The hook is detached: a MIDI load alphaTab still makes is not rewritten.
    s.api.renderScore(renderScoreOf(item(s.requests, 0).score));
    expect(s.files.at(-1)?.tracks.length).toBeGreaterThan(0);
  });

  it('dispose during a load resolves it as disposed', async () => {
    const s = setup();
    const result = s.controller.load(melodicTracksDocument(1));
    s.controller.dispose();
    await expect(result).resolves.toMatchObject({ ok: false, reason: 'disposed' });
    s.deliver();
    expect(s.controller.status).toBe('disposed');
  });

  it('the hook microtask after a load ends with the controller settings applied', async () => {
    const s = setup();
    const doc = melodicTracksDocument(2);
    await loaded(s, withMixer(doc, 0, { volume: 0.5, mute: true }));
    await flush();
    const state = channelState(s.calls);
    expect(state.muted).toEqual([0, 1]);
    expect(state.volume.get(0)).toBe(0.5);
    expect(s.calls.at(-1)).toMatch(/^volume /);
  });
});

describe('PlaybackController: boundaries', () => {
  it('the real AlphaTabApi satisfies the controller and renderer targets (compile-time)', () => {
    const asTarget = (api: alphaTab.AlphaTabApi): ControllerTarget & RenderTarget => api;
    expect(typeof asTarget).toBe('function');
  });

  it('only contract types and the MHD-typed functions are public: no internal factory, renderer or alphaTab value', () => {
    expect(Object.keys(entry).sort()).toEqual([
      'DIAGNOSTIC_CODES',
      'buildNoteEvents',
      'createBrowserPlayback',
      'exportGp7',
      'importScore',
    ]);
  });
});
