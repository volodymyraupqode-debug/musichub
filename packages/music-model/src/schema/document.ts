/**
 * Zod schemas of the MusicHub Document (MHD) v1 (MUSIC_ENGINE.md §3.2).
 *
 * Every object is strict: an unknown key is an error. Extension data lives only in
 * `MhdDocument.extensions`. Rules that need more than one field (bar counts, ties, repeats,
 * instrument limits, …) are checked by `validateDocument`, not here.
 */
import { z } from 'zod';
import { MHD_FORMAT, MHD_SCHEMA_VERSION } from '../constants.js';
import { MHD_ID_PATTERN } from '../ids/id.js';

// ── Primitives ───────────────────────────────────────────────────────────────

export const MhdIdSchema = z
  .string()
  .regex(MHD_ID_PATTERN, 'Expected a 12-character base62 MHD id')
  .meta({ id: 'MhdId' });

/** Lowercase RFC 9562 UUID version 7, the form PostgreSQL and Laravel `Str::uuid7()` produce. */
export const DOCUMENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Id of the whole document: the composition id (UUIDv7, DATABASE.md §1) once synced, a
 * client-generated UUIDv7 before. Element ids inside the document use `MhdIdSchema`.
 */
export const DocumentIdSchema = z
  .string()
  .regex(DOCUMENT_ID_PATTERN, 'Expected a lowercase UUIDv7 document id')
  .meta({ id: 'DocumentId' });

/**
 * Optional flag. Only `true` or an absent key: `false` would be a second spelling of the
 * same state, so it is rejected. Required booleans (`rest`, `mute`, …) keep `true`/`false`.
 */
const flag = z.literal(true).optional();

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

/**
 * Position inside a bar as a reduced fraction `[numerator, denominator]` of the bar length,
 * in `[0, 1)`. Zero is `[0, 1]`. Other spellings of the same value (e.g. `[2, 4]`) are rejected.
 */
export const PositionSchema = z
  .tuple([z.int().min(0), z.int().min(1)])
  .refine(([numerator, denominator]) => numerator < denominator, {
    message: 'Position must be in [0, 1)',
  })
  .refine(([numerator, denominator]) => greatestCommonDivisor(numerator, denominator) === 1, {
    message: 'Position must be a reduced fraction (zero is [0, 1])',
  })
  .meta({ id: 'Position' });

const shortText = z.string().min(1).max(200);
const label = z.string().min(1).max(100);

// ── Document metadata ────────────────────────────────────────────────────────

export const MetaSchema = z
  .strictObject({
    title: shortText,
    subtitle: shortText.optional(),
    artist: shortText.optional(),
    album: shortText.optional(),
    composer: shortText.optional(),
    lyricist: shortText.optional(),
    transcriber: shortText.optional(),
    copyright: shortText.optional(),
    notes: z.string().min(1).max(10_000).optional(),
  })
  .meta({ id: 'Meta' });

// ── Master bars (bar data shared by all tracks) ─────────────────────────────

export const TimeSignatureSchema = z
  .strictObject({
    numerator: z.int().min(1).max(32),
    denominator: z.literal([1, 2, 4, 8, 16, 32]),
  })
  .meta({ id: 'TimeSignature' });

/** A key signature. On `MasterBar` it is always the concert (sounding) key (ADR-0002 A22). */
export const KeySignatureSchema = z
  .strictObject({
    fifths: z.int().min(-7).max(7),
    mode: z.enum(['major', 'minor']),
  })
  .meta({ id: 'KeySignature' });

/** Tempo in quarter notes per minute. Playback speed is a session setting and never stored. */
export const TempoChangeSchema = z
  .strictObject({
    position: PositionSchema,
    bpm: z.number().min(20).max(400),
    label: label.optional(),
  })
  .meta({ id: 'TempoChange' });

export const DIRECTIONS = [
  'segno',
  'segnoSegno',
  'coda',
  'doubleCoda',
  'fine',
  'daCapo',
  'daCapoAlFine',
  'daCapoAlCoda',
  'dalSegno',
  'dalSegnoAlFine',
  'dalSegnoAlCoda',
  'toCoda',
] as const;

/**
 * Highest repeat count and alternate ending number. An MHD sanity limit, not an engine limit;
 * engine-specific limits are handled by the adapter in music-engine.
 */
