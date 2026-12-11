// PlaybackController on alphaTab's own synthesizer (offline output, stepped by the test; no audio
// hardware, no browser). `offlineApi` reproduces alphaTab 1.9.0's MIDI load order around a real
// AlphaSynth, so channel mute, solo and volume act in alphaTab's synthesizer itself.
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import {
  energy,
  loadPlayback,
  notes,
  offlineApi,
  yieldSchedule,
} from '../test-support/playback-midi.js';
import {
  brushDocument,
  melodicTracksDocument,
  pedalDocument,
  repeatAfterRepeatDocument,
} from '../test-support/playback-synthetic.js';
import {
  s5CombinationScenarios,
  s5Corpus,
  s5OrderScenarios,
  s5SurfaceScenarios,
} from '../test-support/s5-corpus.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { createPlaybackController } from './controller.js';
import { allTracksRenderer } from './renderer.js';

const OTHER_ID = '0195f2a4-7c3e-7a10-9b2d-000000000002';

function session() {
  const offline = offlineApi();
  const timers = yieldSchedule();
  let time = 0;
  const controller = createPlaybackController({
    api: offline.api,
    renderer: allTracksRenderer(offline.api),
    time: () => time,
    schedule: timers.schedule,
  });
  /** Play; the first Play of a document builds and loads its Playback MIDI first (ADR-0008). */
  const play = async () => {
    const accepted = controller.play();
    await timers.settle();
    return accepted;
  };
  /** Plays to the end (or `limit` ms), advancing the page time with the audio. */
  const playThrough = (limit = 60_000, each?: (ms: number) => void) => {
    let played = 0;
    while (played < limit) {
      const ms = offline.step((chunk) => {
        time += chunk;
      });
      if (ms === 0) break;
      played += ms;
      each?.(played);
    }
    return played;
  };
  return { ...offline, controller, playThrough, play, settle: timers.settle, now: () => time };
}

const ids = (doc: MhdDocument) => doc.tracks.map((track) => track.id);

/** The element at `index`; a test failure instead of a non-null assertion. */
function item<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new Error(`no item ${index}`);
  return value;
}

describe('PlaybackController on AlphaSynth: Playback MIDI unchanged', () => {
  it.each([
    [
      'sustain pedal (whole keyboard track)',
      () =>
        pedalDocument([
          {
            bars: [
              [60, 62, 64, 65],
              [67, 67, 67, 67],
            ],
            pedal: { 0: [[0, 1, 'down']], 1: [[1, 2, 'up']] },
          },
        ]),
    ],
    ['brush default (P1)', brushDocument],
    ['repeat order (A29)', repeatAfterRepeatDocument],
  ])('%s: the player gets exactly the Playback MIDI of PR 4c', async (_name, make) => {
    const s = session();
    const loaded: Parameters<Parameters<typeof s.midiLoad.on>[0]>[0][] = [];
    s.midiLoad.on((file) => loaded.push(file));
    const doc = make();
    await expect(s.controller.load(doc)).resolves.toMatchObject({ ok: true });
    expect(loaded).toHaveLength(1);
    expect(notes(item(loaded, 0))).toEqual([]); // the load: silenced (ADR-0008)
    expect(await s.play()).toBe(true);
    expect(loaded).toHaveLength(2); // the first Play's own load
    expect(notes(item(loaded, 1))).toEqual(notes(loadPlayback(doc).file));
    expect(s.tickShifts).toEqual([0, 0]);
    s.destroy();
  });
});

describe('PlaybackController on AlphaSynth: transport and clock', () => {
  it('plays to the end with the clock following the player, through a speed change', async () => {
    const s = session();
    await s.controller.load(melodicTracksDocument(1)); // one 4/4 bar at 120 bpm: 2000 ms
    expect(s.controller.status).toBe('ready');
    expect(await s.play()).toBe(true);
    const readings: number[] = [];
    let changed = false;
    s.playThrough(10_000, () => {
      const reading = s.controller.clock.now();
      readings.push(reading.ms);
      if (!changed && reading.ms > 800) {
        changed = true;
        s.controller.setSpeed(2);
        expect(s.controller.clock.now().ms).toBeCloseTo(reading.ms, 6); // continuous at the seek
      }
    });
    expect(changed).toBe(true);
    expect(Math.max(...readings)).toBeLessThanOrEqual(2000 + 1e-6);
    // Never backwards until the end; then alphaTab finishes, stops and resets the position to 0.
    const top = readings.indexOf(Math.max(...readings));
    expect(readings[top]).toBeCloseTo(2000, 6);
    for (let i = 1; i <= top; i++) {
      expect(item(readings, i)).toBeGreaterThanOrEqual(item(readings, i - 1) - 1e-6);
    }
    expect(s.controller.clock.now()).toMatchObject({ ms: 0, state: 'stopped' });
    s.destroy();
  });

  it('pause holds the clock; play resumes it', async () => {
    const s = session();
    await s.controller.load(melodicTracksDocument(1));
    await s.play();
    s.playThrough(500);
    s.controller.pause();
    const held = s.controller.clock.now();
    expect(held.state).toBe('paused');
    s.playThrough(200);
    expect(s.controller.clock.now().ms).toBe(held.ms);
    expect(s.controller.play()).toBe(true);
    s.playThrough(300);
    expect(s.controller.clock.now().ms).toBeGreaterThan(held.ms);
    s.destroy();
  });
});

