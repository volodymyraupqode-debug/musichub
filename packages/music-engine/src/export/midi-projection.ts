// MHD → Standard MIDI File projection behind `exportMidi` (MUSIC_ENGINE.md §4.5; ADR-0002
// Amendment 21, A50–A55). Internal. It builds `SmfFile` tracks; `./smf.ts` writes the bytes. No
// alphaTab type is used here: the notes come from `buildNoteEvents` (A42, the established NoteEvent
// contract), everything else from MHD and music-model's timeline.
//
// - Time axis (A51): division 960 = MHD's PPQ, so one MIDI tick is one score tick. A file tick is
//   `round(scoreTick + leadInTicks)`, always from the absolute score tick (never from a rounded
//   delta), so no rounding error accumulates. The lead-in (a before-beat grace at the very start)
//   moves the whole file, as it moves the audio-time origin of the timeline.
// - Order (A51): the MHD playback order of the timeline (repeats, endings and jumps expanded).
// - Track 0, the conductor track: the title, the copyright, time and key signatures (in played
//   order, wherever they change) and the tempo map of the timeline.
// - One file track per MHD track (both staves of a two-staff track together), document order, named
//   after the track; channels from the A5 channel plan (`allocateChannels`), primary channel only.
// - Notes (A52): NoteEvents (alphaTab 1.9.0's performance of the notation), with `Note.velocity`
//   when MHD has one; a key struck again on its channel ends the sounding one.
// - Sustain pedal (A53): controller 64 on keyboard tracks, one pedal per track (A28 P5 rule).
// - Everything else MHD holds for performance that the file does not carry is reported (A54).
import {
  KEYBOARD_FAMILIES,
  PPQ,
  buildTimeline,
  positionTicks,
  type MasterBar,
  type MhdDocument,
  type Note,
  type NoteEvent,
  type Timeline,
  type Track,
  type ValidationIssue,
} from '@musichub/music-model';
import type { Diagnostic, DiagnosticSeverity } from '../diagnostics/diagnostic.js';
import { allocateChannels, type TrackChannels } from '../playback/channels.js';

const sameInstrument = (a: Track, b: Track): boolean =>
  a.instrument.midiProgram === b.instrument.midiProgram &&
  (a.instrument.bank ?? 0) === (b.instrument.bank ?? 0);
import { buildNoteEvents } from '../playback/note-events.js';
import type { SmfEvent, SmfFile, SmfTrack } from './smf.js';

export const MIDI_DIVISION = PPQ;

export type MidiProjection =
  | { ok: true; file: SmfFile; diagnostics: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[]; issues: ValidationIssue[] };

const MAX_7BIT = 127;
const SUSTAIN = 64;

/** Controller value of an MHD volume (0–1). */
export const volumeValue = (volume: number): number => Math.round(volume * MAX_7BIT);
/** Controller value of an MHD pan (−1 left … 0 centre … 1 right): 0, 64, 127. */
export const panValue = (pan: number): number => Math.round((pan + 1) * 63.5);
/** Microseconds per quarter note of a tempo in quarter notes per minute. */
export const tempoValue = (bpm: number): number => Math.round(60_000_000 / bpm);

type PlacedNote = {
  noteId: string;
  trackOrder: number;
  sequence: number;
  key: number;
  velocity: number;
  start: number;
  end: number;
};

/** One diagnostic per feature and detail, with every affected MHD id. */
type Collector = Map<
  string,
  { feature: string; severity: DiagnosticSeverity; ids: Set<string>; detail: string }
>;

function collect(
  into: Collector,
  feature: string,
  severity: DiagnosticSeverity,
  id: string,
  detail: string,
) {
  const key = `${feature}\u0000${detail}`;
  const entry = into.get(key) ?? { feature, severity, ids: new Set<string>(), detail };
  entry.ids.add(id);
  into.set(key, entry);
}

function collected(from: Collector, code: Diagnostic['code']): Diagnostic[] {
  return [...from.values()].map((entry) => ({
    code,
    severity: entry.severity,
    aspect: 'export',
    feature: entry.feature,
    mhdIds: [...entry.ids],
    detail: entry.detail,
  }));
}

const failure = (
  code: Diagnostic['code'],
  detail: string,
  issues: ValidationIssue[],
  diagnostics: Diagnostic[] = [],
): MidiProjection => ({
  ok: false,
  diagnostics: [
    { code, severity: 'error', aspect: 'export', feature: 'document', mhdIds: [], detail },
    ...diagnostics,
  ],
  issues,
});

