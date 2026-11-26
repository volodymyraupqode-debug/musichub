// Public import types (MUSIC_ENGINE.md §4.1a). No alphaTab type may appear here (A26 K1).
import type { MhdDocument, ValidationIssue } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

export type ImportOptions = {
  /** Lowercase UUIDv7 of the new document; required, never generated (K5). */
  documentId: string;
  /** Element id source; defaults to music-model `generateId`. Inject a seeded one in tests. */
  generateId?: () => string;
};

/**
 * Success holds the validated document, the conversion diagnostics and the validator's warnings.
 * Failure holds at least one error diagnostic and never a partial document (K6); `issues` are the
 * validator's issues when validation failed. Validation issues are never mixed into `diagnostics`.
 */
export type ImportResult =
  | { ok: true; document: MhdDocument; diagnostics: Diagnostic[]; issues: ValidationIssue[] }
  | { ok: false; diagnostics: Diagnostic[]; issues: ValidationIssue[] };
