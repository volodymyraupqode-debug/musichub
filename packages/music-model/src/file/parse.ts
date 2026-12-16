// The MHD reader (MUSIC_ENGINE.md §3.4b; owner decisions M1, M10, M13, M16, ADR-0002 A56). Bytes or
// text in memory only: no I/O, no file name or media type. `migrate()` is the only loading path
// (A25): this module only decodes and parses before it.
import { migrate, type MigrationErrorCode } from '../migrations/index.js';
import type { MhdDocument } from '../schema/document.js';
import type { ValidationIssue } from '../validate/issues.js';
import { MHD_MAX_FILE_BYTES, startsWithUtf8Bom } from './format.js';
import { scanStructure } from './structure.js';
import { decodeUtf8, utf8ByteLength } from './utf8.js';

export type ParseErrorCode =
  | 'too-large'
  | 'empty-file'
  | 'invalid-encoding'
  | 'invalid-json'
  | 'too-deep'
  | 'duplicate-member'
  | 'read-failed'
  | MigrationErrorCode;

export type ParseError = {
  code: ParseErrorCode;
  /** User-safe text: no stack traces, positions, paths or internal exception messages. */
  message: string;
  /** From `migrate()`: the file's schema version, when it has a usable one. */
  schemaVersion?: number;
  /** Validator issues, only for `invalid-document`. */
  issues?: ValidationIssue[];
};

export type ParseResult =
  | {
      ok: true;
      /** The validated document, ids and extensions as in the file (M10). */
      document: MhdDocument;
      fromVersion: number;
      appliedSteps: readonly number[];
      /** Validation warnings (never errors). */
      issues: ValidationIssue[];
    }
  | { ok: false; error: ParseError };

const MESSAGES: Record<Exclude<ParseErrorCode, MigrationErrorCode>, string> = {
  'too-large': 'The file is larger than 50 MB and cannot be opened.',
  'empty-file': 'The file is empty.',
  'invalid-encoding': 'The file is not valid UTF-8 text.',
  'invalid-json': 'The file is not valid JSON.',
  'too-deep': 'The file is nested more than 512 levels deep and cannot be opened.',
  'duplicate-member':
    'The file names the same field twice in one object, so it cannot be read unambiguously.',
  'read-failed': 'The file could not be read.',
};

function failure(code: keyof typeof MESSAGES): ParseResult {
  return { ok: false, error: { code, message: MESSAGES[code] } };
}

const isJsonWhitespace = (unit: number) =>
  unit === 0x20 || unit === 0x09 || unit === 0x0a || unit === 0x0d;

/** Size of `text` in UTF-8, without encoding it when its length alone decides. */
function textTooLarge(text: string): boolean | undefined {
  // Every UTF-16 code unit is at least one byte and at most three (a surrogate pair is four bytes
  // for two units).
  if (text.length > MHD_MAX_FILE_BYTES) return true;
  if (text.length * 3 <= MHD_MAX_FILE_BYTES) {
    return utf8ByteLength(text) === undefined ? undefined : false;
  }
  const bytes = utf8ByteLength(text);
  return bytes === undefined ? undefined : bytes > MHD_MAX_FILE_BYTES;
}

/**
 * Reads an MHD file: UTF-8 bytes (`Uint8Array`) or already-decoded text. In order:
 *
 * 1. size: more than `MHD_MAX_FILE_BYTES` bytes of UTF-8 → `too-large`, checked before decoding
 *    or parsing (for text, from its length where that decides);
 * 2. strict UTF-8 decoding (bytes) or a well-formedness check (text): a malformed sequence or a
 *    lone surrogate → `invalid-encoding`; one leading byte order mark is ignored;
 * 3. nothing but JSON whitespace → `empty-file`;
 * 4. structure, in one pass before parsing (`scanStructure`): nesting deeper than
 *    `MHD_MAX_NESTING_DEPTH` (512, as PHP counts it) → `too-deep` (owner decision S-6);
 * 5. `JSON.parse` → `invalid-json` on a syntax error;
 * 6. a member name repeated in one object, at any depth and however it is escaped →
 *    `duplicate-member` (owner decision S-1; reported only for otherwise valid JSON);
 * 7. `migrate()` — the single loading path: `not-an-mhd-document` (not an object with
 *    `format: "musichub"`), `invalid-schema-version`, `unsupported-schema-version` (newer file),
 *    `migration-failed`, `invalid-document` (validator errors) — and its validated document.
 *
 * The document keeps every id, extension and authored value (M10, A25); nothing is repaired,
 * normalised or dropped. Pure and deterministic; never throws (an unexpected internal failure gives
 * `read-failed`) and never mutates its input.
 */
export function parseDocument(input: string | Uint8Array): ParseResult {
  try {
    let text: string;
    if (typeof input === 'string') {
      const tooLarge = textTooLarge(input);
      if (tooLarge === true) return failure('too-large');
      if (tooLarge === undefined) return failure('invalid-encoding');
      text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
    } else {
      if (input.byteLength > MHD_MAX_FILE_BYTES) return failure('too-large');
      const decoded = decodeUtf8(input, startsWithUtf8Bom(input) ? 3 : 0);
      if (decoded === undefined) return failure('invalid-encoding');
      text = decoded;
    }

    let blank = true;
    for (let i = 0; i < text.length && blank; i++) blank = isJsonWhitespace(text.charCodeAt(i));
    if (blank) return failure('empty-file');

    const structure = scanStructure(text);
    if (structure.tooDeep) return failure('too-deep');

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return failure('invalid-json');
    }
    if (structure.duplicate !== null) return failure('duplicate-member');

    const migrated = migrate(json);
    if (!migrated.ok) return { ok: false, error: migrated.error };
    return migrated;
  } catch {
    // Not expected (`migrate` never throws, JSON.parse is caught): a resource failure such as
    // running out of memory.
    return failure('read-failed');
  }
}
