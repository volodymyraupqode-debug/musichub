// Public import API (MUSIC_ENGINE.md §4.1a, ADR-0002 A26 K1): file bytes → MHD. No alphaTab type
// crosses this boundary.
import * as alphaTab from '@coderline/alphatab';
import { fromAlphaTab } from './from-alphatab.js';
import type { ImportOptions, ImportResult } from './types.js';

export type { ImportOptions, ImportResult } from './types.js';

/**
 * Whether the bytes are a file whose score is GPIF (Guitar Pro 6–8): a GP7/GP8 ZIP container with
 * `Content/score.gpif`, or a GP6 `.gpx` container (`BCFZ`/`BCFS`). GPIF stores one transposition
 * per track (see `ImportContext`).
 */
export function isGpifFile(bytes: Uint8Array): boolean {
  const ascii = (offset: number, text: string) =>
    [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0));
  if (ascii(0, 'BCFZ') || ascii(0, 'BCFS')) return true;
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
    return false;
  }
  // A ZIP: look for the entry name in its local headers and central directory.
  const name = 'Content/score.gpif';
  const first = name.charCodeAt(0);
  for (let i = 0; i + name.length <= bytes.length; i++) {
    if (bytes[i] === first && ascii(i, name)) return true;
  }
  return false;
}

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
    return fromAlphaTab(score, options, { trackTransposition: isGpifFile(bytes) });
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