export const MAX_REPEAT_COUNT = 99;

/**
 * Fermata at a position of the master bar; it applies to every track and staff at that position.
 * `position` uses the same coordinate system as tempo changes and pedal positions (fraction of the
 * nominal bar length of the time signature, also in a pickup bar). A missing `type` is a standard
 * fermata. Notation only: the playback length is decided by the timeline, never stored in MHD.
 */
export const FermataSchema = z
  .strictObject({
    position: PositionSchema,
    type: z.enum(['short', 'long']).optional(),
  })
  .meta({ id: 'Fermata' });

export const MasterBarSchema = z
  .strictObject({
    id: MhdIdSchema,
    timeSignature: TimeSignatureSchema.optional(),
    keySignature: KeySignatureSchema.optional(),
    tempoChanges: z.array(TempoChangeSchema).min(1).optional(),
    tripletFeel: z
      .enum(['none', '8th', '16th', 'dotted8th', 'dotted16th', 'scottish8th', 'scottish16th'])
      .optional(),
    repeatStart: flag,
    /** `count` is the total number of plays of the repeated section (≥ 2). */
    repeatEnd: z.strictObject({ count: z.int().min(2).max(MAX_REPEAT_COUNT) }).optional(),
    /** Passes (1-based) in which this bar is played, e.g. `[1]` or `[2, 3]`. */
    alternateEndings: z.array(z.int().min(1).max(MAX_REPEAT_COUNT)).min(1).optional(),
    section: z
      .strictObject({ letter: z.string().min(1).max(3).optional(), text: label })
      .optional(),
    direction: z.enum(DIRECTIONS).optional(),
    /** Fermatas of this bar, positions strictly increasing (invariant 11). */
    fermatas: z.array(FermataSchema).min(1).optional(),
    /** Pickup bar; only allowed on bar 0. */
    isAnacrusis: flag,
  })
  .meta({ id: 'MasterBar' });

// ── Notes and beats ──────────────────────────────────────────────────────────

const fret = z.int().min(0).max(36);

export const BendPointSchema = z
  .strictObject({
    offset: z.int().min(0).max(60),
    /** Quarter tones. */
    value: z.int().min(-24).max(24),
  })
  .meta({ id: 'BendPoint' });

export const NoteEffectsSchema = z
  .strictObject({
    bend: z.array(BendPointSchema).min(1).optional(),
    slideOut: z.enum(['shift', 'legato', 'outUp', 'outDown']).optional(),
    slideIn: z.enum(['intoFromBelow', 'intoFromAbove']).optional(),
    hammerPullOrigin: flag,
    palmMute: flag,
    letRing: flag,
    deadNote: flag,
    ghost: flag,
    staccato: flag,
    accent: z.enum(['normal', 'heavy']).optional(),
    /** Tenuto, independent of `accent` and `staccato` (ADR-0002 A20). */
    tenuto: flag,
    harmonic: z
      .strictObject({
        type: z.enum(['natural', 'artificial', 'pinch', 'tap', 'semi', 'feedback']),
        fret: z.number().min(0).max(36).optional(),
      })
      .optional(),
    vibrato: z.enum(['slight', 'wide']).optional(),
    trill: z.strictObject({ fret, speed: z.literal([16, 32, 64]) }).optional(),
    fingering: z
      .strictObject({
        // Left (fretting) hand, ADR-0002 A49: 0 open string / no left-hand finger, 1 index,
        // 2 middle, 3 ring, 4 little, 5 thumb. MusicHub's own numbering, not an engine's (alphaTab
        // counts from the thumb; the mapping lives in music-engine). Absent: no fingering, not 0.
        left: z.int().min(0).max(5).optional(),
        right: z.enum(['p', 'i', 'm', 'a', 'c']).optional(),
      })
      .optional(),
  })
  .meta({ id: 'NoteEffects' });

/**
 * Playing techniques of a percussion note and the General MIDI percussion keys each one
 * applies to. The note's `pitch` (GM key) always selects the instrument and sound; a technique
 * only adds what GM has no key for (closed hi-hat is 42, open 46, ride bell 53, …: no technique
 * needed). One technique works for every listed instrument, e.g. `choke` on crash 1/2, china
 * and splash. The vocabulary is MusicHub's own; mapping to engines lives in music-engine.
 */
