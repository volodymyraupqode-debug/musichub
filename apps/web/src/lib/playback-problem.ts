// What `/studio/local` tells people when playback cannot produce sound (MUSIC_ENGINE.md §5 *Audio
// start*). The engine reports stable diagnostic codes; the sentences are chosen here, in the
// application, and never include browser or engine error text. Plain English for now (no i18n
// framework yet, DESIGN_SYSTEM.md §8).
import type { PlaybackAudioStatus, PlaybackLoadFailure } from '@musichub/music-engine';

export type PlaybackProblem = {
  /** warning: it may still resolve by itself (polite); danger: it will not (announced at once). */
  variant: 'warning' | 'danger';
  title: string;
  message: string;
};

/**
 * The message for the audio state of the latest Play, or null when there is nothing to report.
 * A stall cannot tell a blocked or suspended audio context from a missing output device, so the
 * text names both and asks the person to check; it never claims that a device is missing.
 */
export function playbackProblem(audio: PlaybackAudioStatus): PlaybackProblem | null {
  if (audio.state !== 'stalled' && audio.state !== 'failed') return null;
  switch (audio.diagnostic?.code) {
    case 'audio-not-started':
      return {
        variant: 'warning',
        title: 'No sound yet',
        message:
          'Playback has started, but no sound has come for 5 seconds. Check that this device has a working audio output and that this page may play sound, then press Play to try again, or Stop.',
      };
    case 'audio-interrupted':
      return {
        variant: 'warning',
        title: 'The sound stopped',
        message:
          'The audio output stopped during playback. Check the audio output, then press Play to try again, or Stop.',
      };
    default:
      return {
        variant: 'danger',
        title: 'Playback could not start',
        message: 'Press Play to try again. If it keeps failing, reload the page.',
      };
  }
}

/** The danger Alert text when a score could not be loaded for playback. */
export function loadFailureMessage(reason: PlaybackLoadFailure): string {
  switch (reason) {
    case 'player-failed':
      return 'Playback is not available: the player could not be prepared (its sound bank or the score’s MIDI did not load). Reload the page to try again.';
    case 'render-failed':
      return 'The score could not be drawn. Try opening the file again.';
    default:
      return `The score could not be loaded (${reason}).`;
  }
}

/** The danger Alert text when the browser playback could not be created at all. */
export const PLAYBACK_UNAVAILABLE =
  'Playback is not available in this browser: its audio engine could not be created.';
