// The timeline of a document: written bar coordinates, the played bars, the tempo map and tick ↔
// millisecond conversion (MUSIC_ENGINE.md §3.5; ADR-0002 A33, A34, A36–A41). Pure; never stored.
//
// Two coordinate systems, kept apart:
// - written: master bar index and its start tick in written order (`written.barStartTicks`),
//   independent of repeats and jumps;
// - played: score ticks along the playback order (`played[].startTick`; the first played bar starts
//   at 0), the axis of the tempo map and of `tickToMs`/`msToTick`.
// Audio time (milliseconds) has its own origin: when bar 0 starts with a before-beat grace, alphaTab
// shifts its MIDI so that the grace, at a negative score tick, sounds from 0 ms (the lead-in,
// `leadInTicks`). 0 ms is score tick `-leadInTicks`; score tick 0 comes after the lead-in, and
// `durationMs` includes it. Score ticks and written positions are never shifted.
//
// Ticks (PPQ 960) follow alphaTab 1.9.0's own calculations exactly (A40 as revised): bar origins
// are integer sums of integer bar lengths (no drift); a position in a bar is
// `nominal × (numerator / denominator)`, fractional where alphaTab keeps the fraction
// (`ModelUtils.ratioPositionToTick`); a pickup bar (A33) lasts its longest voice laid out as
// alphaTab's `Voice.finish` does, from per-beat truncated durations. MHD fractions stay exact.
// Tempo (A34): every played occurrence of a bar applies its tempo changes at their positions
// (measured against the nominal bar length, also in a pickup bar); otherwise the last tempo played
// continues. Fermatas add no time (A41). The score ends at the end of the last played bar: a
// change at or after it (a position past the real length of a pickup played last) takes no effect.
import { PPQ } from '../constants.js';
import type { Beat, MasterBar, MhdDocument, TimeSignature } from '../schema/document.js';
import { ISSUE_CODES, type ValidationIssue } from '../validate/issues.js';
import { validateDocument } from '../validate/validate-document.js';
import { playbackOrder, type BarPass } from './playback-order.js';

export type PlayedBar = BarPass & {
  /** Start on the played axis (ticks). */
  startTick: number;
  lengthTicks: number;
};

export type TempoPoint = {
  /** Played-axis tick where this tempo starts. */
  tick: number;
  /** Quarter notes per minute. */
  bpm: number;
  /** Milliseconds at `tick`. */
  ms: number;
};

export type Timeline = {
  written: {
    /** Start tick of every master bar in written order. */
    barStartTicks: number[];
    /** Length of every master bar in ticks (nominal, a pickup bar its longest voice). */
    barLengthTicks: number[];
  };
  played: PlayedBar[];
  /**
   * Ticks of audio before score tick 0 (alphaTab's MIDI tick shift for a before-beat grace at the
   * very start; 0 without one). The audio-time origin, 0 ms, is at score tick `-leadInTicks`.
   */
  leadInTicks: number;
  /** Ascending by tick; the first point is at the audio-time origin (`-leadInTicks`). */
  tempo: TempoPoint[];
  totalTicks: number;
  /** From the audio-time origin to the end: the lead-in is included. */
  durationMs: number;
};

export type TimelineResult =
  | { ok: true; timeline: Timeline }
  | { ok: false; reason: 'invalid-document' | 'unsupported-structure'; issues: ValidationIssue[] };

function nominalLengths(masterBars: readonly MasterBar[]): number[] {
  let signature: TimeSignature = { numerator: 4, denominator: 4 };
  return masterBars.map((bar) => {
    if (bar.timeSignature) signature = bar.timeSignature;
    // alphaTab 1.9.0 `MasterBar.calculateDuration(false)`.
    return signature.numerator * valueToTicks(signature.denominator);
  });
}

/** `x | 0` of alphaTab: truncation of a non-negative number to an integer. */
const int = (value: number): number => Math.trunc(value);

/** alphaTab 1.9.0 `MidiUtils.valueToTicks`. */
const valueToTicks = (value: number): number => int(PPQ * (4 / value));

/** A main beat's playback length as alphaTab 1.9.0 computes it (`Beat._calculateDuration`). */
function beatTicks(beat: Beat): number {
  let ticks = valueToTicks(beat.duration.value);
  if (beat.duration.dots === 2) ticks = ticks + int(ticks / 4) * 3;
  else if (beat.duration.dots === 1) ticks = ticks + int(ticks / 2);
  const tuplet = beat.duration.tuplet;
  if (tuplet) ticks = int((ticks * tuplet.normal) / tuplet.actual);
  return ticks;
}