/** The time and key signature in force at every written bar (MHD writes only changes). */
function signatures(masterBars: readonly MasterBar[]) {
  let time = { numerator: 4, denominator: 4 };
  let key = { fifths: 0, mode: 'major' as 'major' | 'minor' };
  return masterBars.map((bar) => {
    if (bar.timeSignature) time = bar.timeSignature;
    if (bar.keySignature) key = bar.keySignature;
    return { time, key, nominal: (time.numerator * PPQ * 4) / time.denominator };
  });
}

const WHOLE = PPQ * 4;
const DENOMINATORS = [1, 2, 4, 8, 16, 32, 64];

/**
 * A time signature exactly `ticks` long: the nominal denominator if it divides, else the smallest
 * power of two up to 64 that does; undefined when none does or the numerator would exceed 255.
 */
export function signatureOfLength(
  ticks: number,
  preferred: number,
): { numerator: number; denominator: number } | undefined {
  for (const denominator of [preferred, ...DENOMINATORS]) {
    const numerator = (ticks * denominator) / WHOLE;
    if (Number.isInteger(numerator) && numerator >= 1 && numerator <= 255)
      return { numerator, denominator };
  }
  return undefined;
}

function conductorTrack(
  doc: MhdDocument,
  timeline: Timeline,
  at: (tick: number) => number,
  diagnostics: Diagnostic[],
) {
  const events: SmfEvent[] = [{ tick: 0, type: 'trackName', text: doc.meta.title }];
  if (doc.meta.copyright) events.push({ tick: 0, type: 'copyright', text: doc.meta.copyright });
  const bars = signatures(doc.masterBars);
  let time: { numerator: number; denominator: number } | undefined;
  let key: { fifths: number; mode: string } | undefined;
  // A51: the file's first bar lasts the lead-in plus the first played bar. When that is not the
  // nominal length (a pickup bar, a leading grace), its own length is written as its time signature
  // and the nominal one from the second played bar, so that readers' bar lines fall where the
  // score has them.
  let irregularFirst = false;
  const first = bars[timeline.played[0]?.bar ?? 0];
  const second = timeline.played[1];
  const firstLength = second ? at(second.startTick) : at(timeline.totalTicks);
  if (first && firstLength !== first.nominal) {
    const irregular = signatureOfLength(firstLength, first.time.denominator);
    if (irregular) {
      events.push({ tick: 0, type: 'timeSignature', ...irregular });
      irregularFirst = true;
    } else {
      diagnostics.push({
        code: 'approximated',
        severity: 'info',
        aspect: 'export',
        feature: 'masterBar.isAnacrusis',
        mhdIds: [doc.masterBars[0]?.id ?? ''],
        detail: `The first bar lasts ${firstLength} ticks, which no MIDI time signature can express; it is written with the nominal time signature, so readers may place later bar lines differently`,
      });
    }
  }
  timeline.played.forEach((played, index) => {
    const bar = bars[played.bar];
    if (!bar) return;
    const tick = index === 0 ? 0 : at(played.startTick);
    if (index === 0 && irregularFirst) {
      // the nominal signature follows at the second played bar (`time` stays unset)
    } else if (
      !time ||
      time.numerator !== bar.time.numerator ||
      time.denominator !== bar.time.denominator
    ) {
      time = bar.time;
      events.push({ tick, type: 'timeSignature', ...bar.time });
    }
    if (!key || key.fifths !== bar.key.fifths || key.mode !== bar.key.mode) {
      key = bar.key;
      events.push({
        tick,
        type: 'keySignature',
        fifths: bar.key.fifths,
        minor: bar.key.mode === 'minor',
      });
    }
  });
  // The first tempo point is the audio-time origin: tick 0 of the file.
  timeline.tempo.forEach((point, index) => {
    events.push({
      tick: index === 0 ? 0 : at(point.tick),
      type: 'tempo',
      microsecondsPerQuarter: tempoValue(point.bpm),
    });
  });
  return events;
}

/**
 * Pedal intervals of one keyboard track on the score axis (A28 P5 rule): the staves combine with
 * OR, all transitions at one tick are applied together, a later marking of one staff wins at an
 * equal tick, a pedal still down at the end is released at the end of the last played bar.
 */
