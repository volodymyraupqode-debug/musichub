// The timeline of a document: written bar coordinates, the played bars, the tempo map and tick ↔
// millisecond conversion (MUSIC_ENGINE.md §3.5; ADR-0002 A33, A34, A36–A41). Pure; never stored.
//
// Two coordinate systems, kept apart:
// - written: master bar index and its start tick in written order (`written.barStartTicks`),
//   independent of repeats and jumps;
// - played: ticks along the playback order (`played[].startTick`), the axis of the tempo map, of
//   milliseconds and of `durationMs`.
//
// Ticks (PPQ 960) are integers. MHD fractions stay exact; a fraction becomes a tick only once, by
// truncation (A40): a position in a bar is `trunc(position × nominal bar length)` from the bar's
// integer origin; a pickup bar (A33) lasts the exact length of its longest voice, truncated once.
// Tempo (A34): every played occurrence of a bar applies its tempo changes at their positions
// (measured against the nominal bar length, also in a pickup bar); otherwise the last tempo played
// continues. Fermatas add no time (A41).
import { PPQ } from '../constants.js';
import type { MasterBar, MhdDocument, TimeSignature } from '../schema/document.js';
import { ISSUE_CODES, type ValidationIssue } from '../validate/issues.js';
import {
  add,
  barTicks,
  durationTicks,
  ZERO,
  compare,
  type Rational,
} from '../validate/rational.js';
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
  /** Ascending by tick; the first point is at tick 0. */
  tempo: TempoPoint[];
  totalTicks: number;
  durationMs: number;
};

export type TimelineResult =
  | { ok: true; timeline: Timeline }
  | { ok: false; reason: 'invalid-document' | 'unsupported-structure'; issues: ValidationIssue[] };

/** `trunc(a / b)` for non-negative integers. */
const truncate = (value: Rational): number => Math.trunc(value.numerator / value.denominator);

function nominalLengths(masterBars: readonly MasterBar[]): number[] {
  let signature: TimeSignature = { numerator: 4, denominator: 4 };
  return masterBars.map((bar) => {
    if (bar.timeSignature) signature = bar.timeSignature;
    return truncate(barTicks(signature));
  });
}

/** A33: the exact length of the pickup bar's longest voice (grace beats take no time). */
function pickupLength(doc: MhdDocument): Rational {
  let longest = ZERO;
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      for (const voice of staff.bars[0]?.voices ?? []) {
        let length = ZERO;
        for (const beat of voice.beats)
          if (!beat.grace) length = add(length, durationTicks(beat.duration));
        if (compare(length, longest) > 0) longest = length;
      }
    }
  }
  return longest;
}

/** Tick offset of a position inside a bar (A40). */
export function positionTicks(position: readonly [number, number], nominal: number): number {
  return Math.trunc((position[0] * nominal) / position[1]);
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
  if (doc.masterBars[0]?.isAnacrusis) lengths[0] = truncate(pickupLength(doc));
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
  const changes = played.flatMap((bar) =>
    (doc.masterBars[bar.bar]?.tempoChanges ?? []).map((change) => ({
      tick: bar.startTick + positionTicks(change.position, nominal[bar.bar] ?? 0),
      bpm: change.bpm,
    })),
  );
  changes.sort((a, b) => a.tick - b.tick);
  const tempo: TempoPoint[] = [];
  for (const change of changes) {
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

/** Milliseconds at a played-axis tick, clamped to the timeline. */
export function tickToMs(timeline: Timeline, tick: number): number {
  const clamped = Math.min(Math.max(tick, 0), timeline.totalTicks);
  let point = timeline.tempo[0];
  for (const candidate of timeline.tempo) {
    if (candidate.tick > clamped) break;
    point = candidate;
  }
  if (!point) return 0;
  return point.ms + ticksToMillis(clamped - point.tick, point.bpm);
}

/** Played-axis tick at a millisecond time, clamped to the timeline (not truncated). */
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
