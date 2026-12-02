// NoteEvents (MUSIC_ENGINE.md §3.5; ADR-0002 A42–A43): every MIDI note-on alphaTab 1.9.0's
// MIDI generator plays for an MHD note, attributed to its source note and bar occurrence, placed on
// music-model's canonical timeline (the occurrence's start + alphaTab's offset inside the bar;
// milliseconds by `tickToMs`).
//
// - The Score is the Render Score (every track, A42) with the Playback brush default (P1); the
//   generator runs on it in alphaTab's own played order, without transposition pitches (sounding
//   keys), and without the sustain pedal (that is a change to the Playback MIDI only, P5).
// - Attribution uses two internal alphaTab 1.9.0 methods on this generator instance:
//   `_generateMasterBar` (once per played bar occurrence) and `_generateNote` (once per note per
//   occurrence; its note-ons, several for a trill or tremolo picking, follow). Tied to the pinned
//   alphaTab version like the `midiLoad` hook (A8); an upgrade re-runs these tests.
// - When alphaTab's played order differs from MHD's (A29, A38, A39), each MHD occurrence takes the
//   events alphaTab generated for that written bar's first occurrence, reported once.
// - Ties follow alphaTab's written order (a tie destination has no note-on); where the written
//   destination is not the next played bar, or a destination bar is played without its origin bar
//   before it, the tie is reported (A42).
import * as alphaTab from '@coderline/alphatab';
import {
  buildTimeline,
  resolveHand,
  tickToMs,
  type MhdDocument,
  type Note,
  type NoteEvent,
  type Track,
  type ValidationIssue,
} from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { applyBrushDefault } from './to-playback-score.js';

export type NoteEventsResult =
  | { ok: true; events: NoteEvent[]; diagnostics: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[]; issues: ValidationIssue[] };

type Source = { note: Note; track: Track; trackIndex: number; staffIndex: number; staffId: string };
type NoteOn = {
  note: alphaTab.model.Note | undefined;
  occurrence: number;
  start: number;
  length: number;
  key: number;
  velocity: number;
};

/** Records note-ons; every other MIDI event is ignored. */
class NoteOnRecorder implements alphaTab.midi.IMidiFileHandler {
  readonly noteOns: NoteOn[] = [];
  current: alphaTab.model.Note | undefined;
  occurrence = -1;
  addNote(_track: number, start: number, length: number, key: number, velocity: number): void {
    this.noteOns.push({
      note: this.current,
      occurrence: this.occurrence,
      start,
      length,
      key,
      velocity,
    });
  }
  addTimeSignature(): void {}
  addRest(): void {}
  addControlChange(): void {}
  addProgramChange(): void {}
  addTempo(): void {}
  addNoteBend(): void {}
  addBend(): void {}
  finishTrack(): void {}
  addTickShift(): void {}
  addMetronome(): void {}
}

type GeneratorInternals = {
  _generateMasterBar: (
    masterBar: alphaTab.model.MasterBar,
    previous: unknown,
    currentTick: number,
    ...rest: unknown[]
  ) => number;
  _generateNote: (note: alphaTab.model.Note, ...rest: unknown[]) => void;
};

function failure(
  code: Diagnostic['code'],
  detail: string,
  issues: ValidationIssue[] = [],
): NoteEventsResult {
  return {
    ok: false,
    diagnostics: [
      { code, severity: 'error', aspect: 'playback', feature: 'document', mhdIds: [], detail },
    ],
    issues,
  };
}