describe('PlaybackController on AlphaSynth: mute, solo and volume', () => {
  /** Energy of a full play of two simultaneous tracks after `mix`. */
  async function play(mix: (c: ReturnType<typeof session>['controller'], t: string[]) => void) {
    const s = session();
    const doc = melodicTracksDocument(2);
    await s.controller.load(doc);
    mix(s.controller, ids(doc));
    await s.play();
    s.playThrough();
    const result = energy(s.rendered(), 0, 3);
    s.destroy();
    return result;
  }

  it('mute, solo and volume act in the synthesizer', async () => {
    const both = await play(() => {});
    const onlyFirst = await play((c, t) => c.setTrackMix(item(t, 1), { mute: true }));
    const soloFirst = await play((c, t) => c.setTrackMix(item(t, 0), { solo: true }));
    const silentSecond = await play((c, t) => c.setTrackMix(item(t, 1), { volume: 0 }));
    const none = await play((c, t) => {
      c.setTrackMix(item(t, 0), { mute: true });
      c.setTrackMix(item(t, 1), { mute: true });
    });
    expect(both).toBeGreaterThan(onlyFirst);
    expect(onlyFirst).toBeGreaterThan(0);
    expect(soloFirst).toBeCloseTo(onlyFirst, 6);
    expect(silentSecond).toBeCloseTo(onlyFirst, 6);
    expect(none).toBe(0);
  });

  it('switching documents leaves no channel muted; reloading the same id keeps the mute', async () => {
    const s = session();
    const doc = melodicTracksDocument(2);
    await s.controller.load(doc);
    for (const id of ids(doc)) s.controller.setTrackMix(id, { mute: true });
    await s.controller.load(structuredClone(doc)); // same id: still muted
    await s.play();
    s.playThrough();
    const sameId = energy(s.rendered(), 0, 100);
    await s.controller.load({ ...structuredClone(doc), id: OTHER_ID });
    await s.play();
    s.playThrough();
    const total = energy(s.rendered(), 0, 100);
    expect(sameId).toBe(0);
    expect(total).toBeGreaterThan(0); // the other document plays
    s.destroy();
  });
});

describe('PlaybackController on AlphaSynth: fail closed', () => {
  it('MIDI of a Score without a build is emptied: failed, nothing plays, the clock stays at 0', async () => {
    const s = session();
    const foreign = toAlphaTab(melodicTracksDocument(1));
    if (!foreign.ok) throw new Error('setup');
    const controller = createPlaybackController({
      api: s.api,
      renderer: { render: () => s.api.renderScore(foreign.score) },
      time: s.now,
    });
    await expect(controller.load(melodicTracksDocument(1))).resolves.toMatchObject({
      ok: false,
      reason: 'playback-failed',
    });
    expect(controller.play()).toBe(false);
    s.playThrough(1000);
    expect(controller.clock.now()).toMatchObject({ ms: 0, tick: 0 });
    expect(energy(s.rendered(), 0, 100)).toBe(0);
    controller.dispose();
    s.controller.dispose();
    s.destroy();
  });
});

