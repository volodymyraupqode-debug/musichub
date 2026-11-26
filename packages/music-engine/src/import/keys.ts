// Concert keys (A26 K3) and sounding spellings (K2) from alphaTab's written, per-staff data.
// The A22 derivation in music-model is the reference: the importer only picks the concert value
// whose derivation reproduces what alphaTab stores, and reports when none does.
import {
  writtenKeyShift,
  writtenKeySignature,
  writtenSpelling,
  type KeySignature,
  type Note,
} from '@musichub/music-model';

type Spelling = NonNullable<Note['spelling']>;
type Step = Spelling['step'];

const mod = (value: number, divisor: number): number => ((value % divisor) + divisor) % divisor;

/** True when a staff's written key equals its concert key (K3: transposition modulo 12 is zero). */
export function isKeyNeutral(transpositionPitch: number): boolean {
  return mod(transpositionPitch, 12) === 0;
}

/** Fewest accidentals; at a ±6 tie the written key's sign decides, sharps for a written C (K3). */
function pick(candidates: readonly number[], written: number): number | undefined {
  if (candidates.length === 0) return undefined;
  const fewest = Math.min(...candidates.map((fifths) => Math.abs(fifths)));
  const tied = candidates.filter((fifths) => Math.abs(fifths) === fewest);
  if (tied.length === 1) return tied[0];
  return written < 0 ? -fewest : fewest;
}

export type ConcertKey = { key: KeySignature; reproduced: boolean };

/**
 * Concert key for the authoritative staff's written key. Candidates are the concert keys whose A22
 * written key equals `written`; when none exists, the keys whose fifths are congruent to it after
 * removing the A22 fifths step, and `reproduced` is false.
 */
export function concertKeyFor(written: KeySignature, transpositionPitch: number): ConcertKey {
  const all = Array.from({ length: 15 }, (_, index) => index - 7);
  const exact = all.filter(
    (fifths) =>
      writtenKeySignature({ fifths, mode: written.mode }, transpositionPitch).fifths ===
      written.fifths,
  );
  if (exact.length > 0) {
    return {
      key: { fifths: pick(exact, written.fifths) ?? written.fifths, mode: written.mode },
      reproduced: true,
    };
  }
  const step = mod(7 * mod(-transpositionPitch, 12), 12);
  const congruent = all.filter((fifths) => mod(fifths + step - written.fifths, 12) === 0);
  return {
    key: { fifths: pick(congruent, written.fifths) ?? written.fifths, mode: written.mode },
    reproduced: false,
  };
}

// Line of fifths: F C G D A E B, then the same letters one accidental higher (as in music-model).
const FIFTHS_ORDER: readonly Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const STEP_SEMITONES: Readonly<Record<Step, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};
const NATURAL_STEPS = new Map<number, Step>(
  (Object.entries(STEP_SEMITONES) as [Step, number][]).map(([step, semitone]) => [semitone, step]),
);

function toFifths(spelling: Spelling): number {
  return FIFTHS_ORDER.indexOf(spelling.step) - 1 + 7 * spelling.alter;
}

function fromFifths(fifths: number): Spelling {
  return {
    step: FIFTHS_ORDER[mod(fifths + 1, 7)] as Step,
    alter: Math.floor((fifths + 1) / 7),
  };
}

/** Spelling of a MIDI pitch with a forced alter, or undefined when no natural step fits. */
export function spellingWithAlter(pitch: number, alter: number): Spelling | undefined {
  const step = NATURAL_STEPS.get(mod(pitch - alter, 12));
  return step === undefined ? undefined : { step, alter };
}

export type SoundingSpelling =
  { kind: 'ok'; spelling: Spelling } | { kind: 'not-reproduced'; written: Spelling };

/**
 * Sounding spelling for an explicit written spelling (K2): shifted back by the A22 fifths step of
 * the staff's written key. Accepted only when A22 `writtenSpelling` gives the written spelling back.
 */
export function soundingSpelling(
  written: Spelling,
  concert: KeySignature,
  transpositionPitch: number,
): SoundingSpelling {
  const shift = writtenKeyShift(concert, transpositionPitch);
  const sounding = fromFifths(toFifths(written) - shift);
  if (Math.abs(sounding.alter) > 2) return { kind: 'not-reproduced', written };
  const back = writtenSpelling(sounding, concert, transpositionPitch);
  if (back.step !== written.step || back.alter !== written.alter) {
    return { kind: 'not-reproduced', written };
  }
  return { kind: 'ok', spelling: sounding };
}
