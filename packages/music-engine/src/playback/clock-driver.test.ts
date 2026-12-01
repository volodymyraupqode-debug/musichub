// The clock driver: alphaTab player events → AudioAnchoredClock (MUSIC_ENGINE.md §5.1). Fake
// events for the rules, alphaTab's own AlphaSynth (offline output, stepped by the test) for the
// real event stream. Deterministic: a fake page time, no timers, browser or audio output.
import { readFileSync } from 'node:fs';
import * as alphaTab from '@coderline/alphatab';
import { PPQ } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import * as entry from '../index.js';
import { EmitterOfT, quietSettings, steppedSynth } from '../test-support/playback-midi.js';
import { AudioAnchoredClock } from './clock.js';
import {
  driveClock,
  eventSpeed,
  eventTicksPerSecond,
  type ClockDriverTarget,
  type PlayerPosition,
  type PlayerStateChange,
} from './clock-driver.js';

const PLAYING = alphaTab.synth.PlayerState.Playing;
const PAUSED = alphaTab.synth.PlayerState.Paused;

function setup() {
  let time = 0;
  const clock = new AudioAnchoredClock({ time: () => time });
  const api = {
    playerStateChanged: new EmitterOfT<PlayerStateChange>(),
    playerPositionChanged: new EmitterOfT<PlayerPosition>(),
    midiLoaded: new EmitterOfT<PlayerPosition>(),
  };
  const driver = driveClock(api, clock);
  const position = (t: number, e: Partial<PlayerPosition>) => {
    time = t;
    api.playerPositionChanged.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: 0,
      endTick: 0,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120,
      ...e,
    });
  };
  return {
    clock,
    api,
    driver,
    position,
    state: (t: number, state: alphaTab.synth.PlayerState, stopped = false) => {
      time = t;
      api.playerStateChanged.trigger({ state, stopped });
    },
    at: (t: number) => {
      time = t;
      return clock.now();
    },
  };
}