/**
 * A grace beat's playback length in alphaTab 1.9.0, from the size of its group (consecutive grace
 * beats of one voice), never from its written value: `Beat.finish` sets a grace's duration to an
 * eighth for a group of one, a 16th for two and a 32nd for three or more, and
 * `Beat.updateDurations` then plays an eighth as a 32nd (120 ticks), a 16th as a 64th (60) and a
 * 32nd as a 128th (30). The written value only affects notation (the Render Score reports it as
 * approximated).
 */
function graceTicks(groupSize: number): number {
  if (groupSize === 1) return valueToTicks(32);
  if (groupSize === 2) return valueToTicks(64);
  return valueToTicks(128);
}

/** For every beat, the size of the grace group it belongs to (0 for a main beat). */
function graceGroupSizes(beats: readonly Beat[]): number[] {
  const sizes = beats.map(() => 0);
  let start = 0;
  for (let index = 0; index <= beats.length; index++) {
    if (index < beats.length && beats[index]?.grace) continue;
    for (let member = start; member < index; member++) sizes[member] = index - start;
    start = index + 1;
  }
  return sizes;
}

type Laid = { start: number; length: number };

/**
 * A voice's length as alphaTab 1.9.0 computes it (`Voice.finish`, `Voice.calculateDuration`): beats
 * in order with their playback lengths; a before-beat grace group takes its time from the previous
 * main beat (at the start of the voice it starts before 0), an on-beat group from its own main
 * beat; the length runs from the first beat's start to the end of the last.
 */
function voiceLayout(beats: readonly Beat[]): { firstStart: number; length: number } {
  const laid: Laid[] = [];
  let tick = 0;
  let group: { beat: Beat; laid: Laid }[] = [];
  let previousMain: Laid | undefined;
  const groupSizes = graceGroupSizes(beats);
  for (const [index, beat] of beats.entries()) {
    if (beat.grace) {
      const entry = { start: tick, length: graceTicks(groupSizes[index] ?? 1) };
      laid.push(entry);
      group.push({ beat, laid: entry });
      tick += entry.length;
      continue;
    }
    const main: Laid = { start: 0, length: beatTicks(beat) };
    const firstGrace = group[0];
    const lastGrace = group[group.length - 1];
    if (firstGrace && lastGrace) {
      const stolen = lastGrace.laid.start + lastGrace.laid.length - firstGrace.laid.start;
      if (firstGrace.beat.grace === 'beforeBeat') {
        if (previousMain) {
          previousMain.length -= stolen;
          tick = previousMain.start + previousMain.length;
        } else {
          tick = -stolen;
        }
        for (const { laid: grace } of group) {
          grace.start = tick;
          tick += grace.length;
        }
      } else {
        main.length -= stolen;
        tick = lastGrace.laid.start + lastGrace.laid.length;
      }
    }
    main.start = tick;
    laid.push(main);
    previousMain = main;
    group = [];
    tick += main.length;
  }
  const first = laid[0];
  const last = laid[laid.length - 1];
  return first && last
    ? { firstStart: first.start, length: last.start + last.length - first.start }
    : { firstStart: 0, length: 0 };
}

/** A33: the pickup bar lasts as long as its longest voice, in alphaTab 1.9.0's calculation. */
function pickupLength(doc: MhdDocument): number {
  let longest = 0;
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      for (const voice of staff.bars[0]?.voices ?? []) {
        longest = Math.max(longest, voiceLayout(voice.beats).length);
      }
    }
  }
  return longest;
}

/**
 * The MIDI lead-in (alphaTab 1.9.0 `MidiFileGenerator._detectTickShift`): the magnitude of the
 * earliest first-beat start among bar 0's non-empty voices; a before-beat grace group at the very
 * start begins before tick 0. 0 without one.
 */
function leadIn(doc: MhdDocument): number {
  let earliest = 0;
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      for (const voice of staff.bars[0]?.voices ?? []) {
        if (voice.beats.length > 0)
          earliest = Math.min(earliest, voiceLayout(voice.beats).firstStart);
      }
    }
  }
  return Math.abs(earliest);
}

/**
 * Tick offset of a position inside a bar as alphaTab 1.9.0 computes it
 * (`ModelUtils.ratioPositionToTick` of the adapter's ratio): fractional where it is not whole.
 */
export function positionTicks(position: readonly [number, number], nominal: number): number {
  return nominal * (position[0] / position[1]);
}

