// Playback-only sustain pedal (ADR-0002 A18, A28 P5; MUSIC_ENGINE.md §5.2). Internal.
//
// alphaTab 1.9.0 neither generates sustain-pedal MIDI nor honours controller 64 in its synthesizer,
// so the pedal is played by moving note-offs in the replacement Playback MIDI. MHD note durations,
// the Render Score and its tick axis are unchanged; only note-off ticks of keyboard tracks move.
//
// Scope (owner decision, whole keyboard track): one physical pedal per keyboard track. A marking
// on any staff of the track applies to the notes of all its staves; the staves' pedal states are
// combined with a logical OR (down while at least one staff is down, released only when all are
// up). Each keyboard track has its own pedal; other tracks are never affected.
//
// Order: transitions are evaluated in playback (score-time) order. All transitions at one tick
// are applied together and the track state is compared before and after the tick, so the result
// never depends on the order of simultaneous transitions of different staves. MHD validation
// keeps positions of one staff strictly increasing and down/up alternating; should two
// transitions of one staff still meet at one tick (a pickup bar), the later one in score order
// wins. A pedal still down at the end is released at the end of the last played bar.
//
// Note rules for one pedal interval [down, up):
// 1. a note that started at or before `down` and ends after `down` is held until `up`;
// 2. a note started while the pedal is down is held until `up`;
// 3. a new note-on of the same key on the same channel ends the previous held note at that tick,
//    with its note-off placed before the new note-on, so the new note is never ended;
// 4. after `up` notes keep their own note-off until the next `down`.
import * as alphaTab from '@coderline/alphatab';

/** alphaTab `SustainPedalMarkerType.Down`. */
const PEDAL_DOWN = 0;
/** alphaTab `SustainPedalMarkerType.Up` (`Hold` markers are never created by the adapter). */
const PEDAL_UP = 2;

export type PedalInterval = { readonly down: number; readonly up: number };

type Transition = { tick: number; order: number; staff: number; down: boolean };

/**
 * Pedal intervals of one Playback Score track in MIDI ticks (`tickShift` added), from the pedal
 * markers of all its staves in playback order (`lookup`, repeats expanded).
 */
export function pedalIntervals(
  track: alphaTab.model.Track,
  lookup: alphaTab.midi.MidiTickLookup,
  tickShift: number,
): PedalInterval[] {
  const transitions: Transition[] = [];
  let order = 0;
  let end = tickShift;
  for (const played of lookup.masterBars) {
    const index = played.masterBar.index;
    const length = played.masterBar.calculateDuration(false);
    end = Math.max(end, played.end + tickShift);
    track.staves.forEach((staff, staffIndex) => {
      for (const marker of staff.bars[index]?.sustainPedals ?? []) {
        if (marker.pedalType !== PEDAL_DOWN && marker.pedalType !== PEDAL_UP) continue;
        transitions.push({
          tick: played.start + Math.round(marker.ratioPosition * length) + tickShift,
          order: order++,
          staff: staffIndex,
          down: marker.pedalType === PEDAL_DOWN,
        });
      }
    });
  }
  // A marking at or after the end of the score (a position past the real length of a pickup played
  // last) takes no effect; a pedal still down there is released at the end (rule below).
  const effective = transitions.filter((transition) => transition.tick < end);
  effective.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const staves = new Map<number, boolean>();
  const isDown = () => [...staves.values()].some(Boolean);
  const intervals: PedalInterval[] = [];
  let downAt: number | undefined;
  for (let i = 0; i < effective.length;) {
    const tick = effective[i]?.tick ?? 0;
    const before = isDown();
    for (; i < effective.length && effective[i]?.tick === tick; i++) {
      const transition = effective[i];
      if (transition) staves.set(transition.staff, transition.down);
    }
    const after = isDown();
    if (!before && after) downAt = tick;
    if (before && !after && downAt !== undefined) {
      intervals.push({ down: downAt, up: tick });
      downAt = undefined;
    }
  }
  if (downAt !== undefined && end > downAt) intervals.push({ down: downAt, up: end });
  return intervals;
}

type PlayedNote = { on: alphaTab.midi.NoteOnEvent; off: alphaTab.midi.NoteOffEvent };

