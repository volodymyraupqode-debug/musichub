// The audio-anchored clock (ADR-0004 Addendum 2; Option B tick interpolation). A fake time source
// makes every test deterministic: no real timers, browser APIs or audio.
import { readFileSync } from 'node:fs';
import type { PlaybackClock } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import * as entry from '../index.js';
import {
  AudioAnchoredClock,
  SLEW_RATE,
  SNAP_THRESHOLD_MS,
  positionUpdateIntervalMs,
  type ClockPosition,
} from './clock.js';

/** A clock on a fake page time that the test sets. */
function setup(end: number | null = 60_000) {
  let time = 0;
  const clock = new AudioAnchoredClock({ time: () => time });
  if (end !== null) clock.setScoreEnd({ ms: end, tick: 1_000_000 });
  const seeks: number[] = [];
  clock.onSeek((ms) => seeks.push(ms));
  return {
    clock,
    seeks,
    at(t: number) {
      time = t;
      return clock.now();
    },
    /** A position at page time t; the tick follows the S6 scenarios (120 bpm, 1.92 ticks/ms). */
    pos(t: number, currentTime: number, extra: Partial<ClockPosition> = {}) {
      time = t;
      return clock.position({
        currentTime,
        currentTick: Math.floor(currentTime * 1.92) + 1,
        isSeek: false,
        speed: 1,
        ...extra,
      });
    },
    transport(t: number, state: 'playing' | 'paused' | 'stopped') {
      time = t;
      clock.setTransport(state);
    },
    rate(t: number, ticksPerSecond: number | null) {
      time = t;
      return clock.setTickRate(ticksPerSecond);
    },
  };
}