/** The timeline of a valid document. */
export function buildTimeline(doc: MhdDocument): TimelineResult {
  const validation = validateDocument(doc);
  if (!validation.valid)
    return { ok: false, reason: 'invalid-document', issues: validation.issues };
  const order = playbackOrder(doc.masterBars);
  if (!order.ok) {
    return {
      ok: false,
      reason: 'unsupported-structure',
      issues: [
        {
          code: ISSUE_CODES.timelineUnsupported,
          severity: 'error',
          path: ['masterBars', order.masterBar],
          message: order.detail,
        },
      ],
    };
  }
  const nominal = nominalLengths(doc.masterBars);
  const lengths = [...nominal];
  if (doc.masterBars[0]?.isAnacrusis) lengths[0] = pickupLength(doc);
  const barStartTicks: number[] = [];
  lengths.reduce((start, length, index) => {
    barStartTicks[index] = start;
    return start + length;
  }, 0);

  let tick = 0;
  const played: PlayedBar[] = order.bars.map((entry) => {
    const lengthTicks = lengths[entry.bar] ?? 0;
    const bar: PlayedBar = { ...entry, startTick: tick, lengthTicks };
    tick += lengthTicks;
    return bar;
  });
  const totalTicks = tick;

  // A34: tempo changes of every played occurrence, in played order; a stable sort keeps the later
  // one at an equal tick last, so it wins (as alphaTab applies MIDI tempo events in file order).
  // alphaTab writes the first played bar's own tempo events before it detects the tick shift, so
  // they stay unshifted while every other event moves by the lead-in: on the score axis they lie
  // `leadInTicks` earlier (bar 0's starting tempo at the audio-time origin).
  const leadInTicks = leadIn(doc);
  const changes = played.flatMap((bar, index) =>
    (doc.masterBars[bar.bar]?.tempoChanges ?? []).map((change) => ({
      tick:
        bar.startTick +
        positionTicks(change.position, nominal[bar.bar] ?? 0) -
        (index === 0 ? leadInTicks : 0),
      bpm: change.bpm,
    })),
  );
  changes.sort((a, b) => a.tick - b.tick);
  // The score ends at `totalTicks`. A change at or after it takes no effect (a position past a
  // pickup's real length in the last played bar, A33): it is not in the tempo map, so no consumer
  // (the MIDI export's conductor track among them) extends the score with a silent tail.
  const effective = changes.filter((change, index) => index === 0 || change.tick < totalTicks);
  const tempo: TempoPoint[] = [];
  for (const change of effective) {
    const previous = tempo[tempo.length - 1];
    if (previous && previous.tick === change.tick) {
      previous.bpm = change.bpm;
      continue;
    }
    const ms = previous
      ? previous.ms + ticksToMillis(change.tick - previous.tick, previous.bpm)
      : 0;
    tempo.push({ tick: change.tick, bpm: change.bpm, ms });
  }
  const timeline: Timeline = {
    written: { barStartTicks, barLengthTicks: lengths },
    played,
    leadInTicks,
    tempo,
    totalTicks,
    durationMs: 0,
  };
  timeline.durationMs = tickToMs(timeline, totalTicks);
  return { ok: true, timeline };
}

function ticksToMillis(ticks: number, bpm: number): number {
  return (ticks * 60_000) / (bpm * PPQ);
}

/** Milliseconds from the audio-time origin at a score tick, clamped to `[-leadInTicks, totalTicks]`. */
export function tickToMs(timeline: Timeline, tick: number): number {
  const clamped = Math.min(Math.max(tick, -timeline.leadInTicks), timeline.totalTicks);
  let point = timeline.tempo[0];
  for (const candidate of timeline.tempo) {
    if (candidate.tick > clamped) break;
    point = candidate;
  }
  if (!point) return 0;
  return point.ms + ticksToMillis(clamped - point.tick, point.bpm);
}

/**
 * Played-axis tick at a millisecond time from the audio-time origin, clamped to the timeline (not
 * truncated): 0 ms is score tick `-leadInTicks`.
 */
export function msToTick(timeline: Timeline, ms: number): number {
  const clamped = Math.min(Math.max(ms, 0), timeline.durationMs);
  let point = timeline.tempo[0];
  for (const candidate of timeline.tempo) {
    if (candidate.ms > clamped) break;
    point = candidate;
  }
  if (!point) return 0;
  return Math.min(
    point.tick + ((clamped - point.ms) * point.bpm * PPQ) / 60_000,
    timeline.totalTicks,
  );
}