export function buildNoteEvents(doc: MhdDocument): NoteEventsResult {
  const timeline = buildTimeline(doc);
  if (!timeline.ok) {
    return failure(
      timeline.reason === 'invalid-document' ? 'invalid-document' : 'unsupported',
      timeline.reason === 'invalid-document'
        ? 'The document fails validateDocument; no NoteEvents are built'
        : `The timeline cannot order this document (${timeline.issues[0]?.message ?? 'unsupported structure'}); no NoteEvents are built`,
      timeline.issues,
    );
  }
  const render = toAlphaTab(doc);
  if (!render.ok)
    return failure(
      'unsupported',
      'The document has no Render Score; no NoteEvents are built',
      render.issues,
    );
  applyBrushDefault(doc, (id) => render.idMap.get<alphaTab.model.Beat>(id));

  const sources = new Map<string, Source>();
  doc.tracks.forEach((track, trackIndex) =>
    track.staves.forEach((staff, staffIndex) => {
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats)
            for (const note of beat.notes)
              sources.set(note.id, { note, track, trackIndex, staffIndex, staffId: staff.id });
    }),
  );

  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  const recorder = new NoteOnRecorder();
  const generator = new alphaTab.midi.MidiFileGenerator(render.score, settings, recorder);
  generator.applyTranspositionPitches = false;
  const internals = generator as unknown as GeneratorInternals;
  const occurrences: { bar: number; start: number }[] = [];
  const generateMasterBar = internals._generateMasterBar.bind(generator);
  internals._generateMasterBar = (masterBar, previous, currentTick, ...rest) => {
    occurrences.push({ bar: masterBar.index, start: currentTick });
    recorder.occurrence = occurrences.length - 1;
    return generateMasterBar(masterBar, previous, currentTick, ...rest);
  };
  const generateNote = internals._generateNote.bind(generator);
  internals._generateNote = (note, ...rest) => {
    recorder.current = note;
    generateNote(note, ...rest);
    recorder.current = undefined;
  };
  generator.generate();

  const played = timeline.timeline.played;
  const diagnostics: Diagnostic[] = render.diagnostics.filter((d) => d.feature === 'note.velocity');
  const sameOrder =
    occurrences.length === played.length && occurrences.every((o, i) => o.bar === played[i]?.bar);
  // MHD occurrence → the alphaTab occurrence whose events it takes.
  const firstOccurrence = new Map<number, number>();
  occurrences.forEach((o, i) => {
    if (!firstOccurrence.has(o.bar)) firstOccurrence.set(o.bar, i);
  });
  const sourceOf: number[] = [];
  for (const [index, bar] of played.entries()) {
    const own = sameOrder ? index : firstOccurrence.get(bar.bar);
    if (own === undefined) {
      return failure(
        'unsupported',
        `alphaTab never plays bar ${bar.bar + 1}; its NoteEvents cannot be taken from alphaTab`,
      );
    }
    sourceOf.push(own);
  }
  if (!sameOrder) {
    diagnostics.push({
      code: 'engine-policy',
      severity: 'warning',
      aspect: 'playback',
      feature: 'masterBar.repeatEnd',
      mhdIds: [],
      detail:
        'alphaTab plays these bars in a different order than MHD (ADR-0002 A29, A38, A39); the NoteEvents follow the MHD order with the events alphaTab generates for each written bar, so they differ from what alphaTab plays',
    });
  }

  const byOccurrence = new Map<number, NoteOn[]>();
  for (const on of recorder.noteOns) {
    const list = byOccurrence.get(on.occurrence) ?? [];
    list.push(on);
    byOccurrence.set(on.occurrence, list);
  }
  const events: NoteEvent[] = [];
  const subIndex = new Map<string, number>();
  for (const [playIndex, bar] of played.entries()) {
    const own = sourceOf[playIndex] ?? -1;
    const origin = occurrences[own]?.start ?? 0;
    for (const on of byOccurrence.get(own) ?? []) {
      const noteId = on.note ? render.idMap.mhdIdOf(on.note) : undefined;
      const source = noteId ? sources.get(noteId) : undefined;
      if (!noteId || !source) continue; // a note-on without an MHD note (none expected)
      const key = `${noteId}#${playIndex}`;
      const sub = subIndex.get(key) ?? 0;
      subIndex.set(key, sub + 1);
      const startTick = bar.startTick + (on.start - origin);
      const startMs = tickToMs(timeline.timeline, startTick);
      events.push({
        noteId,
        trackId: source.track.id,
        staffId: source.staffId,
        hand: resolveHand(source.track, source.staffIndex, source.note),
        pitch: source.track.instrument.percussion ? (source.note.pitch ?? on.key) : on.key,
        startTick,
        durationTicks: on.length,
        startMs,
        durationMs: tickToMs(timeline.timeline, startTick + on.length) - startMs,
        velocity: on.velocity,
        playIndex,
        subIndex: sub,
      });
    }
  }
  // Stable: alphaTab's generation order stays at an equal onset.
  events.sort((a, b) => a.startTick - b.startTick);
  diagnostics.push(
    ...tieWarnings(
      render.score,
      render.idMap,
      played.map((p) => p.bar),
    ),
  );
  return { ok: true, events, diagnostics };
}

/** A42: ties whose written-order destination does not meet the played order. */
function tieWarnings(
  score: alphaTab.model.Score,
  idMap: { mhdIdOf(object: object): string | undefined },
  order: readonly number[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const track of score.tracks)
    for (const staff of track.staves)
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats)
            for (const note of beat.notes) {
              const origin = note.tieOrigin;
              if (!note.isTieDestination || !origin) continue;
              const from = origin.beat.voice.bar.index;
              const to = note.beat.voice.bar.index;
              if (from === to) continue;
              const ids = [idMap.mhdIdOf(origin), idMap.mhdIdOf(note)].filter(
                (id): id is string => id !== undefined,
              );
              const runsAway = order.some((b, i) => b === from && order[i + 1] !== to);
              const arrivesAlone = order.some((b, i) => b === to && order[i - 1] !== from);
              if (runsAway || arrivesAlone) {
                diagnostics.push({
                  code: 'engine-policy',
                  severity: 'warning',
                  aspect: 'playback',
                  feature: 'note.tiedFromPrevious',
                  mhdIds: ids,
                  location: { bar: from },
                  detail: `The tie from bar ${from + 1} to bar ${to + 1} follows the written order (alphaTab): ${runsAway ? `where bar ${from + 1} is not followed by bar ${to + 1}, the origin still lasts into bar ${to + 1}'s length` : ''}${runsAway && arrivesAlone ? '; ' : ''}${arrivesAlone ? `where bar ${to + 1} is not preceded by bar ${from + 1}, the tied note is not struck` : ''}`,
                });
              }
            }
  return diagnostics;
}