// The S6 lifecycle scenarios (spikes/s6-audio-clock/src/clock.test.ts), same inputs and expected
// values, against the production clock. Scenario 16 compared a research "plain snap" policy that
// ADR-0004 Addendum 2 did not adopt; its inputs are kept and checked under the accepted policy.
// Scenario 17 (ticks) follows Option B: an explicit rate in ticks per second.
describe('S6 lifecycle scenarios', () => {
  it('1. count-in: playing without a main-playback anchor holds the start position', () => {
    const c = setup();
    c.transport(0, 'playing');
    expect(c.at(500)).toEqual({ ms: 0, tick: 0, playing: true, speed: 1, state: 'waiting' });
    expect(c.at(1500).ms).toBe(0);
  });

  it('2. the first valid anchor starts extrapolation', () => {
    const c = setup();
    c.transport(0, 'playing');
    expect(c.pos(2000, 10)).toBe('firstAnchor');
    expect(c.at(2000)).toMatchObject({ ms: 10, state: 'playing' });
  });

  it('3. interpolates between anchors at the playback speed', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    expect(c.at(105).ms).toBeCloseTo(5, 9);
    const half = setup();
    half.transport(0, 'playing');
    half.pos(100, 0, { speed: 0.5 });
    expect(half.at(110).ms).toBeCloseTo(5, 9); // 10 ms at speed 0.5 = 5 score ms
  });

  it('4. a correction below the threshold is slewed, without a visible jump', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    const before = c.at(110).ms; // 10
    expect(c.pos(110, 15)).toBe('slew'); // 5 ms ahead of the extrapolation
    expect(c.at(110).ms).toBeCloseTo(before, 9);
    expect(c.at(160).ms).toBeCloseTo(15 + 50, 9); // 5 ms absorbed after 50 ms at 10 %
    expect(c.at(140).ms).toBeCloseTo(15 + 30 - 2, 9); // 3 of 5 ms absorbed
    expect(c.seeks).toEqual([]);
  });

  it('5. a correction exactly at the threshold snaps', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    expect(c.pos(110, 40)).toBe('snap'); // extrapolated 10, anchor 40: 30 ms
    expect(c.at(110).ms).toBe(40);
    expect(c.seeks).toEqual([40]);
  });

  it('6. a large correction snaps (backwards too)', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    expect(c.pos(200, 20)).toBe('snap'); // extrapolated 100, anchor 20: -80 ms (delayed audio)
    expect(c.at(200).ms).toBe(20);
  });

  it('7. an explicit seek snaps and waits for the next anchor', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    expect(c.pos(150, 8000, { isSeek: true })).toBe('seek');
    expect(c.at(150)).toMatchObject({ ms: 8000, state: 'waiting', playing: true });
    expect(c.at(180).ms).toBe(8000);
    expect(c.pos(190, 8010)).toBe('firstAnchor');
    expect(c.at(200)).toMatchObject({ ms: 8020, state: 'playing' });
    expect(c.seeks).toEqual([8000]);
  });

  it('8. a speed change (alphaTab: seek with rescaled currentTime) keeps the score time', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 1000);
    const shown = c.at(200).ms; // 1100
    // updatePlaybackSpeed: timePosition × (old / new) → 1100 × (1 / 2) at speed 2.
    expect(c.pos(200, 550, { isSeek: true, speed: 2 })).toBe('seek');
    expect(c.at(200)).toMatchObject({ ms: shown, speed: 2, state: 'waiting' });
    c.pos(210, 555, { speed: 2 });
    expect(c.at(220).ms).toBeCloseTo(1110 + 20, 9); // 10 ms at speed 2
  });

  it("9. pause freezes the clock, then follows alphaTab's reset to the beat start", () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    c.transport(1300, 'paused');
    expect(c.at(1300)).toEqual({ ms: 1200, tick: 1, playing: false, speed: 1, state: 'paused' });
    expect(c.at(2000).ms).toBe(1200);
    c.pos(1301, 1000, { isSeek: true }); // _onPlayerStateChanged → beat start
    expect(c.at(1400)).toMatchObject({ ms: 1000, state: 'paused' });
  });

  it('10. resume waits for the first anchor, then extrapolates', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    c.transport(1300, 'paused');
    c.pos(1301, 1000, { isSeek: true });
    c.transport(5000, 'playing');
    expect(c.at(5010)).toMatchObject({ ms: 1000, state: 'waiting' });
    c.pos(5020, 1005);
    expect(c.at(5030)).toMatchObject({ ms: 1015, state: 'playing' });
  });

  it('11. stop freezes, then follows the reset to the start', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    c.transport(600, 'stopped');
    expect(c.at(700)).toMatchObject({ ms: 500, state: 'stopped', playing: false });
    c.pos(601, 0, { isSeek: true });
    expect(c.at(700)).toMatchObject({ ms: 0, state: 'stopped' });
  });

  it('12. never runs past the end of the score', () => {
    const c = setup(1000);
    c.transport(0, 'playing');
    c.pos(100, 990);
    expect(c.at(150).ms).toBe(1000);
  });

  it('13. loop: finished, seek to the start, restart from the next anchor', () => {
    const c = setup(1000);
    c.transport(0, 'playing');
    c.pos(100, 995);
    expect(c.at(200).ms).toBe(1000);
    c.pos(201, 0, { isSeek: true }); // checkForFinish (looping): tickPosition = startTick
    expect(c.at(205)).toMatchObject({ ms: 0, state: 'waiting' });
    c.pos(212, 3);
    expect(c.at(222).ms).toBe(13);
  });

  it('14. missing or delayed events: extrapolation continues, a late anchor corrects', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    expect(c.at(400).ms).toBe(300); // 300 ms without events
    expect(c.pos(400, 290)).toBe('slew'); // -10 ms
    expect(c.pos(700, 520)).toBe('snap'); // a stall: extrapolated ≈ 600, anchor 520
    expect(c.at(700).ms).toBe(520);
  });

  it('15. out-of-order, stale and duplicate events are rejected', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    c.pos(110, 10);
    expect(c.pos(110, 10)).toBe('rejectedDuplicate'); // WebKit: recorded duplicates
    expect(c.pos(105, 5)).toBe('rejectedOutOfOrder'); // older page time than the last accepted
    expect(c.pos(115, 5)).toBe('rejectedStale'); // later, but behind the last position
    expect(c.at(120).ms).toBeCloseTo(20, 9);
  });

  it('16. the spike\'s "plain snap" inputs: the accepted policy slews below 30 ms', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    expect(c.pos(110, 15)).toBe('slew'); // the research snap policy applied it at once
    expect(c.at(110).ms).toBeCloseTo(10, 9);
    expect(c.pos(120, 60)).toBe('snap'); // shown 21 (1 of the 5 ms absorbed), anchor 60: 39 ms
    expect(c.at(120).ms).toBe(60);
  });

  it('17. extrapolates ticks only with a supplied rate', () => {
    const c = setup();
    c.rate(0, 1920); // 120 bpm, 960 ticks per quarter, speed 1
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 1 });
    expect(c.at(200).tick).toBeCloseTo(1 + 192, 9);
    const n = setup();
    n.transport(0, 'playing');
    n.pos(100, 0, { currentTick: 1 });
    expect(n.at(200).tick).toBe(1);
  });
});

