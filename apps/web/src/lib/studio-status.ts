// User-facing text of `/studio/local` (DESIGN_SYSTEM.md §6 *Studio Local*): the status line and the
// playback position. The viewer keeps its internal states (`data-state`) for code and tests; people
// read these sentences. Plain English for now: no i18n framework yet (DESIGN_SYSTEM.md §8).
import type { PlaybackAudioState } from '@musichub/music-engine';
import type { PlaybackClockState } from '@musichub/music-model';

/** The viewer's own states: no file, reading the file, loading it for playback, ready, failed. */
export type ViewerStatus = 'idle' | 'importing' | 'loading' | 'ready' | 'failed';

/** A settled playback state worth announcing (the transient `waiting` is not). */
export type SettledPlayback = Exclude<PlaybackClockState, 'waiting'>;

export type StatusInput = {
  status: ViewerStatus;
  /** The name of the file being opened or open, or the title of a new composition. */
  fileName: string | null;
  trackCount: number;
  /** The last settled playback state after the score became ready; null until the first change. */
  playback: SettledPlayback | null;
  /**
   * Whether the latest Play produces sound (the engine's audio state). `stalled` and `failed` are
   * said instead of the transport state, so the line never says "Playing" while nothing sounds.
   */
  audio?: PlaybackAudioState;
};

const tracks = (count: number) => `${count} ${count === 1 ? 'track' : 'tracks'}`;

/**
 * The status line. Importing and loading share one sentence, so a screen reader announces the
 * opening once instead of twice in quick succession. A failure says only that nothing is ready to
 * play: the error itself is in the danger Alert, which is announced on its own.
 */
export function statusMessage({
  status,
  fileName,
  trackCount,
  playback,
  audio,
}: StatusInput): string {
  const file = fileName ?? 'the file';
  switch (status) {
    case 'idle':
      return 'No score open. Choose a score file or start a new composition.';
    case 'importing':
    case 'loading':
      return `Opening ${file}…`;
    case 'failed':
      return 'No score is ready to play.';
    case 'ready':
      if (audio === 'stalled') return `No sound from ${file}.`;
      if (audio === 'failed') return `${file} could not start playing.`;
      switch (playback) {
        case 'playing':
          return `Playing ${file}.`;
        case 'paused':
          return `Paused ${file}.`;
        case 'stopped':
          return `Stopped ${file}.`;
        case null:
          return `${file} is ready to play: ${tracks(trackCount)}.`;
      }
  }
}

/** A playback position as `m:ss` (whole seconds; the display updates four times per second). */
export function formatPosition(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Which transport state the status line shows for the open score (F-2,
 * docs/audits/2026-12-17-phase1-release-candidate-validation.md §11.3).
 *
 * The clock is polled; a settled change (not `waiting`) after the score is ready is shown. But a
 * newly committed score must not inherit the previous score's transport: a Stop pressed just before
 * a replacement, or the load's own stop of the player, can reach the clock only after the new score
 * is committed (observed in Firefox), and was then shown as "Stopped <new file>." So a transport
 * state is shown only once Play has been pressed on the committed score; until then the line says
 * the score is ready to play. Pause, Stop and the end of the score after that Play are shown as
 * before. A commit (a load, a replacement, a restored score) starts over.
 */
export type TransportTracker = {
  /** The clock state seen at the last poll; null: take the next reading as a change. */
  last: PlaybackClockState | null;
  /** Play was pressed on the committed score. */
  playRequested: boolean;
  /**
   * The clock has entered that Play's attempt: it read `waiting` (from Play to the first audio
   * position) or `playing` since Play (MUSIC_ENGINE.md §5 *Audio start*). Settled readings before
   * that are the load's own transitions of the new score's clock (Firefox: a post-load `paused`,
   * then the player's `stopped`, which can arrive just after Play), not this Play's.
   */
  started: boolean;
};

/** A score was committed (ready): its status shows no transport state until Play. */
export function trackerCommitted(clock: PlaybackClockState): TransportTracker {
  return { last: clock, playRequested: false, started: false };
}

/**
 * Another score starts to replace the open one (the view is reset for it): the open score's Play no
 * longer counts, so a poll that runs before React has committed the new status (the old score can
 * still look ready for a moment) shows nothing.
 */
export function trackerReplaced(tracker: TransportTracker): TransportTracker {
  return { last: tracker.last, playRequested: false, started: false };
}

/**
 * Play was pressed: the clock's settled states belong to this score once the attempt has started.
 * The last reading is kept, so a Play that never sounds and is then stopped leaves the line at
 * "ready to play" (nothing played; `studio-local-audio.spec.ts`), and Play announces "Playing"
 * with nothing before it (`studio-local-a11y.spec.ts`). A `playing` read before this Play is
 * forgotten, so that this Play's own `playing` counts as a change.
 */
export function trackerPlayRequested(tracker: TransportTracker): TransportTracker {
  return {
    last: tracker.last === 'playing' ? null : tracker.last,
    playRequested: true,
    started: false,
  };
}

/**
 * One poll of the clock. Returns the tracker to keep and the settled state to show, or `undefined`
 * for no change of the status line. A settled state is shown only after Play was pressed on the
 * open score and its attempt has started (`started`).
 */
export function trackerPoll(
  tracker: TransportTracker,
  clock: PlaybackClockState,
  ready: boolean,
): { tracker: TransportTracker; show: SettledPlayback | undefined } {
  const started =
    tracker.started || (tracker.playRequested && (clock === 'waiting' || clock === 'playing'));
  if (clock === 'waiting' || clock === tracker.last) {
    return { tracker: { ...tracker, started }, show: undefined };
  }
  const next = { ...tracker, last: clock, started };
  return { tracker: next, show: ready && tracker.playRequested && started ? clock : undefined };
}