export function pedalIntervals(
  track: Track,
  doc: MhdDocument,
  timeline: Timeline,
): { down: number; up: number }[] {
  const bars = signatures(doc.masterBars);
  const transitions: { tick: number; order: number; staff: number; down: boolean }[] = [];
  let order = 0;
  for (const played of timeline.played) {
    const nominal = bars[played.bar]?.nominal ?? 0;
    track.staves.forEach((staff, staffIndex) => {
      for (const mark of staff.bars[played.bar]?.sustainPedal ?? []) {
        transitions.push({
          tick: played.startTick + positionTicks(mark.position, nominal),
          order: order++,
          staff: staffIndex,
          down: mark.type === 'down',
        });
      }
    });
  }
  transitions.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const staves = new Map<number, boolean>();
  const isDown = () => [...staves.values()].some(Boolean);
  const intervals: { down: number; up: number }[] = [];
  let downAt: number | undefined;
  for (let i = 0; i < transitions.length;) {
    const tick = transitions[i]?.tick ?? 0;
    const before = isDown();
    for (; i < transitions.length && transitions[i]?.tick === tick; i++) {
      const transition = transitions[i];
      if (transition) staves.set(transition.staff, transition.down);
    }
    const after = isDown();
    if (!before && after) downAt = tick;
    if (before && !after && downAt !== undefined) {
      intervals.push({ down: downAt, up: tick });
      downAt = undefined;
    }
  }
  if (downAt !== undefined) intervals.push({ down: downAt, up: timeline.totalTicks });
  return intervals;
}

/**
 * A52 on one channel (all tracks that share it): a key struck while the same key still sounds ends
 * the sounding note at that tick; two strikes of one key at one tick become one note (the longer
 * length, the higher velocity). Across file tracks sharing a channel, a note-off and a note-on of
 * one key at one tick have no defined order, so such a note-off moves one tick earlier.
 */
function resolveChannel(notes: PlacedNote[], report: Collector): PlacedNote[] {
  const sorted = [...notes].sort(
    (a, b) => a.start - b.start || a.trackOrder - b.trackOrder || a.sequence - b.sequence,
  );
  const sounding = new Map<number, PlacedNote>();
  const kept: PlacedNote[] = [];
  for (const note of sorted) {
    const active = sounding.get(note.key);
    if (active && active.end > note.start) {
      if (active.start === note.start) {
        active.end = Math.max(active.end, note.end);
        active.velocity = Math.max(active.velocity, note.velocity);
        collect(
          report,
          'note.pitch',
          'info',
          note.noteId,
          'Two notes strike the same key on the same MIDI channel at the same time; they are written as one note (the longer length, the higher velocity)',
        );
        continue;
      }
      active.end = note.start;
      collect(
        report,
        'note.duration',
        'info',
        active.noteId,
        'A note is struck again on the same key and MIDI channel while it still sounds; the sounding note ends where the new one starts',
      );
    }
    sounding.set(note.key, note);
    kept.push(note);
  }
  const strikes = new Map<string, Set<number>>();
  for (const note of kept) {
    const key = `${note.key}@${note.start}`;
    const tracks = strikes.get(key) ?? new Set<number>();
    tracks.add(note.trackOrder);
    strikes.set(key, tracks);
  }
  for (const note of kept) {
    const others = strikes.get(`${note.key}@${note.end}`);
    if (!others || [...others].every((track) => track === note.trackOrder)) continue;
    if (note.end - 1 <= note.start) {
      collect(
        report,
        'note.duration',
        'warning',
        note.noteId,
        'A one-tick note ends where another track on the same MIDI channel strikes the same key; it cannot end earlier, so a reader may end the new note at once',
      );
      continue;
    }
    note.end -= 1;
    collect(
      report,
      'note.duration',
      'info',
      note.noteId,
      'A note ends where another track on the same MIDI channel strikes the same key; it ends one tick earlier so that the new note is never cut off',
    );
  }
  return kept;
}

