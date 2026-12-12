/**
 * The composition template catalog (MUSIC_ENGINE.md §3.4a): starting points for "New
 * composition". A template is configuration only — tracks, instruments, staves, tunings and the
 * document-level defaults — never notes or demo content. `createDocumentFromTemplate`
 * (`./create.ts`) turns one into a new, validated MHD document.
 *
 * Every entry is deeply frozen: a generated document never shares an object with the catalog, so
 * editing a document cannot change a template. Ids are stable and never reused; a change to what
 * a template generates increments its `version`.
 */
import type {
  Bar,
  InstrumentFamily,
  KeySignature,
  Staff,
  TimeSignature,
} from '../schema/document.js';

export type TemplateCategory = 'blank' | 'guitar' | 'bass-drums' | 'band' | 'keys-voices-strings';

/** Display order and names of the categories. */
export const TEMPLATE_CATEGORIES: readonly { id: TemplateCategory; name: string }[] = Object.freeze(
  [
    { id: 'blank', name: 'Blank' },
    { id: 'guitar', name: 'Guitar' },
    { id: 'bass-drums', name: 'Bass and drums' },
    { id: 'band', name: 'Band' },
    { id: 'keys-voices-strings', name: 'Piano, voice and strings' },
  ].map((category) => Object.freeze(category)),
) as readonly { id: TemplateCategory; name: string }[];

export type TemplateStaff = {
  readonly display: Readonly<Staff['display']>;
  /** The clef of bar 0 (later bars carry none). */
  readonly clef: NonNullable<Bar['clef']>;
  readonly stringed?: {
    readonly tuning: readonly number[];
    /** e.g. "Standard", "Drop D". */
    readonly tuningName: string;
    readonly capo: number;
    readonly fretCount: number;
  };
  readonly transpositionPitch?: number;
  readonly hand?: 'left' | 'right';
};

export type TemplateTrack = {
  readonly name: string;
  /** What the instrument is, for people (e.g. "Steel-string acoustic guitar"). */
  readonly instrumentName: string;
  readonly instrument: {
    readonly family: InstrumentFamily;
    readonly midiProgram: number;
    readonly percussion: boolean;
  };
  readonly volume: number;
  readonly pan: number;
  readonly staves: readonly TemplateStaff[];
};

export type CompositionTemplate = {
  /** Stable identity, kebab-case; never reused for another configuration. */
  readonly id: string;
  /** Incremented when what the template generates changes. */
  readonly version: number;
  readonly name: string;
  readonly description: string;
  readonly category: TemplateCategory;
  readonly tempo: number;
  readonly timeSignature: Readonly<TimeSignature>;
  readonly keySignature: Readonly<KeySignature>;
  readonly barCount: number;
  readonly tracks: readonly TemplateTrack[];
};

// ── Building blocks (frozen below with the catalog) ───────────────────────────────────────────

const STANDARD = [64, 59, 55, 50, 45, 40];
const DROP_D = [64, 59, 55, 50, 45, 38];
const SEVEN_STRING = [64, 59, 55, 50, 45, 40, 35];
const BASS_4 = [43, 38, 33, 28];
const BASS_5 = [43, 38, 33, 28, 23];

const NOTATION_AND_TAB = { standard: true, tab: true, slash: false, numbered: false };
const NOTATION_ONLY = { standard: true, tab: false, slash: false, numbered: false };

/** A guitar staff: written an octave above sounding pitch (the usual guitar convention). */
const guitarStaff = (
  tuning: number[],
  tuningName: string,
  display = NOTATION_AND_TAB,
): TemplateStaff => ({
  display,
  clef: 'G2',
  stringed: { tuning, tuningName, capo: 0, fretCount: 24 },
  transpositionPitch: -12,
});

const bassStaff = (tuning: number[], tuningName: string): TemplateStaff => ({
  display: NOTATION_AND_TAB,
  clef: 'F4',
  stringed: { tuning, tuningName, capo: 0, fretCount: 24 },
  transpositionPitch: -12,
});

const guitar = (
  name: string,
  instrumentName: string,
  midiProgram: number,
  staff: TemplateStaff,
  pan = 0,
): TemplateTrack => ({
  name,
  instrumentName,
  instrument: { family: 'guitar', midiProgram, percussion: false },
  volume: 0.8,
  pan,
  staves: [staff],
});

const electricGuitar = (name = 'Electric guitar', pan = 0) =>
  guitar(name, 'Clean electric guitar', 27, guitarStaff(STANDARD, 'Standard'), pan);