describe('clock driver: alphaTab events → clock', () => {
  it('maps player states to the transport', () => {
    const d = setup();
    d.state(0, PLAYING);
    expect(d.at(0).state).toBe('waiting');
    d.state(10, PAUSED);
    expect(d.at(10).state).toBe('paused');
    d.state(20, PLAYING);
    d.state(30, PAUSED, true);
    expect(d.at(30).state).toBe('stopped');
  });

  it('takes the speed and the effective tick rate from the event', () => {
    const d = setup();
    d.state(0, PLAYING);
    // 120 bpm at speed 1.5: alphaTab reports modifiedTempo 180.
    d.position(100, {
      currentTime: 1000,
      currentTick: 2881,
      originalTempo: 120,
      modifiedTempo: 180,
    });
    expect(d.at(100)).toMatchObject({ ms: 1500, tick: 2881, speed: 1.5 });
    // 10 ms of page time: 15 score ms; 180 bpm × 960 / 60 = 2880 ticks/s → 28.8 ticks.
    const r = d.at(110);
    expect(r.ms).toBeCloseTo(1515, 9);
    expect(r.tick).toBeCloseTo(2881 + 28.8, 9);
  });

  it('computes speed and rate per event; PPQ is the MHD PPQ', () => {
    expect(eventSpeed({ originalTempo: 90, modifiedTempo: 45 })).toBe(0.5);
    expect(eventSpeed({ originalTempo: 0, modifiedTempo: 45 })).toBeUndefined();
    expect(eventSpeed({ originalTempo: 90, modifiedTempo: Number.NaN })).toBeUndefined();
    expect(eventTicksPerSecond({ modifiedTempo: 60 })).toBe(PPQ);
    expect(eventTicksPerSecond({ modifiedTempo: 0 })).toBeNull();
  });

  it('a tempo change reaches the clock with the next event, without a tick jump', () => {
    const d = setup();
    d.state(0, PLAYING);
    d.position(100, { currentTime: 0, currentTick: 1 });
    d.position(110, { currentTime: 10, currentTick: 20, originalTempo: 60, modifiedTempo: 60 });
    expect(d.at(110).tick).toBe(20);
    expect(d.at(120).tick).toBeCloseTo(20 + 9.6, 9); // 60 bpm: 960 ticks/s
  });

  it('a speed change (alphaTab: a seek with rescaled time) keeps the score time', () => {
    const d = setup();
    d.state(0, PLAYING);
    d.position(100, { currentTime: 1000, currentTick: 1921 });
    const shown = d.at(200).ms; // 1100
    d.position(200, { currentTime: 550, currentTick: 2113, isSeek: true, modifiedTempo: 240 });
    expect(d.at(200)).toMatchObject({ ms: shown, speed: 2, state: 'waiting' });
    d.position(210, { currentTime: 555, currentTick: 2132, modifiedTempo: 240 });
    expect(d.at(220).ms).toBeCloseTo(1130, 9);
    expect(d.at(220).tick).toBeCloseTo(2132 + 38.4, 9); // 3840 ticks/s, speed not applied twice
  });

  it('an event without usable tempos is rejected as invalid and moves nothing', () => {
    const d = setup();
    d.state(0, PLAYING);
    d.position(100, { currentTime: 0, currentTick: 1 });
    d.position(110, { currentTime: 10, currentTick: 20, originalTempo: 0 });
    d.position(120, { currentTime: 20, currentTick: 39, modifiedTempo: Number.NaN });
    expect(d.driver.outcomes.get('rejectedInvalid')).toBe(2);
    expect(d.driver.outcomes.get('firstAnchor')).toBe(1);
  });

  it('sets the score end from the loaded MIDI (score ms at the load speed, ticks)', () => {
    const d = setup();
    // Loaded at speed 2: alphaTab reports the end in playback time (score 4000 ms → 2000 ms).
    d.api.midiLoaded.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: 2000,
      endTick: 7680,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 240,
    });
    d.state(0, PLAYING);
    d.position(100, { currentTime: 1990, currentTick: 7642, modifiedTempo: 240 });
    expect(d.at(1000)).toMatchObject({ ms: 4000, tick: 7680 });
  });

  it('an empty MIDI (the hook failed closed) holds the clock at 0', () => {
    const d = setup();
    d.api.midiLoaded.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: 0,
      endTick: 0,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120,
    });
    d.state(0, PLAYING);
    d.position(100, { currentTime: 0, currentTick: 0 });
    expect(d.at(5000)).toMatchObject({ ms: 0, tick: 0 });
  });

  it('an unusable end removes the clamp instead of guessing one', () => {
    const d = setup();
    d.api.midiLoaded.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: 100,
      endTick: 192,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120,
    });
    d.api.midiLoaded.trigger({
      currentTime: 0,
      currentTick: 0,
      endTime: Number.NaN,
      endTick: 192,
      isSeek: false,
      originalTempo: 120,
      modifiedTempo: 120,
    });
    d.state(0, PLAYING);
    d.position(100, { currentTime: 0, currentTick: 1 });
    expect(d.at(1100).ms).toBe(1000);
  });

  it('detach removes every listener, is idempotent, and nothing reaches the clock afterwards', () => {
    const d = setup();
    d.state(0, PLAYING);
    d.position(100, { currentTime: 0, currentTick: 1 });
    d.driver.detach();
    d.driver.detach();
    expect([
      d.api.playerStateChanged.size,
      d.api.playerPositionChanged.size,
      d.api.midiLoaded.size,
    ]).toEqual([0, 0, 0]);
    d.position(200, { currentTime: 5000, currentTick: 9601, isSeek: true });
    d.state(300, PAUSED, true);
    expect(d.at(300)).toMatchObject({ ms: 200, state: 'playing' }); // still the old anchor
  });

  it('a second driver on another clock is independent', () => {
    const d = setup();
    const other = new AudioAnchoredClock({ time: () => 0 });
    const second = driveClock(d.api, other);
    second.detach();
    d.state(0, PLAYING);
    d.position(100, { currentTime: 0, currentTick: 1 });
    expect(d.at(100).state).toBe('playing');
    expect(other.now().state).toBe('stopped');
  });

  it("accepts the real AlphaTabApi's events (compile-time check)", () => {
    const asTarget = (api: alphaTab.AlphaTabApi): ClockDriverTarget => api;
    expect(typeof asTarget).toBe('function');
  });

  it('stays internal and imports no browser time source', () => {
    expect(Object.keys(entry).some((name) => /clock|drive/i.test(name))).toBe(false);
    const source = readFileSync(new URL('./clock-driver.ts', import.meta.url), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(
      /performance\.now|Date\.now|setTimeout|requestAnimationFrame|playbackSpeed/,
    );
  });
});

