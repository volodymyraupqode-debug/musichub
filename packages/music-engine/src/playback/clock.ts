// The audio-anchored playback clock (MUSIC_ENGINE.md §5.1; ADR-0004 Addendum 2; tick interpolation
// by an explicitly supplied rate, owner decision 2026-12-02, Option B). Internal to music-engine:
// the future `PlaybackController` feeds it from alphaTab's player events and hands it to consumers
// as the `PlaybackClock` contract of music-model. Pure TypeScript: no alphaTab, no DOM, no timers;
// the time source is injected.
//
// Re-implemented from the decision text; the S6 research model (`spikes/s6-audio-clock/src/
// clock.ts`) and its lifecycle scenarios were used as evidence and test reference only.
//
// Units:
// - Page time `t` (the time source, `performance.now()` in a browser) in milliseconds.
// - alphaTab's `currentTime` is playback time at the current speed; the score-time anchor is
//   `currentTime × speed` (score milliseconds at speed 1). alphaTab rescales `currentTime` on a
//   speed change and reports it as a seek, so the product stays continuous.
// - alphaTab's `currentTick` is an integer, truncated and offset by one tick; converting ticks to
//   time needs the tempo map, so the tick anchor is kept separately and never derived from time.
// - The tick rate is supplied by the driver in score ticks per second of page time at the current
//   playback speed (the effective rate). The clock never multiplies it by the speed again and
//   never guesses it: without a valid rate the tick holds at its anchor.
import type {
  PlaybackClock,
  PlaybackClockReading,
  PlaybackClockState,
  Unsubscribe,
} from '@musichub/music-model';

/** A correction of this many playback milliseconds or more snaps; a smaller one is slewed. */
export const SNAP_THRESHOLD_MS = 30;
/** A slewed correction is absorbed at this fraction of the elapsed playback time (10 %). */
export const SLEW_RATE = 0.1;

/** Monotonic page time in milliseconds (in a browser: `() => performance.now()`). */
export type TimeSource = () => number;

/** One alphaTab `playerPositionChanged` event, with the playback speed in force when it came. */
export type ClockPosition = {
  /** Playback time in milliseconds at the current speed (alphaTab `currentTime`). */
  currentTime: number;
  /** The player's tick position (alphaTab `currentTick`). */
  currentTick: number;
  /** alphaTab `isSeek`: a seek, a loop restart, a speed change or a pause/stop position reset. */
  isSeek: boolean;
  /** `playbackSpeed` (> 0). */
  speed: number;
};

/** alphaTab `playerStateChanged`: playing, paused, or stopped. */
export type TransportState = 'playing' | 'paused' | 'stopped';

/** End of the score: the clock never reads past either value. */
export type ScoreEnd = { ms: number; tick: number };

/** What the clock did with a position. */
export type PositionOutcome =
  /** The first main-playback position after play, resume or a seek: extrapolation starts. */
  | 'firstAnchor'
  /** A correction below the threshold, absorbed gradually. */
  | 'slew'
  /** A correction at or above the threshold, applied at once. */
  | 'snap'
  /** An explicit seek: the reading jumps and holds until the next position. */
  | 'seek'
  /** Paused or stopped: the held reading follows the position. */
  | 'held'
  /** Earlier page time than the last accepted position. */
  | 'rejectedOutOfOrder'
  /** Not a seek, but earlier in score time than the last accepted position. */
  | 'rejectedStale'
  /** Identical to the last accepted position. */
  | 'rejectedDuplicate'
  /** A non-finite value or a speed that is not positive. */
  | 'rejectedInvalid';

/** alphaTab `player.positionUpdateIntervalInMilliseconds` per engine (ADR-0004 Addendum 2). */
export function positionUpdateIntervalMs(engine: 'webkit' | 'other'): 0 | 10 {
  return engine === 'webkit' ? 0 : 10;
}

type Accepted = ClockPosition & { t: number; scoreMs: number };

export class AudioAnchoredClock implements PlaybackClock {
  private readonly time: TimeSource;
  private state: PlaybackClockState = 'stopped';
  private speed = 1;
  /** The reading while not extrapolating (stopped, paused, waiting). */
  private held = { ms: 0, tick: 0 };
  /** Score-time anchor while playing. */
  private anchor: { t: number; ms: number; speed: number } | undefined;
  /** Remaining slew correction (display minus anchor, score ms) at `offsetT`. */
  private offset = 0;
  private offsetT = 0;
  /** Tick interpolation origin while playing. */
  private tickAnchor: { t: number; tick: number } | undefined;
  /** Effective tick rate in ticks per second of page time; undefined = none. */
  private ticksPerSecond: number | undefined;
  private end: ScoreEnd | undefined;
  private last: Accepted | undefined;
  private readonly seekListeners = new Set<(ms: number) => void>();

  constructor(options: { time: TimeSource }) {
    this.time = options.time;
  }

  now(): PlaybackClockReading {
    const { ms, tick } = this.read(this.time());
    const state = this.state;
    return {
      ms,
      tick,
      playing: state === 'waiting' || state === 'playing',
      speed: this.speed,
      state,
    };
  }

  onSeek(listener: (ms: number) => void): Unsubscribe {
    // A wrapper, so that registering the same function twice gives two independent registrations.
    const entry = (ms: number) => listener(ms);
    this.seekListeners.add(entry);
    return () => {
      this.seekListeners.delete(entry);
    };
  }