const distortionGuitar = (name: string, pan: number) =>
  guitar(name, 'Distortion guitar', 30, guitarStaff(STANDARD, 'Standard'), pan);
const overdriveGuitar = (name: string, pan: number) =>
  guitar(name, 'Overdriven guitar', 29, guitarStaff(STANDARD, 'Standard'), pan);
const acousticGuitar = (name = 'Acoustic guitar', pan = 0) =>
  guitar(name, 'Steel-string acoustic guitar', 25, guitarStaff(STANDARD, 'Standard'), pan);

const bass = (tuning = BASS_4, tuningName = 'Standard (4 strings)'): TemplateTrack => ({
  name: 'Bass',
  instrumentName: 'Electric bass (finger)',
  instrument: { family: 'bass', midiProgram: 33, percussion: false },
  volume: 0.8,
  pan: 0,
  staves: [bassStaff(tuning, tuningName)],
});

const drums = (): TemplateTrack => ({
  name: 'Drums',
  instrumentName: 'Drum kit (General MIDI)',
  instrument: { family: 'drums', midiProgram: 0, percussion: true },
  volume: 0.8,
  pan: 0,
  staves: [{ display: NOTATION_ONLY, clef: 'neutral' }],
});

const piano = (name = 'Piano', midiProgram = 0, instrumentName = 'Acoustic grand piano') => ({
  name,
  instrumentName,
  instrument: { family: 'piano' as const, midiProgram, percussion: false },
  volume: 0.8,
  pan: 0,
  staves: [
    { display: NOTATION_ONLY, clef: 'G2' as const, hand: 'right' as const },
    { display: NOTATION_ONLY, clef: 'F4' as const, hand: 'left' as const },
  ],
});

const strings = (
  name: string,
  instrumentName: string,
  midiProgram: number,
  clef: TemplateStaff['clef'],
  pan: number,
): TemplateTrack => ({
  name,
  instrumentName,
  instrument: { family: 'strings', midiProgram, percussion: false },
  volume: 0.8,
  pan,
  staves: [{ display: NOTATION_ONLY, clef }],
});

const FOUR_FOUR: TimeSignature = { numerator: 4, denominator: 4 };
const C_MAJOR = { fifths: 0, mode: 'major' as const };

type Draft = Omit<CompositionTemplate, 'version' | 'timeSignature' | 'keySignature' | 'barCount'> &
  Partial<Pick<CompositionTemplate, 'version' | 'timeSignature' | 'keySignature' | 'barCount'>>;

const template = (draft: Draft): CompositionTemplate => ({
  version: 1,
  timeSignature: FOUR_FOUR,
  keySignature: C_MAJOR,
  barCount: 8,
  ...draft,
});

