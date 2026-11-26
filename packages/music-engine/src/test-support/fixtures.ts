// Test support: fixture files and deterministic ids. Not part of the build.
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const FIXTURE_DIR = path.resolve(import.meta.dirname, '../../fixtures/import');
export const MUSICXML_DIR = path.join(FIXTURE_DIR, 'musicxml');
export const EXPECTED_DIR = path.join(FIXTURE_DIR, 'expected');

export const FIXTURES = [
  'mx01-notes-rests.musicxml',
  'mx02-meter-key.musicxml',
  'mx03-ties-tuplets.musicxml',
  'mx04-voices-staves.musicxml',
  'mx05-tempo-dynamics.musicxml',
  'mx06-articulations.musicxml',
  'mx07-repeats-navigation.musicxml',
  'mx08-guitar-tab.musicxml',
  'mx09-multiple-parts.musicxml',
  'mx10-grace-notes.musicxml',
  'mx11-percussion.musicxml',
  'mx12-transposing.musicxml',
  'mx13-lyrics-slur.musicxml',
  'mx14-compressed.mxl',
] as const;

export type FixtureFile = (typeof FIXTURES)[number];

export function fixtureBytes(file: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(MUSICXML_DIR, file)));
}

export const fixtureName = (file: string): string => file.replace(/\.(musicxml|mxl)$/, '');

/** Fixed document id of every golden import. */
export const DOCUMENT_ID = '0195f2a4-7c3e-7a10-9b2d-000000000001';

/** Deterministic 12-character base62 ids: `IM` + a 10-digit counter. */
export function sequentialIds(prefix = 'IM'): () => string {
  let next = 0;
  return () => `${prefix}${String(next++).padStart(12 - prefix.length, '0')}`;
}
