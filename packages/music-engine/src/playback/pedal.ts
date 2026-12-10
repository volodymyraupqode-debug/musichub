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
  // Open note-ons per channel and key, first in first out (a queue with a read position, so a long
  // run of one key stays linear).
  const open = new Map<string, { ons: alphaTab.midi.NoteOnEvent[]; next: number }>();
  const notes: PlayedNote[] = [];
  for (const event of events) {
    if (event.track !== trackIndex) continue;
    if (isOn(event)) {
      const key = `${event.channel}:${event.noteKey}`;
      const queue = open.get(key);
      if (queue) queue.ons.push(event);
      else open.set(key, { ons: [event], next: 0 });
    } else if (isOff(event)) {
      const queue = open.get(`${event.channel}:${event.noteKey}`);
      const on = queue?.ons[queue.next];
      if (queue && on) {
        queue.next++;
        notes.push({ on, off: event });
      }
    }
  }
  return notes;
}

/**
 * The latest pedal-up of an interval in which a note sounds (rules 1 and 2): the largest `up` of
 * all intervals with `down < off` and `up > on`, or `undefined`. `byDown` is the intervals sorted by
 * `down` when their `up`s are then non-decreasing too (what `pedalIntervals` returns): the
 * qualifying intervals are a prefix by `down`, and the last one with `up > on` has the largest `up`.
 * Otherwise every interval is checked.
 */
function latestUp(
  intervals: readonly PedalInterval[],
  monotone: boolean,
  on: number,
  off: number,
): number | undefined {
  if (!monotone) {
    let up: number | undefined;
    for (const interval of intervals) {
      if (off > interval.down && on < interval.up) up = Math.max(up ?? interval.up, interval.up);
    }
    return up;
  }
  // The number of intervals with down < off (binary search over the sorted downs).
  let low = 0;
  let high = intervals.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((intervals[middle]?.down ?? Infinity) < off) low = middle + 1;
    else high = middle;
  }
  const last = intervals[low - 1];
  return last && on < last.up ? last.up : undefined;
}

const isMonotone = (intervals: readonly PedalInterval[]): boolean =>
  intervals.every(
    (interval, index) =>
      index === 0 ||
      ((intervals[index - 1]?.down ?? -Infinity) <= interval.down &&
        (intervals[index - 1]?.up ?? -Infinity) <= interval.up),
  );

/**
 * Applies the pedal of the keyboard track `trackIndex` (Playback Score index, the `track` of its
 * MIDI events) to `midiTrack`, which may hold the events of every Score track (alphaTab writes MIDI
 * format 0). Moves note-offs as the rules above say and returns how many moved. Notes of other
 * tracks are never moved, also not on a shared channel (rule 3 looks at this track's notes only).
 *
 * Placement of a moved note-off (unchanged since PR 4c; S3 audit 2026-12-10 for the linear form):
 * the moved note-offs are taken out, then put back in a fixed processing order (target tick, then
 * original position). Each goes into a slot of the remaining events: directly before the re-struck
 * note-on of rule 3 (its anchor), otherwise before the first remaining event that is later than its
 * tick or is a note-on at its tick (the end of the track if there is none). Note-offs that share a
 * slot keep the processing order. Computed in one merge pass, so the cost is linear in the events
 * (plus sorting the moved note-offs) and no array is spread into function arguments, however long
 * the track is.
 */
export function applyPedal(
  midiTrack: alphaTab.midi.MidiTrack,
  trackIndex: number,
  intervals: readonly PedalInterval[],
): number {
  if (intervals.length === 0) return 0;
  const track = midiTrack;
  const notes = playedNotes(track.events, trackIndex);
  const monotone = isMonotone(intervals);
  const targets = new Map<alphaTab.midi.NoteOffEvent, number>();
  for (const { on, off } of notes) {
    // Rules 1 and 2: the note sounds at some point of [down, up).
    const up = latestUp(intervals, monotone, on.tick, off.tick);
    if (up !== undefined && up > off.tick) targets.set(off, up);
  }
  // Rule 3: a held note ends where the next note of the same key on the same channel starts.
  const byKey = new Map<string, PlayedNote[]>();
  for (const note of notes) {
    const key = `${note.on.channel}:${note.on.noteKey}`;
    const list = byKey.get(key);
    if (list) list.push(note);
    else byKey.set(key, [note]);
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
  const original = new Map<alphaTab.midi.MidiEvent, number>();
  track.events.forEach((event, index) => original.set(event, index));
  const remaining = track.events.filter((event) => !(isOff(event) && moved.has(event)));
  const position = new Map<alphaTab.midi.MidiEvent, number>();
  remaining.forEach((event, index) => position.set(event, index));
  const sorted = [...targets].sort(
    ([a, tickA], [b, tickB]) => tickA - tickB || (original.get(a) ?? 0) - (original.get(b) ?? 0),
  );
  // slots[i]: the note-offs that go directly before remaining[i] (i = length: at the end).
  const slots = new Map<number, alphaTab.midi.NoteOffEvent[]>();
  // The first remaining event that is later than `tick` or a note-on at `tick` never moves back as
  // `tick` grows, so one forward scan serves every unanchored note-off (sorted by tick).
  let scan = 0;
  for (const [off, tick] of sorted) {
    off.tick = tick;
    const anchor = before.get(off);
    let slot = anchor ? (position.get(anchor) ?? -1) : -1;
    if (slot < 0) {
      while (scan < remaining.length) {
        const event = remaining[scan];
        if (event && (event.tick > tick || (event.tick === tick && isOn(event)))) break;
        scan++;
      }
      slot = scan;
    }
    const list = slots.get(slot);
    if (list) list.push(off);
    else slots.set(slot, [off]);
  }
  const events = track.events;
  events.length = 0;
  remaining.forEach((event, index) => {
    for (const off of slots.get(index) ?? []) events.push(off);
    events.push(event);
  });
  for (const off of slots.get(remaining.length) ?? []) events.push(off);
  return targets.size;
}
