// Shared runtime contract of the playback clock (MUSIC_ENGINE.md §3.6, §5.1; ADR-0004 Addendum 2).
// Interfaces only: consumers (cursor overlay, Piano Visualizer, Piano Roll, practice-core) depend
// on this contract, not on alphaTab or the clock implementation in `music-engine`.

/** Removes the listener it was returned for. Calling it again does nothing. */
export type Unsubscribe = () => void;

/**
 * Lifecycle state of a playback clock.
 *
 * - `stopped`: the transport is stopped. The reading holds (alphaTab then resets the position to
 *   the playback-range start or 0, which the reading follows).
 * - `waiting`: the transport plays, but no main-playback position has arrived since play, resume
 *   or a seek (count-in, audio start-up). The reading holds; it never extrapolates.
 * - `playing`: the reading advances from the last audio position.
 * - `paused`: the transport is paused. The reading holds (alphaTab then resets the position to the
 *   start of the current beat, which the reading follows).
 */
export type PlaybackClockState = 'stopped' | 'waiting' | 'playing' | 'paused';

/** One reading of a playback clock. */
export type PlaybackClockReading = {
  /**
   * Score time in milliseconds on the score's own tempo map at speed 1 (the audio position ×
   * playback speed), never past the end of the score.
   */
  ms: number;
  /**
   * Score position in ticks (MHD `PPQ`), anchored on the player's own tick position and tracked
   * separately from `ms` (the two are not interchangeable). Between positions it advances only
   * while `playing` and only with a tick rate the clock's driver supplied; without one it holds
   * at the last position. Never past the end of the score.
   */
  tick: number;
  /** The transport is playing (`state` is `waiting` or `playing`). */
  playing: boolean;
  /** Playback speed (1 = the score's tempo) of the last position the clock accepted. */
  speed: number;
  state: PlaybackClockState;
};

/**
 * An audio-anchored playback clock. Read it in an animation-frame loop; never mirror it into
 * React or other UI state (MUSIC_ENGINE.md §5.1).
 */
export interface PlaybackClock {
  /** The reading at the current time. */
  now(): PlaybackClockReading;
  /**
   * Called with the new `ms` when the score time jumps: an explicit seek (also a loop restart, a
   * speed change and alphaTab's position resets after pause and stop) or a correction of 30 ms or
   * more that snaps. Not called for corrections that are slewed.
   */
  onSeek(listener: (ms: number) => void): Unsubscribe;
}