export const DRUM_TECHNIQUES = {
  halfOpen: [42, 46],
  rimshot: [38, 40],
  edge: [51, 59],
  choke: [49, 52, 55, 57],
} as const satisfies Record<string, readonly number[]>;

export type DrumTechnique = keyof typeof DRUM_TECHNIQUES;

const drumTechniqueIds = Object.keys(DRUM_TECHNIQUES) as [DrumTechnique, ...DrumTechnique[]];

/**
 * One pitch. Exactly one pitch authority (checked by `validateDocument`):
 * `string` + `fret` on stringed staves (pitch is derived from tuning and capo), otherwise
 * `pitch`. On percussion tracks `pitch` is the General MIDI percussion key.
 */
export const NoteSchema = z
  .strictObject({
    id: MhdIdSchema,
    /** 1 = highest string. */
    string: z.int().min(1).max(10).optional(),
    fret: fret.optional(),
    /** MIDI pitch 0–127, always the sounding pitch (also on transposing staves). */
    pitch: z.int().min(0).max(127).optional(),
    /** Spelling of the sounding pitch; the written spelling is derived (ADR-0002 A22). */
    spelling: z
      .strictObject({
        step: z.enum(['C', 'D', 'E', 'F', 'G', 'A', 'B']),
        alter: z.int().min(-2).max(2),
      })
      .optional(),
    velocity: z.int().min(1).max(127).optional(),
    hand: z.enum(['left', 'right']).optional(),
    /** Tie destination: continues a note of the previous beat in the same voice. */
    tiedFromPrevious: flag,
    /** Percussion tracks only; must be allowed for `pitch` (`DRUM_TECHNIQUES`). */
    drumTechnique: z.enum(drumTechniqueIds).optional(),
    effects: NoteEffectsSchema.optional(),
  })
  .meta({ id: 'Note' });

export const DURATION_VALUES = [1, 2, 4, 8, 16, 32, 64, 128] as const;

export const DurationSchema = z
  .strictObject({
    value: z.literal(DURATION_VALUES),
    dots: z.literal([0, 1, 2]),
    tuplet: z
      .strictObject({ actual: z.int().min(2).max(15), normal: z.int().min(1).max(15) })
      .optional(),
  })
  .meta({ id: 'Duration' });

export const BeatEffectsSchema = z
  .strictObject({
    vibrato: z.enum(['slight', 'wide']).optional(),
    tremoloPicking: z.literal([8, 16, 32]).optional(),
    pickStroke: z.enum(['up', 'down']).optional(),
    /** Strum; `duration` is the rhythmic span of the strum, absent = engine default. */
    brush: z
      .strictObject({ direction: z.enum(['up', 'down']), duration: DurationSchema.optional() })
      .optional(),
    tap: flag,
    slap: flag,
    pop: flag,
    fadeIn: flag,
    whammy: z.array(BendPointSchema).min(1).optional(),
    crescendo: z.enum(['crescendo', 'decrescendo']).optional(),
  })
  .meta({ id: 'BeatEffects' });

