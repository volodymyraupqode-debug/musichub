/** Stable issue codes of `validateDocument`. Schema issues use `schema.<zod issue code>`. */
export const ISSUE_CODES = {
  unsupportedSchemaVersion: 'unsupported-schema-version',
  // Invariant 1
  duplicateId: 'duplicate-id',
  // Invariant 2
  barCountMismatch: 'bar-count-mismatch',
  // Invariant 3
  voiceOverfull: 'voice-overfull',
  voiceIncomplete: 'voice-incomplete',
  // Invariant 4 and the single pitch authority of a note
  stringOutOfRange: 'string-out-of-range',
  /** A fretted (or trill) pitch outside MIDI 0–127 (invariant 17). */
  soundingPitchOutOfRange: 'sounding-pitch-out-of-range',
  /** A spelling whose pitch class differs from the note's pitch (invariant 18). */
  spellingPitchMismatch: 'spelling-pitch-mismatch',
  fretOutOfRange: 'fret-out-of-range',
  duplicateStringInBeat: 'duplicate-string-in-beat',
  capoOutOfRange: 'capo-out-of-range',
  notePitchMissing: 'note-pitch-missing',
  notePitchConflict: 'note-pitch-conflict',
  // Invariant 5
  restWithNotes: 'rest-with-notes',
  beatWithoutNotes: 'beat-without-notes',
  // Invariants 6 and 12
  tieWithoutOrigin: 'tie-without-origin',
  tieStringFretMismatch: 'tie-string-fret-mismatch',
  // Invariant 7
  repeatStartNested: 'repeat-start-nested',
  directionTargetMissing: 'direction-target-missing',
  // Invariant 8
  firstBarTimeSignatureMissing: 'first-bar-time-signature-missing',
  firstBarKeySignatureMissing: 'first-bar-key-signature-missing',
  firstBarTempoMissing: 'first-bar-tempo-missing',
  redundantTimeSignature: 'redundant-time-signature',
  redundantKeySignature: 'redundant-key-signature',
  anacrusisNotFirstBar: 'anacrusis-not-first-bar',
  // Invariant 9
  alternateEndingWithoutRepeat: 'alternate-ending-without-repeat',
  alternateEndingExceedsCount: 'alternate-ending-exceeds-count',
  alternateEndingDuplicate: 'alternate-ending-duplicate',
  alternateEndingCountMismatch: 'alternate-ending-count-mismatch',
  /** An ending bar that also opens the next repeat: no defined playback order (invariant 9). */
  alternateEndingOpensRepeat: 'alternate-ending-opens-repeat',
  // Invariant 14
  repeatPassWithoutRepeatEnd: 'repeat-pass-without-repeat-end',
  /**
   * Not a validation rule: the timeline cannot order the structure. Since owner decision M8 the
   * only such structure is invalid (`alternate-ending-opens-repeat`), so a valid document never
   * gets it; the timeline keeps the check as a guard (ADR-0002 A37).
   */
  timelineUnsupported: 'timeline-unsupported',
  // Invariant 10
  keyboardOnlyHand: 'keyboard-only-hand',
  keyboardOnlyPedal: 'keyboard-only-pedal',
  keyboardStaffCount: 'keyboard-staff-count',
  // Invariant 11
  positionsNotIncreasing: 'positions-not-increasing',
  pedalSequenceInvalid: 'pedal-sequence-invalid',
  /** Warning: no non-grace beat of any voice of any staff starts at the fermata position. */
  fermataNotOnBeat: 'fermata-not-on-beat',
  // Invariant 13
  percussionNoteWithString: 'percussion-note-with-string',
  // Invariant 15
  navigationMarkerDuplicate: 'navigation-marker-duplicate',
  // Invariant 16
  slurEndpointMissing: 'slur-endpoint-missing',
  slurEndpointOtherTrack: 'slur-endpoint-other-track',
  slurOrderInvalid: 'slur-order-invalid',
  slurDuplicate: 'slur-duplicate',
  // Instrument and effect rules
  drumsNotPercussion: 'drums-not-percussion',
  /** A percussion staff has `stringed` (invariant 13). */
  percussionStaffStringed: 'percussion-staff-stringed',
  /** A percussion staff has `transpositionPitch` (invariant 13). */
  percussionStaffTransposed: 'percussion-staff-transposed',
  /** `display.tab` on a staff that is neither stringed nor percussion (invariant 13). */
  tabWithoutStrings: 'tab-without-strings',
  /** A tuplet whose `actual` equals `normal` (no tuplet; invariant 19). */
  tupletDegenerate: 'tuplet-degenerate',
  // Text and extensions (invariant 20)
  /** A string with a lone UTF-16 surrogate (not well-formed Unicode). */
  textNotWellFormed: 'text-not-well-formed',
  /** `meta.title` or a track name without a non-whitespace character. */
  textBlank: 'text-blank',
  /** An extension key in the reserved `musichub.` namespace (owner decision M12). */
  extensionNamespaceReserved: 'extension-namespace-reserved',
  /**
   * An extension number that is an integer outside ±(2^53 − 1): JSON readers that use IEEE-754
   * doubles cannot keep it exactly (owner decision S-5, ADR-0002 A57).
   */
  extensionNumberUnsafe: 'extension-number-unsafe',
  /** The document nests deeper than `MHD_MAX_NESTING_DEPTH` (512; owner decision S-6, A57). */
  nestingTooDeep: 'nesting-too-deep',
  drumTechniquePitchMismatch: 'drum-technique-pitch-mismatch',
  drumTechniqueNotPercussion: 'drum-technique-not-percussion',
  brushLongerThanBeat: 'brush-longer-than-beat',
  /** Warning: an ottava on a percussion staff or a staff without standard notation is not shown. */
  ottavaNotDisplayed: 'ottava-not-displayed',
} as const;

export type IssueCode = (typeof ISSUE_CODES)[keyof typeof ISSUE_CODES] | `schema.${string}`;

export type IssueSeverity = 'error' | 'warning';

export type IssuePath = readonly (string | number)[];

export type ValidationIssue = {
  code: IssueCode;
  /** Location in the document, e.g. `['tracks', 0, 'staves', 0, 'bars', 2]`. */
  path: IssuePath;
  message: string;
  severity: IssueSeverity;
};
