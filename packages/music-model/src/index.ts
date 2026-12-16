/**
 * @musichub/music-model — MusicHub Document (MHD) v1 model: Zod schemas, types, ids,
 * validation, migration, the canonical file writer and reader, JSON Schema and shared runtime
 * contracts (MUSIC_ENGINE.md §3, README.md). Pure TypeScript, no DOM.
 */
export { MHD_FORMAT, MHD_SCHEMA_VERSION, PPQ } from './constants.js';
export {
  MHD_ID_ALPHABET,
  MHD_ID_LENGTH,
  MHD_ID_PATTERN,
  createIdGenerator,
  generateId,
  isMhdId,
  type RandomBytesSource,
} from './ids/id.js';
export {
  createDocumentIdGenerator,
  generateDocumentId,
  type MillisecondTimeSource,
} from './ids/document-id.js';
export {
  BarSchema,
  BeatEffectsSchema,
  BeatSchema,
  BendPointSchema,
  DIRECTIONS,
  DOCUMENT_ID_PATTERN,
  DRUM_TECHNIQUES,
  DURATION_VALUES,
  DocumentIdSchema,
  DurationSchema,
  EXTENSION_KEY_PATTERN,
  ExtensionsSchema,
  FermataSchema,
  INSTRUMENT_FAMILIES,
  KEYBOARD_FAMILIES,
  KeySignatureSchema,
  MAX_MASTER_BARS,
  MAX_REPEAT_COUNT,
  MAX_TRACKS,
  MasterBarSchema,
  MetaSchema,
  MhdDocumentSchema,
  MhdIdSchema,
  NoteEffectsSchema,
  NoteSchema,
  PositionSchema,
  SlurSchema,
  StaffSchema,
  SustainPedalSchema,
  TRACK_COLORS,
  TempoChangeSchema,
  TimeSignatureSchema,
  TrackSchema,
  VoiceSchema,
  type Bar,
  type Beat,
  type BendPoint,
  type DrumTechnique,
  type Duration,
  type Extensions,
  type Fermata,
  type InstrumentFamily,
  type KeySignature,
  type MasterBar,
  type Meta,
  type MhdDocument,
  type Note,
  type Position,
  type Slur,
  type Staff,
  type SustainPedal,
  type TempoChange,
  type TimeSignature,
  type Track,
  type Voice,
} from './schema/document.js';
export { resolveHand, type Hand, type NoteEvent } from './contracts/note-event.js';
export type {
  PlaybackClock,
  PlaybackClockReading,
  PlaybackClockState,
  Unsubscribe,
} from './contracts/playback-clock.js';
export { DEFAULT_DYNAMIC, effectiveDynamics, type Dynamic } from './derive/dynamics.js';
export {
  deriveMeta,
  keySignatureName,
  noteName,
  type DeriveMetaResult,
  type DerivedMeta,
  type DerivedMetaWithoutDuration,
  type DerivedTrackMeta,
} from './derive/derived-meta.js';
export {
  concertKeyAt,
  writtenKeyAt,
  writtenKeyShift,
  writtenKeySignature,
  writtenPitch,
  writtenSpelling,
} from './derive/transposition.js';
export {
  migrate,
  type MigrationError,
  type MigrationErrorCode,
  type MigrationResult,
} from './migrations/index.js';
export {
  MHD_FILE_EXTENSION,
  MHD_FILE_EXTENSIONS,
  MHD_MAX_FILE_BYTES,
  MHD_MAX_NESTING_DEPTH,
  MHD_MEDIA_TYPE,
  copyDocumentWithNewId,
  hasMhdFileExtension,
  isMhdContentCandidate,
  parseDocument,
  serializeDocument,
  type ParseError,
  type ParseErrorCode,
  type ParseResult,
  type CopyDocumentErrorCode,
  type CopyDocumentResult,
  type SerializeError,
  type SerializeErrorCode,
  type SerializeResult,
} from './file/index.js';
export { createMhdJsonSchema } from './schema/json-schema.js';
export {
  ISSUE_CODES,
  type IssueCode,
  type IssuePath,
  type IssueSeverity,
  type ValidationIssue,
} from './validate/issues.js';
export { validateDocument, type ValidationResult } from './validate/validate-document.js';
export { endingGroups, type IndexedBar } from './structure/ending-groups.js';
export {
  playbackOrder,
  type BarPass,
  type PlaybackOrderResult,
} from './timeline/playback-order.js';
export {
  buildTimeline,
  msToTick,
  positionTicks,
  tickToMs,
  type PlayedBar,
  type TempoPoint,
  type Timeline,
  type TimelineResult,
} from './timeline/timeline.js';
export {
  COMPOSITION_TEMPLATES,
  TEMPLATE_CATEGORIES,
  getTemplate,
  type CompositionTemplate,
  type TemplateCategory,
  type TemplateStaff,
  type TemplateTrack,
} from './templates/catalog.js';
export {
  DEFAULT_COMPOSITION_TITLE,
  TEMPLATE_MAX_BARS,
  TEMPLATE_MAX_TEMPO,
  TEMPLATE_MIN_BARS,
  TEMPLATE_MIN_TEMPO,
  createDocumentFromTemplate,
  type TemplateError,
  type TemplateErrorCode,
  type TemplateOptions,
  type TemplateResult,
} from './templates/create.js';
