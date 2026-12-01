// The PlaybackClock contract (MUSIC_ENGINE.md §3.6) as exported from the package entry point.
// Type-level checks: the contract has no runtime code. The behaviour is tested with the
// implementation in `music-engine` (src/playback/clock.test.ts).
import { describe, expectTypeOf, it } from 'vitest';
import type {
  PlaybackClock,
  PlaybackClockReading,
  PlaybackClockState,
  Unsubscribe,
} from '../index.js';

describe('PlaybackClock contract', () => {
  it('reads score time, ticks, transport, speed and state', () => {
    expectTypeOf<PlaybackClock['now']>().returns.toEqualTypeOf<PlaybackClockReading>();
    expectTypeOf<PlaybackClockReading>().toEqualTypeOf<{
      ms: number;
      tick: number;
      playing: boolean;
      speed: number;
      state: PlaybackClockState;
    }>();
    expectTypeOf<PlaybackClockState>().toEqualTypeOf<
      'stopped' | 'waiting' | 'playing' | 'paused'
    >();
  });

  it('notifies seeks with the new score time and returns an Unsubscribe', () => {
    expectTypeOf<PlaybackClock['onSeek']>().parameters.toEqualTypeOf<[(ms: number) => void]>();
    expectTypeOf<PlaybackClock['onSeek']>().returns.toEqualTypeOf<Unsubscribe>();
    expectTypeOf<Unsubscribe>().toEqualTypeOf<() => void>();
  });

  it('can be implemented without alphaTab, DOM or audio types', () => {
    const reading: PlaybackClockReading = {
      ms: 0,
      tick: 0,
      playing: false,
      speed: 1,
      state: 'stopped',
    };
    const clock: PlaybackClock = { now: () => reading, onSeek: () => () => {} };
    expectTypeOf(clock).toExtend<PlaybackClock>();
  });
});