describe('PlaybackController on AlphaSynth: lazy Playback MIDI (ADR-0008)', () => {
  it('every S5 scenario: the score end the player reports is the same before and after the first Play', async () => {
    const scenarios = [
      ...s5Corpus(),
      ...s5OrderScenarios(),
      ...s5SurfaceScenarios(),
      ...s5CombinationScenarios(),
    ];
    const s = session();
    const ends: { endTime: number; endTick: number }[] = [];
    s.synth.midiLoaded.on((e) => ends.push({ endTime: e.endTime, endTick: e.endTick }));
    const loaded: Parameters<Parameters<typeof s.midiLoad.on>[0]>[0][] = [];
    s.midiLoad.on((file) => loaded.push(file));
    for (const scenario of scenarios) {
      const before = ends.length;
      const result = await s.controller.load(scenario.doc);
      expect(result.ok, scenario.name).toBe(true);
      expect(await s.play(), scenario.name).toBe(true);
      s.controller.pause();
      expect(ends.length - before, scenario.name).toBe(2); // the load, then the first Play
      const [atLoad, atPlay] = [item(ends, before), item(ends, before + 1)];
      expect(atLoad.endTick, scenario.name).toBe(atPlay.endTick);
      // Equal up to the order of alphaTab's per-event time sums (score-end.test.ts).
      expect(Math.abs(atLoad.endTime - atPlay.endTime), scenario.name).toBeLessThanOrEqual(1e-9);
      // The player plays exactly the eager Playback MIDI.
      expect(notes(item(loaded, loaded.length - 1)), scenario.name).toEqual(
        notes(loadPlayback(scenario.doc).file),
      );
    }
    expect(scenarios.length).toBeGreaterThanOrEqual(45);
    s.destroy();
  }, 60_000); // ≈ 3 s locally (45 loads and first Plays on the offline synthesizer)

  it('plays a repeat to the end; Play again replays from the start without a new preparation', async () => {
    const s = session();
    let prepared = 0;
    s.midiLoad.on(() => prepared++);
    await s.controller.load(repeatAfterRepeatDocument());
    expect(await s.play()).toBe(true);
    const first = s.playThrough();
    expect(s.controller.clock.now()).toMatchObject({ ms: 0, state: 'stopped' }); // the end
    expect(s.controller.audio.state).toBe('idle');
    expect(await s.play()).toBe(true);
    const second = s.playThrough();
    expect(prepared).toBe(2); // the load and the first Play only
    expect(second).toBeCloseTo(first, 0);
    s.destroy();
  }, 60_000); // ≈ 3.4 s locally (two full plays rendered by the offline synthesizer)

  it('a seek before the first Play: the synthesizer plays from there', async () => {
    const s = session();
    const twoBars = pedalDocument([
      {
        bars: [
          [60, 62, 64, 65],
          [67, 67, 67, 67],
        ],
      },
    ]); // two 4/4 bars at 120 bpm: 4000 ms
    await s.controller.load(twoBars);
    expect(s.controller.seek(3840)).toBe(true); // the second bar
    expect(await s.play()).toBe(true);
    // alphaTab seeks through milliseconds and reports the tick back (as for any seek).
    expect(Math.abs(s.synth.tickPosition - 3840)).toBeLessThanOrEqual(5);
    const played = s.playThrough();
    expect(played).toBeGreaterThan(1500); // one bar, not two and not none
    expect(played).toBeLessThan(2500);
    s.destroy();
  });
});

describe('PlaybackController on AlphaSynth: loop, count-in and metronome (Studio view mode)', () => {
  const twoBars = () =>
    pedalDocument([
      {
        bars: [
          [60, 62, 64, 65],
          [67, 67, 67, 67],
        ],
      },
    ]); // two 4/4 bars at 120 bpm: 4000 ms, 7680 ticks

  it('an enabled loop keeps playing its range; disabled, the score plays to its end', async () => {
    const s = session();
    await s.controller.load(twoBars());
    expect(s.controller.setLoop({ startTick: 3840, endTick: 7680, enabled: true })).toEqual({
      ok: true,
    });
    const ticks: number[] = [];
    // Positions while playing (seek events of the first Play's MIDI load are not playback).
    s.synth.positionChanged.on((e) => {
      if (!e.isSeek) ticks.push(e.currentTick);
    });
    expect(await s.play()).toBe(true);
    const played = s.playThrough(7000);
    expect(played).toBeGreaterThanOrEqual(7000); // never reached the end: it loops
    expect(ticks.length).toBeGreaterThan(0);
    expect(Math.min(...ticks)).toBeGreaterThanOrEqual(3840 - 5);
    expect(Math.max(...ticks)).toBeLessThanOrEqual(7680);
    s.controller.pause();
    s.controller.setLoop({ startTick: 3840, endTick: 7680, enabled: false });
    s.controller.stop();
    expect(await s.play()).toBe(true);
    expect(s.playThrough(20_000)).toBeLessThan(5000); // the whole score, then the end
    s.destroy();
  }, 60_000);

  it('count-in: one bar of clicks before the score; the score then starts where it was', async () => {
    const s = session();
    await s.controller.load(twoBars());
    s.controller.setCountIn(true);
    let firstMainPosition = Number.NaN;
    s.synth.positionChanged.on((e) => {
      if (!e.isSeek && Number.isNaN(firstMainPosition)) firstMainPosition = s.now();
    });
    expect(await s.play()).toBe(true);
    const played = s.playThrough(20_000);
    expect(firstMainPosition).toBeGreaterThanOrEqual(1900); // one 2000 ms bar of count-in
    expect(played).toBeGreaterThan(5900); // count-in + the 4000 ms score
    s.destroy();
  }, 60_000);

  it('the metronome adds clicks to the audio; switched off, it adds none', async () => {
    const energyWith = async (on: boolean) => {
      const s = session();
      await s.controller.load(twoBars());
      s.controller.setMetronome(on);
      await s.play();
      s.playThrough();
      const result = energy(s.rendered(), 0, 100);
      s.destroy();
      return result;
    };
    const off = await energyWith(false);
    const on = await energyWith(true);
    expect(on).toBeGreaterThan(off);
  }, 60_000);
});