/** A group of simultaneous notes with one rhythmic value. A chord is several notes in one beat. */
export const BeatSchema = z
  .strictObject({
    id: MhdIdSchema,
    duration: DurationSchema,
    rest: z.boolean(),
    notes: z.array(NoteSchema),
    grace: z.enum(['beforeBeat', 'onBeat']).optional(),
    dynamic: z.enum(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff']).optional(),
    text: shortText.optional(),
    lyrics: z.array(z.string().max(200)).min(1).optional(),
    effects: BeatEffectsSchema.optional(),
  })
  .meta({ id: 'Beat' });

export const VoiceSchema = z
  .strictObject({ id: MhdIdSchema, beats: z.array(BeatSchema) })
  .meta({ id: 'Voice' });

export const SustainPedalSchema = z
  .strictObject({ position: PositionSchema, type: z.enum(['down', 'up']) })
  .meta({ id: 'SustainPedal' });

export const BarSchema = z
  .strictObject({
    id: MhdIdSchema,
    clef: z.enum(['G2', 'F4', 'C3', 'C4', 'neutral']).optional(),
    /**
     * Octave line over every beat of every voice of this bar on this staff; this bar only, never
     * carried into the next bar. Display only: `Note.pitch` (and the pitch derived from string and
     * fret) stays the sounding pitch. Not a clef ottava.
     */
    ottava: z.enum(['15ma', '8va', '8vb', '15mb']).optional(),
    /** Keyboard staves only. */
    sustainPedal: z.array(SustainPedalSchema).min(1).optional(),
    /** 1–4 voices; voice 0 is the primary voice. */
    voices: z.array(VoiceSchema).min(1).max(4),
  })
  .meta({ id: 'Bar' });

// ── Tracks and staves ────────────────────────────────────────────────────────

export const StaffSchema = z
  .strictObject({
    id: MhdIdSchema,
    display: z.strictObject({
      standard: z.boolean(),
      tab: z.boolean(),
      slash: z.boolean(),
      numbered: z.boolean(),
    }),
    stringed: z
      .strictObject({
        /** MIDI pitches, highest string first. */
        tuning: z.array(z.int().min(0).max(127)).min(4).max(10),
        capo: fret,
        fretCount: z.int().min(1).max(36),
      })
      .optional(),
    /**
     * Written-to-sounding transposition in semitones: sounding = written + transpositionPitch,
     * e.g. -12 for guitar, -2 for a B♭ clarinet. Written keys and spellings are derived from it
     * (ADR-0002 A22).
     */
    transpositionPitch: z.int().min(-48).max(48).optional(),
    /** Keyboard staves only. Default for a 2-staff keyboard track: upper = right, lower = left. */
    hand: z.enum(['left', 'right']).optional(),
    /** One bar per master bar. */
    bars: z.array(BarSchema),
  })
  .meta({ id: 'Staff' });

export const INSTRUMENT_FAMILIES = [
  'guitar',
  'bass',
  'piano',
  'drums',
  'vocals',
  'strings',
  'brass',
  'woodwinds',
  'synth',
  'other',
] as const;

/** Families whose tracks may use hands and the sustain pedal (keyboard tracks). */
export const KEYBOARD_FAMILIES: readonly (typeof INSTRUMENT_FAMILIES)[number][] = [
  'piano',
  'synth',
];

export const TRACK_COLORS = [
  'track.1',
  'track.2',
  'track.3',
  'track.4',
  'track.5',
  'track.6',
  'track.7',
  'track.8',
  'track.9',
  'track.10',
  'track.11',
  'track.12',
] as const;

/**
 * A slur from one note to a later note of the same track (any staff, voice or bar). Overlapping,
 * nested and chained slurs are valid; slurs have no playback meaning (invariant 16, ADR-0002 A21).
 */
export const SlurSchema = z
  .strictObject({
    id: MhdIdSchema,
    /** Id of the first note. */
    from: MhdIdSchema,
    /** Id of the last note. */
    to: MhdIdSchema,
  })
  .meta({ id: 'Slur' });

export const TrackSchema = z
  .strictObject({
    id: MhdIdSchema,
    name: label,
    shortName: z.string().min(1).max(20).optional(),
    /** Design-token palette id `track.1` … `track.12` (DESIGN_SYSTEM.md), never a hex colour. */
    color: z.enum(TRACK_COLORS),
    instrument: z.strictObject({
      family: z.enum(INSTRUMENT_FAMILIES),
      midiProgram: z.int().min(0).max(127),
      bank: z.int().min(0).max(16_383).optional(),
      percussion: z.boolean(),
    }),
    mixer: z.strictObject({
      volume: z.number().min(0).max(1),
      pan: z.number().min(-1).max(1),
      mute: z.boolean(),
      solo: z.boolean(),
    }),
    staves: z.array(StaffSchema).min(1),
    slurs: z.array(SlurSchema).min(1).optional(),
  })
  .meta({ id: 'Track' });

// ── Document ─────────────────────────────────────────────────────────────────

/** `vendor.name`, e.g. `alphatab.unmapped`. */
export const EXTENSION_KEY_PATTERN = /^[a-z][a-z0-9-]*\.[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** A JSON value (finite numbers, plain objects and arrays). */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/**
 * Structure-only description of `extensions` for the JSON Schema (`createMhdJsonSchema`).
 * `z.record` and `z.json` drop an own `"__proto__"` key when parsing, so documents are parsed
 * with `ExtensionsSchema` below; this schema is never used to parse.
 */
export const ExtensionsJsonSchemaShape = z
  .record(
    z.string().regex(EXTENSION_KEY_PATTERN, 'Extension keys use the form vendor.name'),
    z.json().meta({ id: 'JsonValue' }),
  )
  .meta({ id: 'Extensions' });

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isJsonValue(value: unknown, ancestors: Set<object> = new Set()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  const isArray = Array.isArray(value);
  if (!isArray && !isPlainObject(value)) return false;
  const container = value as object;
  if (ancestors.has(container)) return false; // cycles are not JSON
  ancestors.add(container);
  const items = isArray ? (value as unknown[]) : Object.values(value as Record<string, unknown>);
  // Array holes are not JSON values.
  const valid =
    (!isArray || (value as unknown[]).length === Object.keys(container).length) &&
    items.every((item) => isJsonValue(item, ancestors));
  ancestors.delete(container);
  return valid;
}

/**
 * Deep copy of a validated JSON value. `Object.fromEntries` defines own data properties, so a key
 * such as `"__proto__"` stays an ordinary key and no prototype changes.
 */
function copyJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(copyJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyJson(item)]));
  }
  return value;
}

