// The public MIDI export (MUSIC_ENGINE.md §4.5; ADR-0002 Amendment 21, A50–A55). MHD → Standard
// MIDI File (format 1, division 960). Its declarations contain no alphaTab or third-party type: the
// projection is `./midi-projection.ts`, the file writer `./smf.ts` (MusicHub's own).
import { validateDocument } from '@musichub/music-model';
import { projectMidi } from './midi-projection.js';
import { SmfError, writeSmf } from './smf.js';
import type { MidiExportResult } from './types.js';

export type { MidiExportResult } from './types.js';

/**
 * Writes an MHD document as a Standard MIDI File (`.mid`, format 1): a conductor track with the
 * title, copyright, time and key signatures and the tempo map, then one track per MHD track with
 * its channel set-up, notes (in the MHD playback order, repeats expanded) and, on keyboard tracks,
 * the sustain pedal. Runs anywhere (no browser or audio API).
 *
 * Fails (`ok: false`) for an invalid document, a document the timeline cannot order, and a value
 * MIDI cannot hold (`export-failed`). Otherwise succeeds with a diagnostic for every left-out track
 * and every known loss or approximation (A54). Equal input gives equal bytes. Never changes `input`.
 */
export function exportMidi(input: unknown): MidiExportResult {
  const validation = validateDocument(input);
  const issues = validation.issues.map((issue) => ({ ...issue, path: [...issue.path] }));
  if (!validation.valid || !validation.document) {
    const errors = issues.filter((issue) => issue.severity === 'error').length;
    return {
      ok: false,
      diagnostics: [
        {
          code: 'invalid-document',
          severity: 'error',
          aspect: 'export',
          feature: 'document',
          mhdIds: [],
          detail: `The document fails validateDocument with ${errors} error(s); it is not exported`,
        },
      ],
      issues,
    };
  }
  const projection = projectMidi(validation.document);
  if (!projection.ok) {
    return {
      ok: false,
      diagnostics: projection.diagnostics,
      issues: [...issues, ...projection.issues],
    };
  }
  try {
    const bytes = writeSmf(projection.file);
    return { ok: true, bytes, format: 'midi', diagnostics: projection.diagnostics, issues };
  } catch (error) {
    if (!(error instanceof SmfError)) throw error;
    return {
      ok: false,
      diagnostics: [
        {
          code: 'export-failed',
          severity: 'error',
          aspect: 'export',
          feature: 'document',
          mhdIds: [],
          detail: 'The MIDI file could not be written: a value is outside what MIDI can hold',
        },
        ...projection.diagnostics,
      ],
      issues,
    };
  }
}