  /** alphaTab `playerStateChanged`. */
  setTransport(transport: TransportState): void {
    const t = this.time();
    if (transport === 'playing') {
      // Extrapolate only after a new main-playback position (count-in, audio start-up).
      if (this.state !== 'playing') this.state = 'waiting';
      return;
    }
    this.held = this.read(t);
    this.anchor = undefined;
    this.tickAnchor = undefined;
    this.offset = 0;
    this.state = transport;
  }

  /**
   * Sets the effective tick rate: score ticks per second of page time at the current playback
   * speed (the driver works it out from the tempo map and the speed). While playing, the tick is
   * re-anchored at its current value first, so the change causes no jump. Anything but a finite
   * positive number (or `null`) leaves the clock without a rate: the tick then holds. Returns
   * whether a rate is set.
   *
   * The caller owns the rate: after every speed change (a seek, which keeps the rate) and tempo
   * change it supplies the new effective rate. The clock never clears or infers it.
   */
  setTickRate(ticksPerSecond: number | null): boolean {
    const t = this.time();
    if (this.state === 'playing' && this.tickAnchor) {
      this.tickAnchor = { t, tick: this.read(t).tick };
    }
    const valid = ticksPerSecond !== null && Number.isFinite(ticksPerSecond) && ticksPerSecond > 0;
    this.ticksPerSecond = valid ? ticksPerSecond : undefined;
    return valid;
  }

  /** Sets (or with `null` removes) the end of the score; readings are clamped to it. */
  setScoreEnd(end: ScoreEnd | null): void {
    if (end && !(isNonNegative(end.ms) && isNonNegative(end.tick))) {
      throw new RangeError(`Invalid score end ${JSON.stringify(end)}`);
    }
    this.end = end ?? undefined;
  }

  /** alphaTab `playerPositionChanged`. */
  position(position: ClockPosition): PositionOutcome {
    const t = this.time();
    const { currentTime, currentTick, isSeek, speed } = position;
    if (
      !Number.isFinite(t) ||
      !Number.isFinite(currentTime) ||
      !Number.isFinite(currentTick) ||
      !Number.isFinite(speed) ||
      speed <= 0
    ) {
      return 'rejectedInvalid';
    }
    const last = this.last;
    if (last && t < last.t) return 'rejectedOutOfOrder';
    if (
      last &&
      last.currentTime === currentTime &&
      last.currentTick === currentTick &&
      last.isSeek === isSeek &&
      last.speed === speed
    ) {
      return 'rejectedDuplicate';
    }
    const scoreMs = currentTime * speed;
    // Only a seek moves the audio position back; a later event behind the last one is stale. Score
    // time only: alphaTab derives the tick from the time, and its end-of-score clamp reports a tick
    // one lower at the same time (endTick + 1 at exactly endTime, then endTick), which is not stale.
    if (last && !isSeek && scoreMs < last.scoreMs) {
      return 'rejectedStale';
    }
    this.last = { currentTime, currentTick, isSeek, speed, t, scoreMs };
    this.speed = speed;

    if (isSeek) {
      this.held = { ms: scoreMs, tick: currentTick };
      this.anchor = undefined;
      this.tickAnchor = undefined;
      this.offset = 0;
      if (this.state === 'playing') this.state = 'waiting'; // audio restarts from the new position
      this.emitSeek(t);
      return 'seek';
    }
    if (this.state === 'stopped' || this.state === 'paused') {
      this.held = { ms: scoreMs, tick: currentTick };
      return 'held';
    }
    // A new position always resets the tick interpolation origin.
    this.tickAnchor = { t, tick: currentTick };
    if (this.state === 'waiting' || !this.anchor) {
      this.anchor = { t, ms: scoreMs, speed };
      this.offset = 0;
      this.offsetT = t;
      this.state = 'playing';
      return 'firstAnchor';
    }
    const shown = this.read(t).ms;
    const deltaPlaybackMs = (scoreMs - shown) / speed;
    this.anchor = { t, ms: scoreMs, speed };
    this.offsetT = t;
    if (Math.abs(deltaPlaybackMs) >= SNAP_THRESHOLD_MS) {
      this.offset = 0;
      this.emitSeek(t);
      return 'snap';
    }
    this.offset = shown - scoreMs; // the display is unchanged at t
    return 'slew';
  }

  private read(t: number): { ms: number; tick: number } {
    const anchor = this.anchor;
    if (this.state !== 'playing' || !anchor) return this.clamp(this.held.ms, this.held.tick);
    const ms = anchor.ms + Math.max(0, t - anchor.t) * anchor.speed + this.remainingOffset(t);
    const origin = this.tickAnchor ?? { t, tick: this.held.tick };
    const rate = this.ticksPerSecond;
    const tick =
      rate === undefined ? origin.tick : origin.tick + (Math.max(0, t - origin.t) * rate) / 1000;
    return this.clamp(ms, tick);
  }

  /** The slew correction left at t: absorbed at SLEW_RATE of the elapsed playback time. */
  private remainingOffset(t: number): number {
    if (this.offset === 0 || !this.anchor) return 0;
    const absorbed = SLEW_RATE * Math.max(0, t - this.offsetT) * this.anchor.speed;
    return Math.sign(this.offset) * Math.max(0, Math.abs(this.offset) - absorbed);
  }

  private clamp(ms: number, tick: number): { ms: number; tick: number } {
    const end = this.end;
    return end ? { ms: Math.min(ms, end.ms), tick: Math.min(tick, end.tick) } : { ms, tick };
  }

  private emitSeek(t: number): void {
    const { ms } = this.read(t);
    for (const listener of [...this.seekListeners]) listener(ms);
  }
}

function isNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}
