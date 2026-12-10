// Test support: the sustain-pedal note-off placement as it was before the linear rewrite
// (`playback/pedal.ts` at commit 31b6eaa, copied verbatim apart from this header, the export name and
// the imports). It is the reference oracle of `pedal-equivalence.test.ts`: the production
// `applyPedal` must produce the same events, in the same order, with the same ticks. Quadratic in
// the number of moved note-offs × events, and its final `splice(...events)` exceeds the engine's
// argument limit on large tracks (S3 audit, F1): use it on small and medium inputs only.
// Not part of the build.
import * as alphaTab from '@coderline/alphatab';
import type { PedalInterval } from '../playback/pedal.js';

const isOn = (event: alphaTab.midi.MidiEvent): event is alphaTab.midi.NoteOnEvent =>
  event instanceof alphaTab.midi.NoteOnEvent;
const isOff = (event: alphaTab.midi.MidiEvent): event is alphaTab.midi.NoteOffEvent =>
  event instanceof alphaTab.midi.NoteOffEvent;

type PlayedNote = { on: alphaTab.midi.NoteOnEvent; off: alphaTab.midi.NoteOffEvent };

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
export function applyPedalReference(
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

/**
 * The same reference with one line changed: the final write-back is a loop instead of
 * `splice(0, n, ...events)`, so it can serve as the oracle on tracks above the engine's argument
 * limit (where `applyPedalReference` throws). Placement is unchanged; still quadratic.
 */
export function applyPedalReferenceUnbounded(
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
  track.events.length = 0;
  for (const event of events) track.events.push(event);
  return targets.size;
}