describe('tick interpolation with an explicit rate (Option B)', () => {
  it('interpolates between two positions and resets the origin at each position', () => {
    const c = setup();
    expect(c.rate(0, 1000)).toBe(true);
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 50 });
    expect(c.at(137).tick).toBe(50 + 37); // exact: 37 ms × 1000 ticks/s
    expect(c.at(150).tick).toBe(100);
    c.pos(150, 50, { currentTick: 96 }); // the player says 96: the origin moves there
    expect(c.at(150).tick).toBe(96);
    expect(c.at(175).tick).toBe(96 + 25);
  });

  it('uses the supplied effective rate as is: speed is not applied a second time', () => {
    const c = setup();
    c.rate(0, 3840); // 1920 ticks/s at the score tempo × speed 2, worked out by the driver
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 0, speed: 2 });
    const r = c.at(110);
    expect(r.ms).toBe(20); // 10 ms of page time at speed 2
    expect(r.tick).toBeCloseTo(38.4, 9); // 10 ms × 3840/s, not × 2 again (76.8)
  });

  it('keeps the tick separate from the score time', () => {
    const c = setup();
    c.rate(0, 1000);
    c.transport(0, 'playing');
    c.pos(100, 2000, { currentTick: 777, speed: 0.5 });
    expect(c.at(100)).toMatchObject({ ms: 1000, tick: 777 }); // ms = currentTime × speed
    expect(c.at(120)).toMatchObject({ ms: 1010, tick: 797 });
  });

  it('a rate change re-anchors at the current tick: no jump, then the new rate', () => {
    const c = setup();
    c.rate(0, 1920);
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 0 });
    const before = c.at(150).tick; // 96
    expect(c.rate(150, 960)).toBe(true); // a slower tempo from here
    expect(c.at(150).tick).toBe(before);
    expect(c.at(250).tick).toBeCloseTo(before + 96, 9);
    expect(c.at(250).ms).toBe(150); // the score time is not affected
  });

  it('removing the rate holds the tick where it is', () => {
    const c = setup();
    c.rate(0, 1000);
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 0 });
    expect(c.rate(130, null)).toBe(false);
    expect(c.at(130).tick).toBe(30);
    expect(c.at(500).tick).toBe(30);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'an invalid rate (%s) is no rate: the tick does not extrapolate',
    (rate) => {
      const c = setup();
      expect(c.rate(0, rate)).toBe(false);
      c.transport(0, 'playing');
      c.pos(100, 0, { currentTick: 10 });
      expect(c.at(300).tick).toBe(10);
    },
  );

  it('an invalid rate replaces a valid one', () => {
    const c = setup();
    c.rate(0, 1000);
    c.rate(0, Number.NaN);
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 10 });
    expect(c.at(300).tick).toBe(10);
  });

  it('does not extrapolate the tick before the first anchor, nor while paused or stopped', () => {
    const c = setup();
    c.rate(0, 1000);
    c.transport(0, 'playing');
    expect(c.at(400).tick).toBe(0); // waiting
    c.pos(500, 0, { currentTick: 5 });
    c.transport(600, 'paused');
    expect(c.at(600).tick).toBe(105);
    expect(c.at(900).tick).toBe(105);
    c.transport(1000, 'stopped');
    expect(c.at(2000).tick).toBe(105);
  });

  it('after a seek the tick holds at the seek position until the next position', () => {
    const c = setup();
    c.rate(0, 1000);
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 0 });
    c.pos(200, 4000, { currentTick: 7681, isSeek: true });
    expect(c.at(300).tick).toBe(7681);
    c.pos(310, 4010, { currentTick: 7700 });
    expect(c.at(320).tick).toBe(7710); // the rate persists across the seek
  });

  it('a slewed correction does not slew the tick: the tick takes the new position', () => {
    const c = setup();
    c.rate(0, 1000);
    c.transport(0, 'playing');
    c.pos(100, 0, { currentTick: 0 });
    expect(c.pos(110, 15, { currentTick: 12 })).toBe('slew');
    expect(c.at(110)).toMatchObject({ ms: 10, tick: 12 });
  });

  it('clamps the tick and the score time at the end, also after a rate change there', () => {
    let time = 0;
    const clock = new AudioAnchoredClock({ time: () => time });
    clock.setScoreEnd({ ms: 1000, tick: 1920 });
    clock.setTickRate(1920);
    clock.setTransport('playing');
    time = 100;
    clock.position({ currentTime: 990, currentTick: 1900, isSeek: false, speed: 1 });
    time = 200;
    expect(clock.now()).toMatchObject({ ms: 1000, tick: 1920 });
    clock.setTickRate(3840);
    time = 300;
    expect(clock.now()).toMatchObject({ ms: 1000, tick: 1920 });
  });
});

