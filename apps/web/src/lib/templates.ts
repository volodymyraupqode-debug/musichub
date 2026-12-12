// "New composition" in `/studio/local` (MUSIC_ENGINE.md §3.4a; DESIGN_SYSTEM.md §6): what the
// template picker shows and the choices it offers. The catalog and the document come from
// `@musichub/music-model` (`COMPOSITION_TEMPLATES`, `createDocumentFromTemplate`); nothing here
// builds or checks a document. Plain English for now (no i18n framework yet, DESIGN_SYSTEM.md §8).
import {
  keySignatureName,
  type CompositionTemplate,
  type KeySignature,
  type TemplateTrack,
  type TimeSignature,
} from '@musichub/music-model';

const PITCH_CLASSES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** The open strings from the lowest to the highest, e.g. "E A D G B E". */
export function tuningNotes(tuning: readonly number[]): string {
  return [...tuning]
    .reverse()
    .map((pitch) => PITCH_CLASSES[pitch % 12] ?? '?')
    .join(' ');
}

/** One line per track, e.g. "Guitar: Distortion guitar, Drop D tuning (D A D G B E)". */
export function trackSummary(track: TemplateTrack): string {
  const stringed = track.staves.find((staff) => staff.stringed)?.stringed;
  const detail = stringed
    ? `, ${stringed.tuningName} tuning (${tuningNotes(stringed.tuning)})`
    : track.staves.length === 2
      ? ', grand staff'
      : '';
  return `${track.name}: ${track.instrumentName}${detail}`;
}

export const timeSignatureLabel = (t: TimeSignature) => `${t.numerator}/${t.denominator}`;

/** The template's document defaults, e.g. "120 bpm · 4/4 · C major · 8 bars". */
export function defaultsSummary(template: CompositionTemplate): string {
  return [
    `${template.tempo} bpm`,
    timeSignatureLabel(template.timeSignature),
    keySignatureName(template.keySignature),
    `${template.barCount} bars`,
  ].join(' · ');
}

/** The time signatures offered (any MHD time signature can be created through the API). */
export const TIME_SIGNATURE_CHOICES: readonly TimeSignature[] = [
  { numerator: 2, denominator: 4 },
  { numerator: 3, denominator: 4 },
  { numerator: 4, denominator: 4 },
  { numerator: 5, denominator: 4 },
  { numerator: 6, denominator: 8 },
  { numerator: 7, denominator: 8 },
  { numerator: 9, denominator: 8 },
  { numerator: 12, denominator: 8 },
  { numerator: 2, denominator: 2 },
];

/** Every key signature: major keys, then minor keys, from 7 flats to 7 sharps. */
export const KEY_SIGNATURE_CHOICES: readonly KeySignature[] = (['major', 'minor'] as const).flatMap(
  (mode) => Array.from({ length: 15 }, (_, index) => ({ fifths: index - 7, mode })),
);

/** A key signature as a form value, e.g. "2 major"; and back. */
export const keyValue = (key: KeySignature) => `${key.fifths} ${key.mode}`;
export function parseKey(value: string): KeySignature | undefined {
  const [fifths, mode] = value.split(' ');
  return KEY_SIGNATURE_CHOICES.find((key) => `${key.fifths}` === fifths && key.mode === mode);
}

export const timeValue = timeSignatureLabel;
export function parseTime(value: string): TimeSignature | undefined {
  return TIME_SIGNATURE_CHOICES.find((choice) => timeSignatureLabel(choice) === value);
}

/** A key signature's name with its accidentals, e.g. "D major (2 sharps)". */
export function keyLabel(key: KeySignature): string {
  const count = Math.abs(key.fifths);
  const accidentals =
    count === 0
      ? 'no sharps or flats'
      : `${count} ${key.fifths > 0 ? 'sharp' : 'flat'}${count === 1 ? '' : 's'}`;
  return `${keySignatureName(key)} (${accidentals})`;
}