const EFFECT_LOSSES: {
  feature: string;
  severity: DiagnosticSeverity;
  detail: string;
  note?: (note: Note) => boolean;
  beat?: (
    beat: MhdDocument['tracks'][number]['staves'][number]['bars'][number]['voices'][number]['beats'][number],
  ) => boolean;
}[] = [
  {
    feature: 'note.effects.bend',
    severity: 'warning',
    detail:
      'Bends are not written to the MIDI file (no pitch-bend events in this version); the note sounds at its unbent pitch',
    note: (note) => note.effects?.bend !== undefined,
  },
  {
    feature: 'note.effects.slideOut',
    severity: 'warning',
    detail:
      'Slides are not written to the MIDI file (no pitch-bend events in this version); after a legato slide the target note is not struck again and the first note is held at its own pitch',
    note: (note) => note.effects?.slideOut !== undefined,
  },
  {
    feature: 'note.effects.slideIn',
    severity: 'warning',
    detail:
      'Slides into a note are not written to the MIDI file (no pitch-bend events in this version)',
    note: (note) => note.effects?.slideIn !== undefined,
  },
  {
    feature: 'note.effects.vibrato',
    severity: 'warning',
    detail: 'Vibrato is not written to the MIDI file (no pitch-bend events in this version)',
    note: (note) => note.effects?.vibrato !== undefined,
  },
  {
    feature: 'beat.effects.vibrato',
    severity: 'warning',
    detail: 'Beat vibrato is not written to the MIDI file (no pitch-bend events in this version)',
    beat: (beat) => beat.effects?.vibrato !== undefined,
  },
  {
    feature: 'beat.effects.whammy',
    severity: 'warning',
    detail: 'Whammy bar is not written to the MIDI file (no pitch-bend events in this version)',
    beat: (beat) => beat.effects?.whammy !== undefined,
  },
  {
    feature: 'beat.effects.fadeIn',
    severity: 'warning',
    detail: 'Fade-in is not written to the MIDI file (no expression changes in this version)',
    beat: (beat) => beat.effects?.fadeIn === true,
  },
  {
    feature: 'beat.effects.crescendo',
    severity: 'info',
    detail:
      'Crescendo and decrescendo have no MIDI events; the velocity follows the dynamic marks only, as in playback',
    beat: (beat) => beat.effects?.crescendo !== undefined,
  },
  {
    feature: 'beat.lyrics',
    severity: 'info',
    detail: 'Lyrics are not written to the MIDI file',
    beat: (beat) => beat.lyrics !== undefined,
  },
];

function effectLosses(tracks: readonly Track[], report: Collector) {
  for (const track of tracks)
    for (const staff of track.staves)
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats) {
            for (const loss of EFFECT_LOSSES) {
              if (loss.beat?.(beat))
                collect(report, loss.feature, loss.severity, beat.id, loss.detail);
              for (const note of beat.notes)
                if (loss.note?.(note))
                  collect(report, loss.feature, loss.severity, note.id, loss.detail);
            }
          }
}