/** MIDI generated by alphaTab from alphaTex (the driver is independent of how MIDI is built). */
function midiOf(tex: string): alphaTab.midi.MidiFile {
  const settings = quietSettings();
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex, settings);
  const file = new alphaTab.midi.MidiFile();
  new alphaTab.midi.MidiFileGenerator(
    score,
    settings,
    new alphaTab.midi.AlphaSynthMidiFileHandler(file),
  ).generate();
  return file;
}

describe("clock driver on alphaTab's AlphaSynth (offline, real event stream)", () => {
  // Two bars at 120 bpm, then two at 60 bpm.
  const TEX = '\\tempo 120 . :4 c4 c4 c4 c4 | c4 c4 c4 c4 | \\tempo 60 c4 c4 c4 c4 | c4 c4 c4 c4';

  it("alphaTab's MIDI division is the MHD PPQ", () => {
    expect(midiOf(TEX).division).toBe(PPQ);
  });

  it('follows the player through a tempo change, a speed change and the end', () => {
    const { synth, step, destroy } = steppedSynth();
    let time = 0;
    const clock = new AudioAnchoredClock({ time: () => time });
    const target: ClockDriverTarget = {
      playerStateChanged: synth.stateChanged,
      playerPositionChanged: synth.positionChanged,
      midiLoaded: synth.midiLoaded,
    };
    // Registered before the driver: reads the clock's prediction before the event is applied.
    const errors: { tick: number; ms: number; tempo: number }[] = [];
    let previous: PlayerPosition | undefined;
    synth.positionChanged.on((e) => {
      const before = clock.now();
      if (previous && !e.isSeek && !previous.isSeek && before.state === 'playing') {
        if (e.modifiedTempo === previous.modifiedTempo && e.currentTime < e.endTime) {
          errors.push({
            tick: Math.abs(before.tick - e.currentTick),
            ms: Math.abs(before.ms - e.currentTime * (e.modifiedTempo / e.originalTempo)),
            tempo: e.modifiedTempo,
          });
        }
      }
      previous = e;
    });
    const driver = driveClock(target, clock);
    const file = midiOf(TEX);
    synth.loadMidiFile(file);
    expect(synth.play()).toBe(true);
    const scoreEndMs = 2 * 2000 + 2 * 4000;
    let changedSpeed = false;
    let maxMs = 0;
    for (let i = 0; i < 20_000; i++) {
      const elapsed = step((ms) => {
        time += ms;
      });
      maxMs = Math.max(maxMs, clock.now().ms);
      if (!changedSpeed && clock.now().ms > 5000) {
        // A speed change at 5 s of score time (bar 3, 60 bpm): alphaTab rescales and seeks.
        const shown = clock.now().ms;
        synth.playbackSpeed = 2;
        changedSpeed = true;
        expect(clock.now().ms).toBeCloseTo(shown, 6); // continuous at the seek
      }
      if (elapsed === 0) break;
    }
    driver.detach();
    destroy();
    expect(changedSpeed).toBe(true);
    // Predictions within one tempo: under one tick (alphaTab truncates and adds one) and exact ms.
    expect(errors.length).toBeGreaterThan(100);
    expect(Math.max(...errors.map((e) => e.tick))).toBeLessThan(1);
    expect(Math.max(...errors.map((e) => e.ms))).toBeLessThan(1e-6);
    // Effective tempos seen: 120 (bars 1–2), 60 (bar 3 before the speed change), 120 (60 × 2).
    expect(new Set(errors.map((e) => e.tempo))).toEqual(new Set([120, 60]));
    expect(driver.outcomes.get('rejectedInvalid')).toBeUndefined();
    expect(driver.outcomes.get('rejectedStale')).toBeUndefined();
    expect(maxMs).toBeLessThanOrEqual(scoreEndMs + 1e-6);
  });
});
