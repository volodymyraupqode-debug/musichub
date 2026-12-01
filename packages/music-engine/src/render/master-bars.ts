// MHD master bars → alphaTab MasterBars of the Render Score (MUSIC_ENGINE.md §4.1, ADR-0002 A4,
// A27). MHD stores changes only; alphaTab needs the value of every bar.
import * as alphaTab from '@coderline/alphatab';
import {
  PPQ,
  type KeySignature,
  type MasterBar,
  type MhdDocument,
  type TimeSignature,
} from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import type { RenderContext } from './context.js';
import { DIRECTION, TRIPLET_FEEL, TRIPLET_FEEL_NONE, lookup } from './enums.js';

/** alphaTab stores alternate endings in a 32-bit mask (bit n − 1 = ending n). */
export const MASK_ENDINGS = 32;
/** alphaTab 1.9.0 draws the numbers of endings 1–8 only (`MasterBar.MaxAlternateEndings`). */
export const DRAWN_ENDINGS = 8;

/** Bar length in ticks of a time signature. */
export function barTicks(time: TimeSignature): number {
  return (PPQ * 4 * time.numerator) / time.denominator;
}

/** The time signature in force at every master bar (bar 0 always sets one, invariant 8). */
export function resolvedTimeSignatures(doc: MhdDocument): TimeSignature[] {
  let current: TimeSignature = { numerator: 4, denominator: 4 };
  return doc.masterBars.map((masterBar) => {
    if (masterBar.timeSignature) current = masterBar.timeSignature;
    return current;
  });
}

/** The concert key in force at every master bar (bar 0 always sets one, invariant 8). */
export function resolvedConcertKeys(doc: MhdDocument): KeySignature[] {
  let current: KeySignature = { fifths: 0, mode: 'major' };
  return doc.masterBars.map((masterBar) => {
    if (masterBar.keySignature) current = masterBar.keySignature;
    return current;
  });
}

/**
 * alphaTab mask of the endings 1–32. Bit 32 is set with an unsigned shift so that ending 32 is
 * never wrapped onto ending 1. Endings above 32 are never put into the mask; a document with one
 * is rejected before any Score is built (`endingsAboveMask`).
 */
export function endingsMask(endings: readonly number[]): number {
  let mask = 0;
  for (const ending of endings) {
    if (Number.isInteger(ending) && ending >= 1 && ending <= MASK_ENDINGS) {
      mask = (mask | (2 ** (ending - 1))) >>> 0;
    }
  }
  return mask | 0;
}

export function buildMasterBars(
  doc: MhdDocument,
  score: alphaTab.model.Score,
  context: RenderContext,
): void {
  const times = resolvedTimeSignatures(doc);
  let feel: NonNullable<MasterBar['tripletFeel']> = 'none';
  doc.masterBars.forEach((mhd, index) => {
    const masterBar = new alphaTab.model.MasterBar();
    const time = times[index] ?? { numerator: 4, denominator: 4 };
    masterBar.timeSignatureNumerator = time.numerator;
    masterBar.timeSignatureDenominator = time.denominator;
    if (mhd.isAnacrusis) masterBar.isAnacrusis = true;
    if (mhd.repeatStart) masterBar.isRepeatStart = true;
    if (mhd.repeatEnd) masterBar.repeatCount = mhd.repeatEnd.count;
    if (mhd.alternateEndings) {
      masterBar.alternateEndings = endingsMask(mhd.alternateEndings);
      reportEndings(mhd, index, context);
    }
    if (mhd.tripletFeel) feel = mhd.tripletFeel;
    masterBar.tripletFeel = (
      feel === 'none' ? TRIPLET_FEEL_NONE : lookup(TRIPLET_FEEL, feel)
    ) as alphaTab.model.TripletFeel;
    if (mhd.section) {
      const section = new alphaTab.model.Section();
      section.marker = mhd.section.letter ?? '';
      section.text = mhd.section.text;
      masterBar.section = section;
    }
    if (mhd.direction) {
      masterBar.addDirection(lookup(DIRECTION, mhd.direction) as alphaTab.model.Direction);
    }
    for (const tempo of mhd.tempoChanges ?? []) {
      // Reference 2 = quarter notes per minute, the MHD unit.
      const automation = alphaTab.model.Automation.buildTempoAutomation(
        false,
        tempo.position[0] / tempo.position[1],
        tempo.bpm,
        2,
      );
      if (tempo.label) automation.text = tempo.label;
      masterBar.tempoAutomations.push(automation);
    }
    score.addMasterBar(masterBar);
    context.map(masterBar, mhd.id);
  });
}

const endingsText = (endings: readonly number[]): string =>
  endings.length === 1 ? `Ending ${endings[0]} is` : `Endings ${endings.join(', ')} are`;

/** A27: endings 9–32 are kept but drawn without their number (endings above 32 never get here). */
function reportEndings(mhd: MasterBar, index: number, context: RenderContext): void {
  const unnumbered = (mhd.alternateEndings ?? []).filter(
    (n) => n > DRAWN_ENDINGS && n <= MASK_ENDINGS,
  );
  if (unnumbered.length > 0) {
    context.renderLimited({
      feature: 'masterBar.alternateEndings',
      mhdIds: [mhd.id],
      location: { bar: index },
      detail: `${endingsText(unnumbered)} kept in the Render Score, but alphaTab 1.9.0 draws ending numbers 1–${DRAWN_ENDINGS} only, so the number is not shown`,
    });
  }
}

/**
 * Endings above 32 (A27): alphaTab 1.9.0 has no lossless form for them. `MasterBar.alternateEndings`
 * is a number that every consumer reads with 32-bit bitwise operations: the MIDI repeat logic tests
 * `endings & (1 << pass)`, so pass 33 wraps onto ending 1, and any larger value is cut to 32 bits.
 * Leaving the ending out would drop it silently from a successful conversion. The conversion
 * therefore fails closed: one `unsupported`/error diagnostic per master bar, and no Score.
 */
export function endingsAboveMask(doc: MhdDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  doc.masterBars.forEach((mhd, index) => {
    const outside = (mhd.alternateEndings ?? []).filter((n) => n > MASK_ENDINGS);
    if (outside.length === 0) return;
    diagnostics.push({
      code: 'unsupported',
      severity: 'error',
      aspect: 'all',
      feature: 'masterBar.alternateEndings',
      mhdIds: [mhd.id],
      location: { bar: index },
      detail: `${endingsText(outside)} above ${MASK_ENDINGS}: alphaTab 1.9.0 holds endings 1–${MASK_ENDINGS} only (a 32-bit mask), so no Render Score is built rather than dropping or wrapping the ending`,
    });
  });
  return diagnostics;
}
