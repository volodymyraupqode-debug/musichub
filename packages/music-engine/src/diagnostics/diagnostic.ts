/**
 * Shared conversion diagnostics for import and the future export (ADR-0002 A2, A26 K7;
 * MUSIC_ENGINE.md §4.1a). A diagnostic reports a conversion fact: something unsupported,
 * approximated, ignored or limited, or a failure. `validateDocument` issues are never mixed in;
 * they are returned separately.
 */

/** A2 codes, the importer codes approved in A26 (K7) and the export code of A47. */
export const DIAGNOSTIC_CODES = [
  // A2
  'invalid-document',
  'unsupported',
  'approximated',
  'render-limited',
  'playback-ignored',
  'engine-policy',
  'extension-ignored',
  // A26 K7 (import)
  'unsupported-format',
  'load-failed',
  'limit-exceeded',
  // ADR-0002 A47 (export): alphaTab's GP7 writer failed; no file is produced.
  'export-failed',
  // Playback start (MUSIC_ENGINE.md §5 *Audio start*): no audio was rendered after Play within the
  // start deadline; audio stopped being rendered during playback; the player could not be prepared
  // or refused to start. Stable codes; the details are fixed English text, never browser strings.
  'audio-not-started',
  'audio-interrupted',
  'player-failed',
  // Lazy Playback MIDI (ADR-0008): the Playback MIDI of the loaded document could not be built at
  // Play. The Play request fails; the document stays loaded and a later Play tries again.
  'playback-failed',
] as const;

export type DiagnosticCode = (typeof DIAGNOSTIC_CODES)[number];

export type DiagnosticSeverity = 'info' | 'warning' | 'error';

/** What the diagnostic affects. Single-valued (A2). */
export type DiagnosticAspect = 'notation' | 'playback' | 'export' | 'all';

/**
 * Zero-based alphaTab source indices (A26 K7). `bar` is the master-bar index. alphaTab object ids
 * are never used: they are global counters, not stable identifiers.
 */
export type DiagnosticLocation = {
  track?: number;
  staff?: number;
  bar?: number;
  voice?: number;
  beat?: number;
  note?: number;
};

export type Diagnostic = {
  code: DiagnosticCode;
  severity: DiagnosticSeverity;
  aspect: DiagnosticAspect;
  /** Schema-level MHD path of the affected field, e.g. `beat.dynamic`. */
  feature: string;
  /** Ids of the MHD elements created nearest to the loss; may be empty. */
  mhdIds: string[];
  location?: DiagnosticLocation;
  /** Names the source value. Never contains an alphaTab object id or an exception text. */
  detail: string;
};
