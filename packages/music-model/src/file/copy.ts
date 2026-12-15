// "Save as copy" (MUSIC_ENGINE.md §3.4b; owner decision M10, ADR-0002 A56): the same document under
// a new document id. Opening a file keeps every id (the file *is* that document); a copy is the
// explicit user action that gives a new identity. Element ids stay: they are unique per document,
// and keeping them keeps the copy's content identical to the original. In memory only: nothing is
// saved, uploaded or registered anywhere.
import { generateDocumentId } from '../ids/document-id.js';
import { DocumentIdSchema, type MhdDocument } from '../schema/document.js';
import type { ValidationIssue } from '../validate/issues.js';
import { validateDocument } from '../validate/validate-document.js';

export type CopyDocumentErrorCode = 'invalid-document-id' | 'same-document-id' | 'invalid-document';

export type CopyDocumentResult =
  | {
      ok: true;
      /** An independent, validated copy: the new document id, everything else deep-equal. */
      document: MhdDocument;
      /** Validation warnings (never errors). */
      issues: ValidationIssue[];
    }
  | {
      ok: false;
      error: {
        code: CopyDocumentErrorCode;
        /** User-safe text. */
        message: string;
        /** Validator issues, only for `invalid-document`. */
        issues?: ValidationIssue[];
      };
    };

const MESSAGES: Record<CopyDocumentErrorCode, string> = {
  'invalid-document-id': 'The new document id is not a valid document id.',
  'same-document-id': 'A copy needs a document id different from the original.',
  'invalid-document': 'The document is not a valid MusicHub document and cannot be copied.',
};

/**
 * Copies `document` under a new document id (by default a fresh `generateDocumentId()`). The input
 * is never mutated; the result shares no objects with it (extensions included) and keeps every
 * element id, extension and authored value. Refuses an id that is not a lowercase UUIDv7, the
 * original's own id, and a document that does not validate.
 */
export function copyDocumentWithNewId(
  document: MhdDocument,
  documentId: string = generateDocumentId(),
): CopyDocumentResult {
  if (!DocumentIdSchema.safeParse(documentId).success) {
    return {
      ok: false,
      error: { code: 'invalid-document-id', message: MESSAGES['invalid-document-id'] },
    };
  }
  if (documentId === document.id) {
    return {
      ok: false,
      error: { code: 'same-document-id', message: MESSAGES['same-document-id'] },
    };
  }
  // The spread keeps the original's key order; validation returns a fresh parsed copy.
  const result = validateDocument({ ...document, id: documentId });
  if (!result.valid || !result.document) {
    return {
      ok: false,
      error: {
        code: 'invalid-document',
        message: MESSAGES['invalid-document'],
        issues: result.issues,
      },
    };
  }
  return { ok: true, document: result.document, issues: result.issues };
}
