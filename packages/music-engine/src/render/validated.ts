// One validation per conversion run (S3 audit O2; `docs/audits/2026-12-10-s3-edit-loop-latency.md`
// §13). Internal to music-engine; nothing here is exported from the package entry point.
//
// `validateDocument` returns a fresh parsed copy of its input. A `ValidatedDocument` holds that
// copy and its issues, and it is the only form in which the internal builders (`renderScoreOf`,
// `playbackScoreOf`) accept a document without validating it again:
//
// - Runtime proof, not a type: only `validateForConversion` creates one, after `validateDocument`
//   found no error, and registers it in a module-private WeakSet; the builders reject any other
//   object (`assertValidated`). A TypeScript type alone would not prove anything at runtime.
// - Scope: the caller owns it for one operation (one `PlaybackController.load`, one `toAlphaTab`,
//   one `toPlaybackScore`) and drops it afterwards; it is never stored, cached or keyed by the input.
//   A later load of the same or an edited input object validates again.
// - Immutability: the copy is reachable only through the holder; the holder is frozen, and the
//   builders never write to the MHD (asserted on a deep-frozen copy in `load-validation.test.ts`).
//   The caller's input object is never used after validation, so a later change to it cannot reach
//   a validated copy.
import { validateDocument, type MhdDocument, type ValidationIssue } from '@musichub/music-model';

export type ValidatedDocument = {
  /** The parsed copy `validateDocument` returned; valid (no `error` issue). */
  readonly document: MhdDocument;
  /** The validator's issues (warnings only, since the document is valid). */
  readonly issues: readonly ValidationIssue[];
};

const issued = new WeakSet<ValidatedDocument>();

export type ValidationOutcome =
  { ok: true; validated: ValidatedDocument } | { ok: false; issues: ValidationIssue[] };

/** Validates `input` once; on success the holder for this operation. */
export function validateForConversion(input: unknown): ValidationOutcome {
  const validation = validateDocument(input);
  if (!validation.valid || !validation.document) return { ok: false, issues: validation.issues };
  const validated: ValidatedDocument = Object.freeze({
    document: validation.document,
    issues: Object.freeze([...validation.issues]) as readonly ValidationIssue[],
  });
  issued.add(validated);
  return { ok: true, validated };
}

/** Throws unless `validated` came from `validateForConversion` (never from a cast or a copy). */
export function assertValidated(validated: ValidatedDocument): void {
  if (!issued.has(validated)) {
    throw new TypeError('The document was not validated by validateForConversion');
  }
}

/** The issues as each result has always carried them: a fresh copy with fresh paths. */
export function copyIssues(issues: readonly ValidationIssue[]): ValidationIssue[] {
  return issues.map((issue) => ({ ...issue, path: [...issue.path] }));
}
