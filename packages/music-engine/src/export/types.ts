// Public types of the GP7 export (ADR-0002 A47). No alphaTab type.
import type { ValidationIssue } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

/** The result of `exportGp7` (A47). `issues` are the `validateDocument` issues, kept apart. */
export type Gp7ExportResult =
  | {
      ok: true;
      /** The `.gp` file: a fresh array per call, backed by its own `ArrayBuffer`. */
      bytes: Uint8Array<ArrayBuffer>;
      format: 'gp7';
      diagnostics: Diagnostic[];
      issues: ValidationIssue[];
    }
  | { ok: false; diagnostics: Diagnostic[]; issues: ValidationIssue[] };
