// PlaybackController on alphaTab's own synthesizer (offline output, stepped by the test; no audio
// hardware, no browser). `offlineApi` reproduces alphaTab 1.9.0's MIDI load order around a real
// AlphaSynth, so channel mute, solo and volume act in alphaTab's synthesizer itself.
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { energy, loadPlayback, notes, offlineApi } from '../test-support/playback-midi.js';
import {
  brushDocument,
  melodicTracksDocument,
  pedalDocument,
  repeatAfterRepeatDocument,
} from '../test-support/playback-synthetic.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { createPlaybackController } from './controller.js';
import { allTracksRenderer } from './renderer.js';

const OTHER_ID = '0195f2a4-7c3e-7a10-9b2d-000000000002';

function session() {
  const offline = offlineApi();
  let time = 0;
  const controller = createPlaybackController({
    api: offline.api,
    renderer: allTracksRenderer(offline.api),
    time: () => time,
  });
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
  return { ...offline, controller, playThrough, now: () => time };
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
    expect(notes(item(loaded, 0))).toEqual(notes(loadPlayback(doc).file));
    expect(s.tickShifts).toEqual([0]);
    s.destroy();
  });
});

describe('PlaybackController on AlphaSynth: transport and clock', () => {
  it('plays to the end with the clock following the player, through a speed change', async () => {
    const s = session();
    await s.controller.load(melodicTracksDocument(1)); // one 4/4 bar at 120 bpm: 2000 ms
    expect(s.controller.status).toBe('ready');
    expect(s.controller.play()).toBe(true);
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
    s.controller.play();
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
    s.controller.play();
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
    s.controller.play();
    s.playThrough();
    const sameId = energy(s.rendered(), 0, 100);
    await s.controller.load({ ...structuredClone(doc), id: OTHER_ID });
    s.controller.play();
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
