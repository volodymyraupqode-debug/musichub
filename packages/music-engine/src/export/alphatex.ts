// The public alphaTex export (MUSIC_ENGINE.md §4.6). Its declarations contain no alphaTab type; the
// pipeline, alphaTab's `AlphaTexExporter` and the verification are in `./alphatex-pipeline.ts`.
import { defaultTexSerializer, exportAlphaTexWith } from './alphatex-pipeline.js';
import type { AlphaTexExportResult } from './types.js';

export type { AlphaTexExportResult } from './types.js';

/**
 * Writes an MHD document as alphaTex text (`.atex`) with alphaTab 1.9.0's `AlphaTexExporter`; the
 * text's music comes from the Render Score only.
 *
 * Before the text is returned, alphaTab reads it back and the score it reads is compared with the
 * written one: the export fails (`ok: false`) rather than return a text alphaTab would read as a
 * different score. It also fails for an invalid document and for what alphaTex 1.9.0 cannot hold
 * (endings above 8, drum keys without a built-in kit piece, a natural harmonic at another fret).
 * Otherwise it succeeds with a diagnostic for every reported loss (spelling, left-hand finger 0,
 * slurs alphaTab does not keep, and the Render Score's own). Equal input gives equal text. Never
 * changes `input`.
 */
export function exportAlphaTex(input: unknown): AlphaTexExportResult {
  return exportAlphaTexWith(input, defaultTexSerializer);
}
