// Opening a local score file (`/studio/local`, owner decision O5): bytes → `importScore` with a
// new client document id (O6) → a document and readable diagnostics. No import logic of its own:
// conversion and validation are music-engine's and music-model's.
import { importScore, type Diagnostic } from '@musichub/music-engine';
import { generateDocumentId, type MhdDocument, type ValidationIssue } from '@musichub/music-model';

export type LocalScore =
  { ok: true; document: MhdDocument; messages: string[] } | { ok: false; messages: string[] };

/** One diagnostic as a line of text, e.g. `warning playback-ignored note.velocity (bar 3): …`. */
export function describeDiagnostic(diagnostic: Diagnostic): string {
  const where =
    diagnostic.location?.bar === undefined ? '' : ` (bar ${diagnostic.location.bar + 1})`;
  const detail = diagnostic.detail ? `: ${diagnostic.detail}` : '';
  return `${diagnostic.severity} ${diagnostic.code} ${diagnostic.feature}${where}${detail}`;
}

/** One validation issue as a line of text. */
export function describeIssue(issue: ValidationIssue): string {
  return `${issue.severity} ${issue.code} ${issue.path.join('.')}: ${issue.message}`;
}

/** Imports a local file's bytes as a new document. */
export function importLocalScore(
  bytes: Uint8Array,
  newDocumentId: () => string = generateDocumentId,
): LocalScore {
  const result = importScore(bytes, { documentId: newDocumentId() });
  const messages = [
    ...result.diagnostics.map(describeDiagnostic),
    ...result.issues.map(describeIssue),
  ];
  return result.ok ? { ok: true, document: result.document, messages } : { ok: false, messages };
}
