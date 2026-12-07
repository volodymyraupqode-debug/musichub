// The public GP7 export (MUSIC_ENGINE.md §4.4; ADR-0002 A44–A48). Its declarations contain no
// alphaTab type; the pipeline and alphaTab's `Gp7Exporter` are in `./gp7-pipeline.ts`.
import { defaultSerializer, exportGp7With } from './gp7-pipeline.js';
import type { Gp7ExportResult } from './types.js';

export type { Gp7ExportResult } from './types.js';

/**
 * Writes an MHD document as a Guitar Pro 7 file (`.gp`) with alphaTab 1.9.0's `Gp7Exporter`; the
 * file's music comes from the Render Score only.
 *
 * Fails (`ok: false`) for an invalid document, a document without a Render Score, a document of
 * which no track can be written, and a serializer failure (`export-failed`). Otherwise succeeds
 * with a diagnostic for every left-out track, slur and known loss (A48). Equal input gives equal
 * bytes. Never changes `input`.
 */
export function exportGp7(input: unknown): Gp7ExportResult {
  return exportGp7With(input, defaultSerializer);
}
