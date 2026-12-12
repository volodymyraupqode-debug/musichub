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
