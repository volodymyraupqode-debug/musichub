/**
 * `createDocumentFromTemplate` (MUSIC_ENGINE.md §3.4a): a new MHD document from a catalog
 * template and explicit options. Pure TypeScript: no DOM, engine or I/O.
 *
 * The document has the template's tracks and staves, `barCount` master bars, bar 0 with the time
 * signature, key signature and tempo, each staff's bar 0 with its clef, and every bar's first voice
 * filled with rests (the largest rest values first). It holds no notes. It is checked with
 * `validateDocument` before it is returned; an error there is a defect and fails the call (never a
 * document that does not validate). Every object is new: nothing is shared with the catalog or with
 * another generated document.
 *
 * Determinism: ids come from `generateId` and `documentId` (defaults: the platform generators);
 * the same template, options and ids give an equal document.
 */
import { generateId as platformId } from '../ids/id.js';
import { generateDocumentId } from '../ids/document-id.js';
import {
  DocumentIdSchema,
  KeySignatureSchema,
  MhdIdSchema,
  TimeSignatureSchema,
  type Bar,
  type Beat,
  type Duration,
  type KeySignature,
  type MasterBar,
  type MhdDocument,
  type Staff,
  type TimeSignature,
  type Track,
} from '../schema/document.js';
import type { ValidationIssue } from '../validate/issues.js';
import { validateDocument } from '../validate/validate-document.js';
import { MHD_FORMAT, MHD_SCHEMA_VERSION } from '../constants.js';
import { TRACK_COLORS } from '../schema/document.js';
import { getTemplate, type CompositionTemplate } from './catalog.js';

/** Bar counts a template document may start with. */
export const TEMPLATE_MIN_BARS = 1;
export const TEMPLATE_MAX_BARS = 256;
/** Tempo range of MHD (quarter notes per minute). */
export const TEMPLATE_MIN_TEMPO = 20;
export const TEMPLATE_MAX_TEMPO = 400;
export const DEFAULT_COMPOSITION_TITLE = 'Untitled composition';

/** What the person creating the document may change; absent fields keep the template's. */
export type TemplateOptions = {
  /** 1–200 characters after trimming; default "Untitled composition". */
  title?: string;
  /** 20–400, whole or fractional bpm. */
  tempo?: number;
  timeSignature?: TimeSignature;
  keySignature?: KeySignature;
  /** 1–256 whole numbers. */
  barCount?: number;
  /** The new document's id (lowercase UUIDv7); default `generateDocumentId()`. */
  documentId?: string;
  /** Element ids (12 characters base62, unique); default `generateId()`. */
  generateId?: () => string;
};

export type TemplateErrorCode = 'unknown-template' | 'invalid-option' | 'invalid-document';

export type TemplateError = {
  code: TemplateErrorCode;
  /** A user-safe sentence. */
  message: string;
  /** The option at fault, for `invalid-option`. */
  option?: keyof TemplateOptions;
  /** The validator's issues, for `invalid-document`. */
  issues?: ValidationIssue[];
};

export type TemplateResult =
  | {
      ok: true;
      document: MhdDocument;
      /** The template it was made from (id and version), for provenance. */
      template: { id: string; version: number };
      /** `validateDocument` warnings (there are none for the catalog's templates). */
      issues: ValidationIssue[];
    }
  | { ok: false; error: TemplateError };

const invalid = (option: keyof TemplateOptions, message: string): TemplateResult => ({
  ok: false,
  error: { code: 'invalid-option', option, message },
});

/** Creates a new document from the template with `templateId`. Never throws for bad input. */
export function createDocumentFromTemplate(
  templateId: string,
  options: TemplateOptions = {},
): TemplateResult {
  const template = getTemplate(templateId);
  if (!template) {
    return {
      ok: false,
      error: { code: 'unknown-template', message: `There is no template "${templateId}".` },
    };
  }

  const title = (options.title ?? DEFAULT_COMPOSITION_TITLE).trim();
  if (title.length === 0 || title.length > 200) {
    return invalid('title', 'The title must have 1 to 200 characters.');
  }
  const tempo = options.tempo ?? template.tempo;
  if (!Number.isFinite(tempo) || tempo < TEMPLATE_MIN_TEMPO || tempo > TEMPLATE_MAX_TEMPO) {
    return invalid(
      'tempo',
      `The tempo must be between ${TEMPLATE_MIN_TEMPO} and ${TEMPLATE_MAX_TEMPO} bpm.`,
    );
  }
  const timeSignature = TimeSignatureSchema.safeParse(
    options.timeSignature ?? template.timeSignature,
  );
  if (!timeSignature.success) {
    return invalid(
      'timeSignature',
      'The time signature needs 1 to 32 beats and a beat value of 1, 2, 4, 8, 16 or 32.',
    );
  }
  const keySignature = KeySignatureSchema.safeParse(options.keySignature ?? template.keySignature);
  if (!keySignature.success) {
    return invalid('keySignature', 'The key signature needs 7 flats to 7 sharps, major or minor.');
  }
  const barCount = options.barCount ?? template.barCount;
  if (!Number.isInteger(barCount) || barCount < TEMPLATE_MIN_BARS || barCount > TEMPLATE_MAX_BARS) {
    return invalid(
      'barCount',
      `The number of bars must be a whole number from ${TEMPLATE_MIN_BARS} to ${TEMPLATE_MAX_BARS}.`,
    );
  }
  let documentId: string;
  if (options.documentId === undefined) {
    documentId = generateDocumentId();
  } else if (DocumentIdSchema.safeParse(options.documentId).success) {
    documentId = options.documentId;
  } else {
    return invalid('documentId', 'The document id must be a lowercase UUIDv7.');
  }

  const nextId = options.generateId ?? platformId;
  const seen = new Set<string>();
  const id = (): string => {
    const value = nextId();
    if (!MhdIdSchema.safeParse(value).success || seen.has(value)) {
      throw new IdError();
    }
    seen.add(value);
    return value;
  };

  let document: MhdDocument;
  try {
    document = build(template, {
      title,
      tempo,
      timeSignature: timeSignature.data,
      keySignature: keySignature.data,
      barCount,
      documentId,
      id,
    });
  } catch (error) {
    if (error instanceof IdError) {
      return invalid('generateId', 'The id generator must give unique 12-character base62 ids.');
    }
    throw error;
  }

  const validation = validateDocument(document);
  if (!validation.valid) {
    return {
      ok: false,
      error: {
        code: 'invalid-document',
        message: 'The template did not produce a valid MusicHub document.',
        issues: validation.issues,
      },
    };
  }
  return {
    ok: true,
    document,
    template: { id: template.id, version: template.version },
    issues: validation.issues,
  };
}