/** The SMF tracks of a valid MHD document, or the reason there are none. */
export function projectMidi(doc: MhdDocument): MidiProjection {
  const timelineResult = buildTimeline(doc);
  if (!timelineResult.ok) {
    return failure(
      timelineResult.reason === 'invalid-document' ? 'invalid-document' : 'unsupported',
      timelineResult.reason === 'invalid-document'
        ? 'The document fails validateDocument; it is not exported'
        : `The timeline cannot order this document (${timelineResult.issues[0]?.message ?? 'unsupported structure'}); it is not exported`,
      timelineResult.issues,
    );
  }
  const timeline = timelineResult.timeline;
  const noteEvents = buildNoteEvents(doc);
  if (!noteEvents.ok) {
    return failure(
      'unsupported',
      'No note events can be built for this document; it is not exported',
      noteEvents.issues,
      noteEvents.diagnostics.map((d) => ({ ...d, aspect: 'export' })),
    );
  }

  const diagnostics: Diagnostic[] = [];
  // A52 (owner decision 2026-12-09): the playback velocity; `Note.velocity` is reported below.
  for (const d of noteEvents.diagnostics) {
    if (d.feature !== 'note.velocity') diagnostics.push({ ...d, aspect: 'export' });
  }
  // The file starts at the earliest sound: the timeline's lead-in, or an earlier note event (a
  // leading before-beat grace whose MHD duration alphaTab 1.9.0 changes; the timeline's lead-in is
  // then shorter than where alphaTab's generator places the grace). One shift for the whole file.
  const earliest = noteEvents.events.reduce((min, event) => Math.min(min, event.startTick), 0);
  const lead = Math.max(timeline.leadInTicks, Math.ceil(-earliest));
  if (lead > timeline.leadInTicks) {
    diagnostics.push({
      code: 'approximated',
      severity: 'info',
      aspect: 'export',
      feature: 'beat.grace',
      mhdIds: noteEvents.events
        .filter((event) => event.startTick < -timeline.leadInTicks)
        .map((event) => event.noteId),
      detail: `A leading before-beat grace starts ${lead} ticks before the first bar, earlier than the timeline's lead-in of ${timeline.leadInTicks} ticks; the whole file starts at the grace`,
    });
  }
  const at = (tick: number) => Math.round(tick + lead);
  const endTick = at(timeline.totalTicks);

  // A53 (owner decision 2026-12-09): every track is written or the export fails. A track the
  // channel plan cannot place, and a percussion track whose program or bank differs from the
  // first percussion track's (all share channel 10), would need incompatible sharing.
  const plan = allocateChannels(doc);
  const written: { track: Track; channels: TrackChannels; channel: number }[] = [];
  const unplaceable: { track: Track; trackIndex: number; reason: string }[] = [];
  let firstKit: Track | undefined;
  for (const entry of plan.tracks) {
    const track = doc.tracks[entry.trackIndex];
    if (!track) continue;
    if (!entry.playback) {
      unplaceable.push({
        track,
        trackIndex: entry.trackIndex,
        reason: `all 15 melodic channels are in use and none has program ${track.instrument.midiProgram}, bank ${track.instrument.bank ?? 0}`,
      });
      continue;
    }
    if (track.instrument.percussion) {
      if (!firstKit) firstKit = track;
      else if (!sameInstrument(firstKit, track)) {
        unplaceable.push({
          track,
          trackIndex: entry.trackIndex,
          reason: `percussion shares channel 10, and its program ${track.instrument.midiProgram}, bank ${track.instrument.bank ?? 0} differs from track "${firstKit.name}"`,
        });
        continue;
      }
    }
    written.push({ track, channels: entry, channel: entry.playback.primary });
  }
  if (unplaceable.length > 0) {
    return {
      ok: false,
      diagnostics: unplaceable.map(({ track, trackIndex, reason }) => ({
        code: 'limit-exceeded',
        severity: 'error',
        aspect: 'export',
        feature: 'track.instrument',
        mhdIds: [track.id],
        location: { track: trackIndex },
        detail: `Track "${track.name}" cannot have a MIDI channel of its own or share one with a track of the same instrument (${reason}); the MIDI file is not written`,
      })),
      issues: [],
    };
  }

  const report: Collector = new Map();
  const losses: Collector = new Map();
  effectLosses(
    written.map((w) => w.track),
    losses,
  );
  const explicit = written.flatMap((w) =>
    w.track.staves.flatMap((staff) =>
      staff.bars.flatMap((bar) =>
        bar.voices.flatMap((voice) =>
          voice.beats.flatMap((beat) =>
            beat.notes.flatMap((note) => (note.velocity === undefined ? [] : [note.id])),
          ),
        ),
      ),
    ),
  );
  if (explicit.length > 0) {
    diagnostics.push({
      code: 'playback-ignored',
      severity: 'warning',
      aspect: 'export',
      feature: 'note.velocity',
      mhdIds: explicit,
      detail:
        "The MIDI file uses the velocity MusicHub playback plays (from the dynamics and accents); a note's own velocity is not used in playback and is not written",
    });
  }
  const mixed = written.filter((w) => w.track.mixer.mute || w.track.mixer.solo);
  if (mixed.length > 0) {
    diagnostics.push({
      code: 'playback-ignored',
      severity: 'info',
      aspect: 'export',
      feature: 'track.mixer',
      mhdIds: mixed.map((w) => w.track.id),
      detail: 'Mute and solo are mixer states, not MIDI data: every track is written and sounds',
    });
  }

  // Channel set-up: the first track on a channel sets bank, program, volume and pan.
  const owners = new Map<number, Track>();
  const byTrack = new Map<string, NoteEvent[]>();
  for (const event of noteEvents.events) {
    const list = byTrack.get(event.trackId) ?? [];
    list.push(event);
    byTrack.set(event.trackId, list);
  }
  const placed = new Map<number, PlacedNote[]>();
  const pedalled: { track: Track; channel: number }[] = [];
  const tracks: SmfTrack[] = [];
  const events: SmfEvent[][] = [];
  written.forEach(({ track, channel }, trackOrder) => {
    const own: SmfEvent[] = [{ tick: 0, type: 'trackName', text: track.name }];
    events.push(own);
    const owner = owners.get(channel);
    if (!owner) {
      owners.set(channel, track);
      const bank = track.instrument.bank ?? 0;
      own.push(
        { tick: 0, type: 'controlChange', channel, controller: 0, value: bank >> 7 },
        { tick: 0, type: 'controlChange', channel, controller: 32, value: bank & MAX_7BIT },
        { tick: 0, type: 'programChange', channel, program: track.instrument.midiProgram },
        {
          tick: 0,
          type: 'controlChange',
          channel,
          controller: 7,
          value: volumeValue(track.mixer.volume),
        },
        {
          tick: 0,
          type: 'controlChange',
          channel,
          controller: 10,
          value: panValue(track.mixer.pan),
        },
      );
    } else {
      const same =
        owner.instrument.midiProgram === track.instrument.midiProgram &&
        (owner.instrument.bank ?? 0) === (track.instrument.bank ?? 0) &&
        volumeValue(owner.mixer.volume) === volumeValue(track.mixer.volume) &&
        panValue(owner.mixer.pan) === panValue(track.mixer.pan);
      diagnostics.push({
        code: 'engine-policy',
        severity: same ? 'info' : 'warning',
        aspect: 'export',
        feature: 'track.mixer',
        mhdIds: [track.id, owner.id],
        detail: same
          ? `Track "${track.name}" shares MIDI channel ${channel + 1} with track "${owner.name}" (same program, bank, volume and pan)`
          : `Track "${track.name}" shares MIDI channel ${channel + 1} with track "${owner.name}", whose program, bank, volume and pan apply to both`,
      });
    }

    const list = placed.get(channel) ?? [];
    (byTrack.get(track.id) ?? []).forEach((event, sequence) => {
      if (event.pitch < 0 || event.pitch > MAX_7BIT) {
        collect(
          report,
          'note.pitch',
          'warning',
          event.noteId,
          'A note sounds outside the MIDI key range 0–127 and is left out of the MIDI file',
        );
        return;
      }
      const start = at(event.startTick);
      let end = at(event.startTick + event.durationTicks);
      if (end <= start) {
        end = start + 1;
        collect(
          report,
          'note.duration',
          'info',
          event.noteId,
          'A note shorter than one MIDI tick is written one tick long',
        );
      }
      list.push({
        noteId: event.noteId,
        trackOrder,
        sequence,
        key: event.pitch,
        velocity: Math.min(MAX_7BIT, Math.max(1, Math.round(event.velocity))),
        start,
        end,
      });
    });
    placed.set(channel, list);

    if ((KEYBOARD_FAMILIES as readonly string[]).includes(track.instrument.family)) {
      const intervals = pedalIntervals(track, doc, timeline);
      if (intervals.length > 0) pedalled.push({ track, channel });
      for (const interval of intervals) {
        own.push(
          {
            tick: at(interval.down),
            type: 'controlChange',
            channel,
            controller: SUSTAIN,
            value: 127,
          },
          { tick: at(interval.up), type: 'controlChange', channel, controller: SUSTAIN, value: 0 },
        );
      }
    }
  });

  // Controller 64 belongs to the channel: on a shared channel a pedal also holds the other tracks.
  for (const { track, channel } of pedalled) {
    const others = written.filter((w) => w.channel === channel && w.track.id !== track.id);
    if (others.length === 0) continue;
    diagnostics.push({
      code: 'engine-policy',
      severity: 'warning',
      aspect: 'export',
      feature: 'bar.sustainPedal',
      mhdIds: [track.id, ...others.map((w) => w.track.id)],
      detail: `Track "${track.name}" shares MIDI channel ${channel + 1} with ${others.map((w) => `"${w.track.name}"`).join(', ')}; its sustain pedal (controller 64) also holds their notes`,
    });
  }
  for (const channelNotes of placed.values()) {
    for (const note of resolveChannel(channelNotes, report)) {
      const own = events[note.trackOrder];
      const channel = written[note.trackOrder]?.channel ?? 0;
      own?.push(
        { tick: note.start, type: 'noteOn', channel, key: note.key, velocity: note.velocity },
        { tick: note.end, type: 'noteOff', channel, key: note.key, velocity: 64 },
      );
    }
  }
  for (const own of events) tracks.push({ events: own, endTick });

  const conductor = conductorTrack(doc, timeline, at, diagnostics);
  diagnostics.push(...collected(losses, 'unsupported'), ...collected(report, 'approximated'));
  return {
    ok: true,
    file: {
      format: 1,
      division: MIDI_DIVISION,
      tracks: [{ events: conductor, endTick }, ...tracks],
    },
    diagnostics,
  };
}
