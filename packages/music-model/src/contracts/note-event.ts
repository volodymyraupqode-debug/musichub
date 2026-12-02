// The NoteEvent contract (MUSIC_ENGINE.md §3.5; ADR-0002 A42–A43). Types and the canonical hand
// rule only: events are built by music-engine from alphaTab 1.9.0's MIDI generation, placed on this
// package's timeline (`buildTimeline`). Derived data, never stored in MHD.
import { KEYBOARD_FAMILIES, type Note, type Track } from '../schema/document.js';

export type Hand = 'left' | 'right';

/**
 * One MIDI note-on as alphaTab 1.9.0 plays it for an MHD note (A42): ties merged in written order,
 * playback lengths (staccato, let ring, palm mute, dead notes), grace timing, brush onsets with the
 * Playback Score's span; a trill or tremolo picking gives several events (A43). No sustain-pedal
 * extension. Identity: `noteId + playIndex + subIndex`.
 */
export type NoteEvent = {
  /** The source MHD note (also for every event a trill or tremolo picking generates). */
  noteId: string;
  trackId: string;
  staffId: string;
  /** A42 hand order; `null` when no rule assigns one. */
  hand: Hand | null;
  /** The played MIDI key; for percussion the MHD General MIDI key (A12). */
  pitch: number;
  /** Score tick on the timeline's played axis (negative for a leading before-beat grace). */
  startTick: number;
  durationTicks: number;
  /** Milliseconds from the timeline's audio-time origin (`tickToMs`). */
  startMs: number;
  durationMs: number;
  /** alphaTab's effective MIDI velocity (dynamic and accent adjustments); not `Note.velocity`. */
  velocity: number;
  /** Zero-based index of the source bar's occurrence in `Timeline.played` (global). */
  playIndex: number;
  /** Zero-based per `noteId + playIndex`, in note-on order; 0 for an ordinary note. */
  subIndex: number;
};

/**
 * A42 hand rule: `Note.hand`, else `Staff.hand`, else on a two-staff keyboard track the upper staff
 * `right` and the lower `left`, else `null`.
 */
export function resolveHand(track: Track, staffIndex: number, note: Note): Hand | null {
  if (note.hand) return note.hand;
  const staff = track.staves[staffIndex];
  if (staff?.hand) return staff.hand;
  if (KEYBOARD_FAMILIES.includes(track.instrument.family) && track.staves.length === 2)
    return staffIndex === 0 ? 'right' : 'left';
  return null;
}
