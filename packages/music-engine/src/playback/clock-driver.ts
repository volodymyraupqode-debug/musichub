// Feeds the audio-anchored clock from alphaTab's player events (MUSIC_ENGINE.md §5.1; ADR-0004
// Addendum 2 and 3). Internal to music-engine: the future `PlaybackController` attaches it; it is not
// exported from the package entry point and exposes no alphaTab type outside the package.
//
// Every value the clock needs comes from the event itself, never from state read later:
// - speed = `modifiedTempo / originalTempo` (alphaTab 1.9.0 computes its own cursor speed the same
//   way; without sync points `modifiedTempo` is the current tempo × `playbackSpeed`). Reading
//   `api.playbackSpeed` instead would tag events produced before a speed change with the new speed.
// - effective tick rate (the caller's duty, ADR-0004 Addendum 3) = `modifiedTempo × PPQ / 60` ticks
//   per second: the tempo at the event's position, already at the playback speed. A tempo change
//   between two events is picked up by the next event, which re-anchors the tick.
// - score end = the loaded MIDI's `endTime × speed` (score ms) and `endTick`.
// Ticks are alphaTab API ticks (the Render Score's tick shift already removed by the API).
import { synth } from '@coderline/alphatab';
import { PPQ } from '@musichub/music-model';
import type { AudioAnchoredClock, PositionOutcome } from './clock.js';

/** The fields of alphaTab's `PositionChangedEventArgs` the driver reads. */
export type PlayerPosition = Pick<
  synth.PositionChangedEventArgs,
  | 'currentTime'
  | 'currentTick'
  | 'endTime'
  | 'endTick'
  | 'isSeek'
  | 'originalTempo'
  | 'modifiedTempo'
>;

/** The fields of alphaTab's `PlayerStateChangedEventArgs` the driver reads. */
export type PlayerStateChange = Pick<synth.PlayerStateChangedEventArgs, 'state' | 'stopped'>;

/** The part of `AlphaTabApi` the driver uses (structural, so tests can drive it). */
export type ClockDriverTarget = {
  readonly playerStateChanged: { on(listener: (e: PlayerStateChange) => void): () => void };
  readonly playerPositionChanged: { on(listener: (e: PlayerPosition) => void): () => void };
  readonly midiLoaded: { on(listener: (e: PlayerPosition) => void): () => void };
};

export type ClockDriver = {
  /** How many positions ended in each outcome (diagnostics for tests and logging). */
  readonly outcomes: ReadonlyMap<PositionOutcome, number>;
  /** Stops feeding the clock. Idempotent; nothing reaches the clock afterwards. */
  detach(): void;
};

/** What `accept` is asked about: the kind of player event (and for a position, whether it seeks). */
export type DriverEvent =
  { kind: 'loaded' } | { kind: 'state' } | { kind: 'position'; isSeek: boolean };

/** Playback speed of an event, or undefined when its tempos cannot give one. */
export function eventSpeed(
  e: Pick<PlayerPosition, 'originalTempo' | 'modifiedTempo'>,
): number | undefined {
  const speed = e.modifiedTempo / e.originalTempo;
  return Number.isFinite(speed) && speed > 0 ? speed : undefined;
}

/** Effective ticks per second of an event (tempo at the position × speed), or null. */
export function eventTicksPerSecond(e: Pick<PlayerPosition, 'modifiedTempo'>): number | null {
  const rate = (e.modifiedTempo * PPQ) / 60;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/**
 * Attaches `clock` to alphaTab's player events. Attach before playback starts (like the
 * `midiLoad` hook): the driver only sees events that happen after it is attached. `accept`, when
 * given, is asked before each event; an event it refuses does not reach the clock (the
 * PlaybackController refuses events of an earlier MIDI load).
 */
export function driveClock(
  api: ClockDriverTarget,
  clock: AudioAnchoredClock,
  options: { accept?: (event: DriverEvent) => boolean } = {},
): ClockDriver {
  const accept = options.accept ?? (() => true);
  const outcomes = new Map<PositionOutcome, number>();
  let attached = true;
  let rate: number | null | undefined;

  const offLoaded = api.midiLoaded.on((e) => {
    if (!attached || !accept({ kind: 'loaded' })) return;
    const speed = eventSpeed(e);
    const valid =
      speed !== undefined &&
      Number.isFinite(e.endTime) &&
      e.endTime >= 0 &&
      Number.isFinite(e.endTick) &&
      e.endTick >= 0;
    clock.setScoreEnd(valid ? { ms: e.endTime * speed, tick: e.endTick } : null);
  });
  const offState = api.playerStateChanged.on((e) => {
    if (!attached || !accept({ kind: 'state' })) return;
    clock.setTransport(
      e.state === synth.PlayerState.Playing ? 'playing' : e.stopped ? 'stopped' : 'paused',
    );
  });
  const offPosition = api.playerPositionChanged.on((e) => {
    if (!attached || !accept({ kind: 'position', isSeek: e.isSeek })) return;
    const next = eventTicksPerSecond(e);
    if (next !== rate) {
      clock.setTickRate(next);
      rate = next;
    }
    const outcome = clock.position({
      currentTime: e.currentTime,
      currentTick: e.currentTick,
      isSeek: e.isSeek,
      // An event without a usable speed is rejected by the clock as invalid.
      speed: eventSpeed(e) ?? Number.NaN,
    });
    outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
  });

  return {
    outcomes,
    detach: () => {
      if (!attached) return;
      attached = false;
      offLoaded();
      offState();
      offPosition();
    },
  };
}
