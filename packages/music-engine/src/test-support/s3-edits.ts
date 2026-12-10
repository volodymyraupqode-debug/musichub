// Test support for the S3 edit-loop audit: modelled edit commands. Not part of the build.
//
// `editor-core` does not exist yet (ROADMAP.md Phase 3), so an edit is MODELLED, as in the S3
// spike (`spikes/s2-mhd-to-alphatab/src/edit-loop/edit.ts`): a new immutable MHD that shares every
// unchanged object with the previous one (MUSIC_ENGINE.md §6: "new immutable MHD (structural
// sharing)"). No command, transaction, undo stack or RenderScheduler is modelled.
import type { MhdDocument, MasterBar, Note } from '@musichub/music-model';

/** The position of one note: track, staff, bar, voice, beat, note index. */
export type NoteRef = {
  track: number;
  staff: number;
  bar: number;
  voice: number;
  beat: number;
  note: number;
};

/** Every note of a track (optionally only bars `from`–`to`), in document order. */
export function notesOf(doc: MhdDocument, track: number, from = 0, to = Infinity): NoteRef[] {
  const refs: NoteRef[] = [];
  doc.tracks[track]?.staves.forEach((staff, s) =>
    staff.bars.forEach((bar, b) => {
      if (b < from || b > to) return;
      bar.voices.forEach((voice, v) =>
        voice.beats.forEach((beat, k) => {
          if (beat.grace) return; // a grace note keeps the main note's region; edit main notes
          beat.notes.forEach((_, n) =>
            refs.push({ track, staff: s, bar: b, voice: v, beat: k, note: n }),
          );
        }),
      );
    }),
  );
  return refs;
}

const replaceAt = <T>(list: readonly T[], index: number, value: T): T[] => {
  const copy = [...list];
  copy[index] = value;
  return copy;
};

function at<T>(list: readonly T[], index: number, what: string): T {
  const value = list[index];
  if (value === undefined) throw new Error(`${what} ${index} missing`);
  return value;
}

/**
 * Single-note edit: ±1 fret on a stringed note, ±1 semitone otherwise (the spike's model). Every
 * object off the path from the document to the note is shared with `doc`.
 */
export function editNote(doc: MhdDocument, ref: NoteRef, delta: 1 | -1): MhdDocument {
  const track = at(doc.tracks, ref.track, 'track');
  const staff = at(track.staves, ref.staff, 'staff');
  const bar = at(staff.bars, ref.bar, 'bar');
  const voice = at(bar.voices, ref.voice, 'voice');
  const beat = at(voice.beats, ref.beat, 'beat');
  const note = at(beat.notes, ref.note, 'note');
  const changed: Note =
    note.fret !== undefined
      ? { ...note, fret: note.fret + delta }
      : { ...note, pitch: (note.pitch ?? 60) + delta };
  return {
    ...doc,
    tracks: replaceAt(doc.tracks, ref.track, {
      ...track,
      staves: replaceAt(track.staves, ref.staff, {
        ...staff,
        bars: replaceAt(staff.bars, ref.bar, {
          ...bar,
          voices: replaceAt(bar.voices, ref.voice, {
            ...voice,
            beats: replaceAt(voice.beats, ref.beat, {
              ...beat,
              notes: replaceAt(beat.notes, ref.note, changed),
            }),
          }),
        }),
      }),
    }),
  };
}

function editMasterBar(
  doc: MhdDocument,
  index: number,
  change: (bar: MasterBar) => MasterBar,
): MhdDocument {
  return {
    ...doc,
    masterBars: replaceAt(doc.masterBars, index, change(at(doc.masterBars, index, 'master bar'))),
  };
}

/**
 * Structural edit with a document-wide effect on the timeline: ±1 bpm on the first tempo change
 * of master bar `index` (every later tick-to-ms mapping changes).
 */
export function editTempo(doc: MhdDocument, index: number, delta: 1 | -1): MhdDocument {
  return editMasterBar(doc, index, (bar) => {
    const [first, ...others] = bar.tempoChanges ?? [];
    if (!first) throw new Error(`master bar ${index} has no tempo change`);
    return { ...bar, tempoChanges: [{ ...first, bpm: first.bpm + delta }, ...others] };
  });
}

/**
 * Structural edit with a document-wide effect on the playback order: the repeat count of master
 * bar `index` toggles between 2 and 3 (every later bar occurrence moves).
 */
export function editRepeatCount(doc: MhdDocument, index: number): MhdDocument {
  return editMasterBar(doc, index, (bar) => {
    if (!bar.repeatEnd) throw new Error(`master bar ${index} has no repeat end`);
    return { ...bar, repeatEnd: { ...bar.repeatEnd, count: bar.repeatEnd.count === 2 ? 3 : 2 } };
  });
}

/** A named edit scenario: a deterministic sequence of edits applied one after another. */
export type EditPlan = {
  name: string;
  /** Applies edit `i` (0-based) to the current document. */
  apply: (doc: MhdDocument, i: number) => MhdDocument;
};

/**
 * Single-note edits cycling through the notes of `track` in bars `from`–`to` (deterministic,
 * alternating +1 / −1 per pass so values stay in range).
 */
export function noteEdits(
  doc: MhdDocument,
  name: string,
  track: number,
  from: number,
  to: number,
): EditPlan {
  const refs = notesOf(doc, track, from, to);
  if (refs.length === 0) throw new Error(`${name}: no notes in bars ${from}–${to}`);
  return {
    name,
    apply: (current, i) =>
      editNote(
        current,
        at(refs, i % refs.length, 'note'),
        Math.floor(i / refs.length) % 2 ? -1 : 1,
      ),
  };
}

/** The same note edited again and again (+1, −1, +1, …): repeated edits in one place. */
export function sameNoteEdits(
  doc: MhdDocument,
  name: string,
  track: number,
  bar: number,
): EditPlan {
  const ref = at(notesOf(doc, track, bar, bar), 0, 'note');
  return { name, apply: (current, i) => editNote(current, ref, i % 2 ? -1 : 1) };
}

export const tempoEdits = (name: string, index: number): EditPlan => ({
  name,
  apply: (current, i) => editTempo(current, index, i % 2 ? -1 : 1),
});

export const repeatEdits = (name: string, index: number): EditPlan => ({
  name,
  apply: (current) => editRepeatCount(current, index),
});