const isOn = (event: alphaTab.midi.MidiEvent): event is alphaTab.midi.NoteOnEvent =>
  event instanceof alphaTab.midi.NoteOnEvent;
const isOff = (event: alphaTab.midi.MidiEvent): event is alphaTab.midi.NoteOffEvent =>
  event instanceof alphaTab.midi.NoteOffEvent;

/** Note-on/note-off pairs of one Score track, per channel and key in event order. */
function playedNotes(events: readonly alphaTab.midi.MidiEvent[], trackIndex: number): PlayedNote[] {
  const open = new Map<string, alphaTab.midi.NoteOnEvent[]>();
  const notes: PlayedNote[] = [];
  for (const event of events) {
    if (event.track !== trackIndex) continue;
    if (isOn(event)) {
      const key = `${event.channel}:${event.noteKey}`;
      open.set(key, [...(open.get(key) ?? []), event]);
    } else if (isOff(event)) {
      const key = `${event.channel}:${event.noteKey}`;
      const on = open.get(key)?.shift();
      if (on) notes.push({ on, off: event });
    }
  }
  return notes;
}

/**
 * Applies the pedal of the keyboard track `trackIndex` (Playback Score index, the `track` of its
 * MIDI events) to `midiTrack`, which may hold the events of every Score track (alphaTab writes MIDI
 * format 0). Moves note-offs as the rules above say and returns how many moved. Notes of other
 * tracks are never moved, also not on a shared channel (rule 3 looks at this track's notes only).
 */
export function applyPedal(
  midiTrack: alphaTab.midi.MidiTrack,
  trackIndex: number,
  intervals: readonly PedalInterval[],
): number {
  if (intervals.length === 0) return 0;
  const track = midiTrack;
  const notes = playedNotes(track.events, trackIndex);
  const targets = new Map<alphaTab.midi.NoteOffEvent, number>();
  for (const { on, off } of notes) {
    let target = off.tick;
    for (const { down, up } of intervals) {
      // Rules 1 and 2: the note sounds at some point of [down, up).
      if (off.tick > down && on.tick < up) target = Math.max(target, up);
    }
    if (target > off.tick) targets.set(off, target);
  }
  // Rule 3: a held note ends where the next note of the same key on the same channel starts.
  const byKey = new Map<string, PlayedNote[]>();
  for (const note of notes) {
    const key = `${note.on.channel}:${note.on.noteKey}`;
    byKey.set(key, [...(byKey.get(key) ?? []), note]);
  }
  const before = new Map<alphaTab.midi.NoteOffEvent, alphaTab.midi.NoteOnEvent>();
  for (const list of byKey.values()) {
    list.forEach((note, index) => {
      const target = targets.get(note.off);
      const next = list[index + 1];
      if (target === undefined || !next || next.on.tick >= target) return;
      const end = Math.max(note.off.tick, next.on.tick);
      if (end > note.off.tick) {
        targets.set(note.off, end);
        if (end === next.on.tick) before.set(note.off, next.on);
      } else {
        targets.delete(note.off);
      }
    });
  }
  if (targets.size === 0) return 0;
  const moved = new Set(targets.keys());
  const events = track.events.filter((event) => !(isOff(event) && moved.has(event)));
  // Insert in a fixed order (target tick, then original position) so the result is deterministic.
  const original = new Map(track.events.map((event, index) => [event, index]));
  const sorted = [...targets].sort(
    ([a, tickA], [b, tickB]) => tickA - tickB || (original.get(a) ?? 0) - (original.get(b) ?? 0),
  );
  for (const [off, tick] of sorted) {
    off.tick = tick;
    // At its tick the note-off goes before every note-on (and before the re-struck note-on of
    // rule 3), so a note starting at the same tick is never ended by it.
    const anchor = before.get(off);
    let position = anchor ? events.indexOf(anchor) : -1;
    if (position < 0) {
      position = events.findIndex(
        (event) => event.tick > tick || (event.tick === tick && isOn(event)),
      );
      if (position < 0) position = events.length;
    }
    events.splice(position, 0, off);
  }
  track.events.splice(0, track.events.length, ...events);
  return targets.size;
}
