// Public import API (MUSIC_ENGINE.md §4.1a, ADR-0002 A26 K1): file bytes → MHD. No alphaTab type
// crosses this boundary.
import * as alphaTab from '@coderline/alphatab';
import { fromAlphaTab } from './from-alphatab.js';
import type { ImportOptions, ImportResult } from './types.js';

export type { ImportOptions, ImportResult } from './types.js';

function failure(code: 'unsupported-format' | 'load-failed', detail: string): ImportResult {
  return {
    ok: false,
    diagnostics: [
      { code, severity: 'error', aspect: 'all', feature: 'document', mhdIds: [], detail },
    ],
    issues: [],
  };
}

/**
 * Imports a file supported by alphaTab 1.9.0 (Guitar Pro 3–8, MusicXML, Capella, alphaTex) as an
 * MHD v1 document. Never throws; failures are returned as error diagnostics without a document.
 * Default alphaTab settings are used, so no display setting changes the imported staves.
 */
export function importScore(bytes: Uint8Array, options: ImportOptions): ImportResult {
  if (!(bytes instanceof Uint8Array))
    return failure('load-failed', 'The input is not a byte array');
  let score: alphaTab.model.Score;
  try {
    score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, new alphaTab.Settings());
  } catch (error) {
    if (error instanceof alphaTab.importer.UnsupportedFormatError) {
      return failure('unsupported-format', 'The file format is not supported');
    }
    return failure('load-failed', 'The file could not be read');
  }
  try {
    return fromAlphaTab(score, options);
  } catch {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'unsupported',
          severity: 'error',
          aspect: 'all',
          feature: 'document',
          mhdIds: [],
          detail: 'The score could not be converted',
        },
      ],
      issues: [],
    };
  }
}
