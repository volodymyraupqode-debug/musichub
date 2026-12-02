// DerivedMeta (API.md §5; MUSIC_ENGINE.md §3.5; owner decisions 2026-12-02, ADR-0002 A35).
// Search and list metadata derived from the canonical document on the client; never stored in
// MHD and never a second source of truth. Pure and deterministic.
//
// `summary.durationMs` needs the played order and the tempo across jumps (the timeline, ADR-0002
// A33–A34), which does not exist yet, so `deriveMeta` returns everything except it (A35, D1).
import { validateDocument } from '../validate/validate-document.js';
import type { ValidationIssue } from '../validate/issues.js';
import type { KeySignature, MhdDocument, Staff, Track } from '../schema/document.js';

/** The DerivedMeta of API.md §5, sent with a saved document (Phase 4). */
export type DerivedMeta = {
  summary: {
    bars: number;
    /** Played duration; computed by the timeline (not implemented yet, A35 D1). */
    durationMs: number;
    /** bpm of the tempo at bar 0, position [0, 1]. */
    tempo: number;
    /** Bar 0, "numerator/denominator". */
    timeSignature: string;
    /** Bar 0 concert key, "<tonic> major|minor", spelled from its fifths. */
    keySignature: string;
    trackCount: number;
  };
  tracks: DerivedTrackMeta[];
};

export type DerivedTrackMeta = {
  /** 0-based index in `document.tracks`. */
  position: number;
  name: string;
  /** The MHD instrument family, unchanged. */
  instrumentFamily: string;
  midiProgram: number;
  /** Some staff of the track shows tablature (`display.tab`). */
  hasTab: boolean;
  /** Some staff of the track shows standard notation (`display.standard`). */
  hasNotation: boolean;
  /** Strings of the first stringed staff; null without one. */
  stringCount: number | null;
  /** The first stringed staff's tuning as note names, lowest string first ("E2 A2 D3 G3 B3 E4"). */
  tuning: string | null;
};

/** DerivedMeta without `summary.durationMs`, which needs the timeline. */
export type DerivedMetaWithoutDuration = {
  summary: Omit<DerivedMeta['summary'], 'durationMs'>;
  tracks: DerivedTrackMeta[];
};

export type DeriveMetaResult =
  { ok: true; meta: DerivedMetaWithoutDuration } | { ok: false; issues: ValidationIssue[] };

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
/** Major tonics for fifths −7…7 (index fifths + 7). */
const MAJOR_TONICS = [
  'Cb',
  'Gb',
  'Db',
  'Ab',
  'Eb',
  'Bb',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'C#',
] as const;
/** Minor tonics for fifths −7…7 (index fifths + 7). */
const MINOR_TONICS = [
  'Ab',
  'Eb',
  'Bb',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'C#',
  'G#',
  'D#',
  'A#',
] as const;

/** A MIDI pitch as a note name with sharps and octave, C4 = 60 ("E2" = 40). */
export function noteName(pitch: number): string {
  return `${NOTE_NAMES[pitch % 12] ?? '?'}${Math.floor(pitch / 12) - 1}`;
}

/** "<tonic> major|minor" spelled from the key's fifths ("D major", "Bb minor"). */
export function keySignatureName(key: KeySignature): string {
  const tonics = key.mode === 'major' ? MAJOR_TONICS : MINOR_TONICS;
  return `${tonics[key.fifths + 7] ?? '?'} ${key.mode}`;
}

function trackMeta(track: Track, position: number): DerivedTrackMeta {
  const stringed: Staff | undefined = track.staves.find((staff) => staff.stringed !== undefined);
  const tuning = stringed?.stringed?.tuning;
  return {
    position,
    name: track.name,
    instrumentFamily: track.instrument.family,
    midiProgram: track.instrument.midiProgram,
    hasTab: track.staves.some((staff) => staff.display.tab),
    hasNotation: track.staves.some((staff) => staff.display.standard),
    stringCount: tuning ? tuning.length : null,
    // MHD stores the highest string first; the text lists the lowest first.
    tuning: tuning ? [...tuning].reverse().map(noteName).join(' ') : null,
  };
}

/**
 * The DerivedMeta of a valid document, without `summary.durationMs` (A35). An invalid document
 * (any `error` issue of `validateDocument`) gives its issues and no metadata.
 */
export function deriveMeta(doc: MhdDocument): DeriveMetaResult {
  const validation = validateDocument(doc);
  if (!validation.valid) return { ok: false, issues: validation.issues };
  const first = doc.masterBars[0];
  const tempo = first?.tempoChanges?.find(
    (change) => change.position[0] === 0 && change.position[1] === 1,
  );
  // Invariant 8 guarantees all three on a valid document.
  if (!first?.timeSignature || !first.keySignature || !tempo) {
    throw new Error('A valid document has a time signature, key and tempo in bar 0');
  }
  return {
    ok: true,
    meta: {
      summary: {
        bars: doc.masterBars.length,
        tempo: tempo.bpm,
        timeSignature: `${first.timeSignature.numerator}/${first.timeSignature.denominator}`,
        keySignature: keySignatureName(first.keySignature),
        trackCount: doc.tracks.length,
      },
      tracks: doc.tracks.map(trackMeta),
    },
  };
}