describe('audio anchoring and corrections', () => {
  it('uses the accepted thresholds', () => {
    expect(SNAP_THRESHOLD_MS).toBe(30);
    expect(SLEW_RATE).toBe(0.1);
  });

  it('the anchor is currentTime × speed', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 2000, { speed: 0.5 });
    expect(c.at(100).ms).toBe(1000);
  });

  it('slews just below 30 ms and snaps above it', () => {
    const below = setup();
    below.transport(0, 'playing');
    below.pos(100, 0);
    expect(below.pos(110, 39.9)).toBe('slew'); // 29.9 ms
    const above = setup();
    above.transport(0, 'playing');
    above.pos(100, 0);
    expect(above.pos(110, 40.1)).toBe('snap'); // 30.1 ms
  });

  it('measures the correction in playback milliseconds (score ms / speed)', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0, { speed: 2 });
    // Extrapolated 20 score ms; the anchor says 70: 50 score ms = 25 playback ms at speed 2.
    expect(c.pos(110, 35, { speed: 2 })).toBe('slew');
    // 10 % of elapsed playback time: after 100 ms at speed 2, 20 of the 50 score ms absorbed.
    expect(c.at(210).ms).toBeCloseTo(70 + 200 - 30, 9);
  });

  it('a slew is fully absorbed and then runs on the new anchor', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    c.pos(110, 15); // -5 ms offset, absorbed after 50 ms
    expect(c.at(1000).ms).toBe(15 + 890);
  });

  it('the first anchor after waiting is applied directly, without a seek notification', () => {
    const c = setup();
    c.transport(0, 'paused');
    c.pos(10, 1000, { isSeek: true });
    c.transport(20, 'playing');
    expect(c.pos(500, 1200)).toBe('firstAnchor');
    expect(c.at(500).ms).toBe(1200);
    expect(c.seeks).toEqual([1000]); // only the explicit seek
  });

  it('chooses the position update interval per engine', () => {
    expect(positionUpdateIntervalMs('webkit')).toBe(0);
    expect(positionUpdateIntervalMs('other')).toBe(10);
  });
});

describe('event ordering', () => {
  it('an event earlier in score time is stale and cannot move the clock backwards', () => {
    const c = setup();
    c.rate(0, 1000);
    c.transport(0, 'playing');
    c.pos(100, 100, { currentTick: 200 });
    const before = c.at(150);
    expect(c.pos(150, 90, { currentTick: 200 })).toBe('rejectedStale');
    expect(c.pos(150, 99.9, { currentTick: 300 })).toBe('rejectedStale'); // a higher tick too
    expect(c.at(150)).toEqual(before);
  });

  it('staleness is judged by score time only: a lower tick is accepted', () => {
    const later = setup();
    later.rate(0, 1000);
    later.transport(0, 'playing');
    later.pos(100, 100, { currentTick: 200 });
    expect(later.pos(110, 110, { currentTick: 150 })).toBe('slew'); // later score time
    expect(later.at(110).tick).toBe(150);
    const same = setup();
    same.rate(0, 1000);
    same.transport(0, 'playing');
    same.pos(100, 100, { currentTick: 200 });
    expect(same.pos(110, 100, { currentTick: 199 })).not.toMatch(/^rejected/); // same score time
    expect(same.at(110).tick).toBe(199);
  });

  it('out-of-order and duplicate events are still rejected after the score-time rule', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 100, { currentTick: 200 });
    expect(c.pos(90, 150, { currentTick: 300 })).toBe('rejectedOutOfOrder'); // earlier page time
    expect(c.pos(100, 100, { currentTick: 200 })).toBe('rejectedDuplicate');
  });

  it("accepts alphaTab's end clamp: same time, tick endTick + 1 → endTick", () => {
    // alphaTab 1.9.0: at exactly endTime the tick formula gives endTick + 1; past it the event is
    // clamped to (endTime, endTick) (alphaTab.core.mjs _createPositionChangedEventArgs).
    let time = 0;
    const clock = new AudioAnchoredClock({ time: () => time });
    clock.setScoreEnd({ ms: 4000.0000000000005, tick: 7680 });
    clock.setTickRate(1920);
    clock.setTransport('playing');
    const at = (t: number, currentTime: number, currentTick: number) => {
      time = t;
      return clock.position({ currentTime, currentTick, isSeek: false, speed: 1 });
    };
    expect(at(100, 3990, 7661)).toBe('firstAnchor');
    expect(at(110, 4000.0000000000005, 7681)).not.toMatch(/^rejected/);
    expect(at(120, 4000.0000000000005, 7680)).not.toMatch(/^rejected/);
    time = 130;
    expect(clock.now()).toMatchObject({ ms: 4000.0000000000005, tick: 7680 });
  });

  it('a seek may move back; a duplicate seek is ignored', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 5000);
    expect(c.pos(110, 0, { currentTick: 0, isSeek: true })).toBe('seek');
    expect(c.pos(110, 0, { currentTick: 0, isSeek: true })).toBe('rejectedDuplicate');
    expect(c.seeks).toEqual([0]);
  });

  it('accepts a position equal to a seek position as the first anchor', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 1000, { currentTick: 1921, isSeek: true });
    expect(c.pos(110, 1000, { currentTick: 1921 })).toBe('firstAnchor');
  });

  it('a rejected event changes nothing', () => {
    const c = setup();
    c.transport(0, 'playing');
    c.pos(100, 0);
    c.pos(200, 100);
    const before = c.at(200);
    c.pos(150, 999); // out of order
    expect(c.at(200)).toEqual(before);
  });

  it.each<[string, Partial<ClockPosition>]>([
    ['currentTime NaN', { currentTime: Number.NaN }],
    ['currentTick infinite', { currentTick: Number.POSITIVE_INFINITY }],
    ['speed 0', { speed: 0 }],
    ['negative speed', { speed: -1 }],
  ])('rejects an invalid position (%s)', (_name, extra) => {
    const c = setup();
    c.transport(0, 'playing');
    const position = { currentTime: 0, currentTick: 0, isSeek: false, speed: 1, ...extra };
    expect(c.clock.position(position)).toBe('rejectedInvalid');
    expect(c.at(100)).toMatchObject({ ms: 0, state: 'waiting' });
  });
});

