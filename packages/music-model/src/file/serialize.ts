// The canonical MHD writer (MUSIC_ENGINE.md §3.4b; owner decision M2, ADR-0002 A56). Text in
// memory only: no I/O, no Blob, no file name.
import type { MhdDocument } from '../schema/document.js';
import type { ValidationIssue } from '../validate/issues.js';
import { validateDocument } from '../validate/validate-document.js';
import { MHD_MAX_FILE_BYTES } from './format.js';
import { utf8ByteLength } from './utf8.js';

export type SerializeErrorCode = 'invalid-document' | 'too-large' | 'serialization-failed';

export type SerializeError = {
  code: SerializeErrorCode;
  /** User-safe text: no stack traces or internal exception messages. */
  message: string;
  /** Validator issues (errors and warnings), only for `invalid-document`. */
  issues?: ValidationIssue[];
  /** The canonical size in bytes, only for `too-large`. */
  byteLength?: number;
};

export type SerializeResult =
  | {
      ok: true;
      /** The canonical file text: compact JSON and one final `\n`, no byte order mark. */
      text: string;
      /** Its size in UTF-8 bytes (at most `MHD_MAX_FILE_BYTES`). */
      byteLength: number;
      /** Validation warnings (never errors). */
      issues: ValidationIssue[];
    }
  | { ok: false; error: SerializeError };

const MESSAGES: Record<SerializeErrorCode, string> = {
  'invalid-document': 'The document is not a valid MusicHub document and cannot be saved.',
  'too-large': 'The document is larger than 50 MB and cannot be saved.',
  'serialization-failed': 'The document could not be written.',
};

function failure(
  code: SerializeErrorCode,
  extra: Omit<SerializeError, 'code' | 'message'> = {},
): SerializeResult {
  return { ok: false, error: { code, message: MESSAGES[code], ...extra } };
}

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

/**
 * Writes one JSON value. Object members are written in the given order, except under the
 * document's `extensions` key (the only one MHD has; `sorted`), where keys are sorted by UTF-16 code units at every depth. Own
 * properties are read with `Object.keys`, so a `"__proto__"` data key is written like any other.
 * A property whose value is `undefined` is absent (as in `JSON.stringify`); arrays keep their order.
 */
function write(value: Json | undefined, sorted: boolean, out: string[], root = false): void {
  if (value === null || typeof value === 'boolean') {
    out.push(String(value));
  } else if (typeof value === 'number') {
    // Validation guarantees finite numbers; JSON.stringify gives the shortest round-trip form and
    // writes −0 as 0.
    out.push(JSON.stringify(value));
  } else if (typeof value === 'string') {
    out.push(JSON.stringify(value));
  } else if (Array.isArray(value)) {
    out.push('[');
    (value as readonly Json[]).forEach((item, index) => {
      if (index > 0) out.push(',');
      write(item, sorted, out);
    });
    out.push(']');
  } else if (typeof value === 'object') {
    const record = value as { readonly [key: string]: Json | undefined };
    const keys = Object.keys(record);
    if (sorted) keys.sort();
    out.push('{');
    let first = true;
    for (const key of keys) {
      const item = record[key];
      if (item === undefined) continue;
      if (!first) out.push(',');
      first = false;
      out.push(JSON.stringify(key), ':');
      write(item, sorted || (root && key === 'extensions'), out);
    }
    out.push('}');
  } else {
    throw new Error('not JSON'); // unreachable for a validated document
  }
}

/**
 * Serializes an MHD document in the canonical form of owner decision M2:
 *
 * 1. `validateDocument`: an error refuses (`invalid-document` with every issue); warnings are
 *    returned with the text.
 * 2. The validated document is written — never the input: MHD objects with keys in schema order,
 *    `extensions` with keys sorted by UTF-16 code units at every depth, arrays in their order,
 *    strings and numbers as `JSON.stringify` writes them, no insignificant whitespace, one final
 *    `\n`. Nothing is added, defaulted or removed.
 * 3. More than `MHD_MAX_FILE_BYTES` UTF-8 bytes refuses (`too-large`).
 *
 * Pure and deterministic: it never mutates the input or throws, and equal documents (whatever their
 * key insertion order) give identical text.
 */
export function serializeDocument(document: MhdDocument): SerializeResult {
  try {
    const validation = validateDocument(document);
    if (!validation.valid || validation.document === undefined) {
      return failure('invalid-document', { issues: validation.issues });
    }
    const out: string[] = [];
    write(validation.document as unknown as Json, false, out, true);
    out.push('\n');
    const text = out.join('');
    const byteLength = utf8ByteLength(text);
    // A lone surrogate is refused by validation (invariant 20) and escaped by JSON.stringify, so
    // the text is always well-formed; the check keeps that true by construction.
    if (byteLength === undefined) return failure('serialization-failed');
    if (byteLength > MHD_MAX_FILE_BYTES) return failure('too-large', { byteLength });
    return { ok: true, text, byteLength, issues: validation.issues };
  } catch {
    return failure('serialization-failed');
  }
}