class IdError extends Error {}

type Resolved = {
  title: string;
  tempo: number;
  timeSignature: TimeSignature;
  keySignature: KeySignature;
  barCount: number;
  documentId: string;
  id: () => string;
};

function build(template: CompositionTemplate, o: Resolved): MhdDocument {
  const masterBars: MasterBar[] = [];
  for (let index = 0; index < o.barCount; index++) {
    masterBars.push(
      index === 0
        ? {
            id: o.id(),
            timeSignature: { ...o.timeSignature },
            keySignature: { ...o.keySignature },
            tempoChanges: [{ position: [0, 1], bpm: o.tempo }],
          }
        : { id: o.id() },
    );
  }
  const rests = barRests(o.timeSignature);
  const tracks = template.tracks.map((source, trackIndex): Track => {
    const trackId = o.id();
    const staves = source.staves.map((staffSource): Staff => {
      const staff: Staff = {
        id: o.id(),
        display: { ...staffSource.display },
        bars: [],
      };
      if (staffSource.stringed) {
        const { tuning, capo, fretCount } = staffSource.stringed;
        staff.stringed = { tuning: [...tuning], capo, fretCount };
      }
      if (staffSource.transpositionPitch !== undefined) {
        staff.transpositionPitch = staffSource.transpositionPitch;
      }
      if (staffSource.hand) staff.hand = staffSource.hand;
      for (let index = 0; index < o.barCount; index++) {
        const beats = rests.map((duration): Beat => ({
          id: o.id(),
          duration: { ...duration },
          rest: true,
          notes: [],
        }));
        const bar: Bar = { id: o.id(), voices: [{ id: o.id(), beats }] };
        if (index === 0) bar.clef = staffSource.clef;
        staff.bars.push(bar);
      }
      return staff;
    });
    return {
      id: trackId,
      name: source.name,
      color: TRACK_COLORS[trackIndex % TRACK_COLORS.length] ?? 'track.1',
      instrument: { ...source.instrument },
      mixer: { volume: source.volume, pan: source.pan, mute: false, solo: false },
      staves,
    };
  });
  return {
    format: MHD_FORMAT,
    schemaVersion: MHD_SCHEMA_VERSION,
    id: o.documentId,
    meta: { title: o.title },
    masterBars,
    tracks,
  };
}

// Durations in 1/15360 of a whole note: a 128th is 120, a double-dotted 128th 210, so every
// duration and every bar length of an MHD time signature is a whole number.
const WHOLE = 15_360;
const CANDIDATES: readonly { duration: Duration; length: number }[] = [1, 2, 4, 8, 16, 32, 64, 128]
  .flatMap((value) =>
    ([0, 1, 2] as const).map((dots) => ({
      duration: { value, dots } as Duration,
      length: (WHOLE / value) * (dots === 0 ? 1 : dots === 1 ? 1.5 : 1.75),
    })),
  )
  .sort((a, b) => b.length - a.length);

/**
 * Rests that fill one bar of `timeSignature` exactly: the largest rest value (with up to two dots)
 * that fits, repeatedly. 4/4 → a whole rest; 3/4 and 6/8 → a dotted half; 5/4 → whole + quarter.
 */
export function barRests(timeSignature: TimeSignature): Duration[] {
  let remaining = (WHOLE / timeSignature.denominator) * timeSignature.numerator;
  const rests: Duration[] = [];
  while (remaining > 0) {
    const next = CANDIDATES.find((candidate) => candidate.length <= remaining);
    if (!next) break; // unreachable for MHD time signatures (bar lengths are multiples of 480)
    rests.push({ ...next.duration });
    remaining -= next.length;
  }
  return rests;
}