const DRAFTS: CompositionTemplate[] = [
  template({
    id: 'blank',
    name: 'Blank composition',
    description: 'One treble-clef staff with no instrument character: the plainest place to start.',
    category: 'blank',
    tempo: 120,
    tracks: [
      {
        name: 'Track 1',
        instrumentName: 'Any instrument (sound: acoustic grand piano)',
        instrument: { family: 'other', midiProgram: 0, percussion: false },
        volume: 0.8,
        pan: 0,
        staves: [{ display: NOTATION_ONLY, clef: 'G2' }],
      },
    ],
  }),
  template({
    id: 'guitar-electric',
    name: 'Electric guitar',
    description: 'A clean electric guitar in standard tuning, notation and tablature.',
    category: 'guitar',
    tempo: 120,
    tracks: [electricGuitar()],
  }),
  template({
    id: 'guitar-acoustic',
    name: 'Acoustic guitar',
    description: 'A steel-string acoustic guitar in standard tuning, notation and tablature.',
    category: 'guitar',
    tempo: 100,
    tracks: [acousticGuitar()],
  }),
  template({
    id: 'guitar-drop-d',
    name: 'Drop-D guitar',
    description:
      'A distortion guitar with the low string tuned down to D (D A D G B E), notation and tablature.',
    category: 'guitar',
    tempo: 120,
    keySignature: { fifths: 2, mode: 'major' },
    tracks: [guitar('Guitar', 'Distortion guitar', 30, guitarStaff(DROP_D, 'Drop D'))],
  }),
  template({
    id: 'guitar-classical',
    name: 'Classical guitar',
    description: 'A nylon-string guitar in standard tuning, written in standard notation only.',
    category: 'guitar',
    tempo: 80,
    tracks: [
      guitar(
        'Classical guitar',
        'Nylon-string guitar',
        24,
        guitarStaff(STANDARD, 'Standard', NOTATION_ONLY),
      ),
    ],
  }),
  template({
    id: 'guitar-seven-string',
    name: 'Seven-string guitar',
    description: 'A distortion guitar with a low B string (B E A D G B E), notation and tablature.',
    category: 'guitar',
    tempo: 120,
    tracks: [
      guitar('Guitar', 'Distortion guitar', 30, guitarStaff(SEVEN_STRING, 'Standard (7 strings)')),
    ],
  }),
  template({
    id: 'bass-four-string',
    name: 'Bass guitar',
    description:
      'A four-string electric bass in standard tuning (E A D G), notation and tablature.',
    category: 'bass-drums',
    tempo: 120,
    tracks: [bass()],
  }),
  template({
    id: 'bass-five-string',
    name: 'Five-string bass',
    description: 'A five-string electric bass with a low B (B E A D G), notation and tablature.',
    category: 'bass-drums',
    tempo: 120,
    tracks: [bass(BASS_5, 'Standard (5 strings)')],
  }),
  template({
    id: 'drums',
    name: 'Drum kit',
    description: 'A General MIDI drum kit on a percussion staff.',
    category: 'bass-drums',
    tempo: 120,
    tracks: [drums()],
  }),
  template({
    id: 'band-guitar-bass',
    name: 'Guitar and bass',
    description: 'An electric guitar and a four-string bass, both in standard tuning.',
    category: 'band',
    tempo: 120,
    tracks: [electricGuitar('Guitar'), bass()],
  }),
  template({
    id: 'band-power-trio',
    name: 'Guitar, bass and drums',
    description: 'A power trio: overdriven guitar, four-string bass and a drum kit.',
    category: 'band',
    tempo: 120,
    tracks: [overdriveGuitar('Guitar', 0), bass(), drums()],
  }),
  template({
    id: 'band-two-guitars',
    name: 'Two guitars, bass and drums',
    description:
      'Rhythm guitar (left) and lead guitar (right), four-string bass and a drum kit: the classic rock line-up.',
    category: 'band',
    tempo: 120,
    tracks: [
      distortionGuitar('Rhythm guitar', -0.4),
      overdriveGuitar('Lead guitar', 0.4),
      bass(),
      drums(),
    ],
  }),
  template({
    id: 'band-rock-keys',
    name: 'Rock band with keys',
    description:
      'Two guitars, bass, drums and an electric piano on a grand staff: a full rock arrangement.',
    category: 'band',
    tempo: 120,
    tracks: [
      distortionGuitar('Rhythm guitar', -0.4),
      overdriveGuitar('Lead guitar', 0.4),
      bass(),
      drums(),
      piano('Keys', 4, 'Electric piano'),
    ],
  }),
  template({
    id: 'piano',
    name: 'Piano',
    description: 'A grand staff: right hand in treble clef, left hand in bass clef.',
    category: 'keys-voices-strings',
    tempo: 100,
    tracks: [piano()],
  }),
  template({
    id: 'voice-and-guitar',
    name: 'Voice and acoustic guitar',
    description: 'A vocal melody staff over a steel-string acoustic guitar, for songwriting.',
    category: 'keys-voices-strings',
    tempo: 90,
    tracks: [
      {
        name: 'Voice',
        instrumentName: 'Voice (sound: voice oohs)',
        instrument: { family: 'vocals', midiProgram: 53, percussion: false },
        volume: 0.8,
        pan: 0,
        staves: [{ display: NOTATION_ONLY, clef: 'G2' }],
      },
      acousticGuitar('Guitar'),
    ],
  }),
  template({
    id: 'string-quartet',
    name: 'String quartet',
    description: 'Two violins, viola (alto clef) and cello (bass clef).',
    category: 'keys-voices-strings',
    tempo: 100,
    tracks: [
      strings('Violin I', 'Violin', 40, 'G2', -0.3),
      strings('Violin II', 'Violin', 40, 'G2', -0.1),
      strings('Viola', 'Viola', 41, 'C3', 0.1),
      strings('Cello', 'Cello', 42, 'F4', 0.3),
    ],
  }),
];

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Every template, in display order. Deeply frozen. */
export const COMPOSITION_TEMPLATES: readonly CompositionTemplate[] = deepFreeze(DRAFTS);

/** The template with this id, or undefined. */
export function getTemplate(id: string): CompositionTemplate | undefined {
  return COMPOSITION_TEMPLATES.find((candidate) => candidate.id === id);
}