describe('PlaybackClock contract', () => {
  it('is implemented by the clock', () => {
    const clock: PlaybackClock = new AudioAnchoredClock({ time: () => 0 });
    expect(clock.now()).toEqual({ ms: 0, tick: 0, playing: false, speed: 1, state: 'stopped' });
  });

  it('reports playing while waiting and playing, not while paused or stopped', () => {
    const c = setup();
    expect(c.at(0).playing).toBe(false);
    c.transport(0, 'playing');
    expect(c.at(0)).toMatchObject({ playing: true, state: 'waiting' });
    c.pos(10, 0);
    expect(c.at(10)).toMatchObject({ playing: true, state: 'playing' });
    c.transport(20, 'paused');
    expect(c.at(20)).toMatchObject({ playing: false, state: 'paused' });
  });

  it('onSeek listeners can be removed; removing twice is harmless', () => {
    const c = setup();
    const extra: number[] = [];
    const off = c.clock.onSeek((ms) => extra.push(ms));
    c.pos(10, 100, { isSeek: true });
    off();
    off();
    c.pos(20, 200, { isSeek: true });
    expect(extra).toEqual([100]);
    expect(c.seeks).toEqual([100, 200]);
  });

  it('without a score end the reading is not clamped', () => {
    const c = setup(null);
    c.transport(0, 'playing');
    c.pos(100, 0);
    expect(c.at(1_000_100).ms).toBe(1_000_000);
  });

  it('rejects an invalid score end', () => {
    const clock = new AudioAnchoredClock({ time: () => 0 });
    expect(() => clock.setScoreEnd({ ms: -1, tick: 0 })).toThrow(RangeError);
    expect(() => clock.setScoreEnd({ ms: 0, tick: Number.NaN })).toThrow(RangeError);
    clock.setScoreEnd(null);
  });

  it('stays internal: not exported from the package entry point', () => {
    expect(Object.keys(entry)).not.toContain('AudioAnchoredClock');
    expect(Object.keys(entry).some((name) => /clock/i.test(name))).toBe(false);
  });

  it('imports neither alphaTab nor anything but music-model types', () => {
    const source = readFileSync(new URL('./clock.ts', import.meta.url), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const imports = [...source.matchAll(/^import[\s\S]*?from '([^']+)';/gm)].map((m) => m[1]);
    expect(imports).toEqual(['@musichub/music-model']);
    expect(source).toMatch(/^import type \{/m);
    expect(code).not.toMatch(/performance\.now\(\)|Date\.now\(\)|setTimeout|requestAnimationFrame/);
  });
});