/**
 * JSON-compatible extension data, preserved verbatim by every client (MUSIC_ENGINE.md §3.4),
 * including own `"__proto__"` keys at any depth. Keys use the form `vendor.name`. Issues match the
 * record schema: `invalid_type` for a non-object, `invalid_key` for a key, `invalid_union` for a
 * value that is not JSON.
 */
export const ExtensionsSchema = z
  .custom<Record<string, JsonValue>>(() => true)
  .superRefine((value, ctx) => {
    if (!isPlainObject(value)) {
      const received = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
      ctx.addIssue({
        code: 'invalid_type',
        expected: 'record',
        input: value,
        message: `Invalid input: expected record, received ${received}`,
      });
      return;
    }
    for (const [key, item] of Object.entries(value)) {
      if (!EXTENSION_KEY_PATTERN.test(key)) {
        ctx.addIssue({
          code: 'invalid_key',
          origin: 'record',
          issues: [],
          input: key,
          path: [key],
          message: 'Invalid key in record',
        });
      } else if (!isJsonValue(item)) {
        ctx.addIssue({
          code: 'invalid_union',
          errors: [],
          input: item,
          path: [key],
          message: 'Invalid input',
        });
      }
    }
  })
  .transform((value) => copyJson(value) as Record<string, JsonValue>)
  .meta({ id: 'Extensions' });

/** Limits shared with the API (API.md §5). */
export const MAX_TRACKS = 64;
export const MAX_MASTER_BARS = 5000;

export const MhdDocumentSchema = z
  .strictObject({
    format: z.literal(MHD_FORMAT),
    schemaVersion: z.literal(MHD_SCHEMA_VERSION),
    id: DocumentIdSchema,
    meta: MetaSchema,
    masterBars: z.array(MasterBarSchema).min(1).max(MAX_MASTER_BARS),
    tracks: z.array(TrackSchema).min(1).max(MAX_TRACKS),
    extensions: ExtensionsSchema.optional(),
  })
  .meta({ id: 'MhdDocument', title: 'MusicHub Document (MHD) v1' });

export type MhdDocument = z.infer<typeof MhdDocumentSchema>;
export type Meta = z.infer<typeof MetaSchema>;
export type MasterBar = z.infer<typeof MasterBarSchema>;
export type Fermata = z.infer<typeof FermataSchema>;
export type TimeSignature = z.infer<typeof TimeSignatureSchema>;
export type KeySignature = z.infer<typeof KeySignatureSchema>;
export type TempoChange = z.infer<typeof TempoChangeSchema>;
export type Position = z.infer<typeof PositionSchema>;
export type Track = z.infer<typeof TrackSchema>;
export type Slur = z.infer<typeof SlurSchema>;
export type InstrumentFamily = (typeof INSTRUMENT_FAMILIES)[number];
export type Staff = z.infer<typeof StaffSchema>;
export type Bar = z.infer<typeof BarSchema>;
export type SustainPedal = z.infer<typeof SustainPedalSchema>;
export type Voice = z.infer<typeof VoiceSchema>;
export type Beat = z.infer<typeof BeatSchema>;
export type Duration = z.infer<typeof DurationSchema>;
export type Note = z.infer<typeof NoteSchema>;
export type BendPoint = z.infer<typeof BendPointSchema>;
export type Extensions = z.output<typeof ExtensionsSchema>;
