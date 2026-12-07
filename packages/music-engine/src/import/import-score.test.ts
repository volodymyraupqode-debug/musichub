// Public `importScore` behaviour (MUSIC_ENGINE.md §4.1a, A26 K1, K6, K7): failures are returned as
// error diagnostics without a document; the function never throws.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as engine from '../index.js';
import { DOCUMENT_ID, fixtureBytes, sequentialIds } from '../test-support/fixtures.js';
import { importScore } from './index.js';

const options = { documentId: DOCUMENT_ID, generateId: sequentialIds() };

describe('importScore failures', () => {
  it.each([
    [
      'a file no importer recognises',
      new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array<number>(60).fill(0)]),
      'unsupported-format',
    ],
    [
      'a truncated MusicXML file',
      fixtureBytes('mx01-notes-rests.musicxml').slice(0, 600),
      'unsupported-format',
    ],
    // An importer that throws something other than "unsupported format" (alphaTab 1.9.0 behaviour).
    ['random bytes', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 'load-failed'],
    ['an empty file', new Uint8Array(0), 'load-failed'],
    [
      'a truncated .mxl container',
      fixtureBytes('mx14-compressed.mxl').slice(0, 200),
      'load-failed',
    ],
  ])('%s → %s', (_, bytes, code) => {
    const result = importScore(bytes, options);
    expect(result).toEqual({
      ok: false,
      diagnostics: [
        {
          code,
          severity: 'error',
          aspect: 'all',
          feature: 'document',
          mhdIds: [],
          detail: expect.any(String),
        },
      ],
      issues: [],
    });
  });

  it('input that is not a byte array → load-failed', () => {
    const result = importScore('<score/>' as unknown as Uint8Array, options);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toEqual(['load-failed']);
  });

  it('an exception during conversion is returned, not thrown, without its text', () => {
    const result = importScore(fixtureBytes('mx01-notes-rests.musicxml'), {
      documentId: DOCUMENT_ID,
      generateId: () => {
        throw new Error('secret internal detail');
      },
    });
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual([
      {
        code: 'unsupported',
        severity: 'error',
        aspect: 'all',
        feature: 'document',
        mhdIds: [],
        detail: 'The score could not be converted',
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('an invalid document id fails validation (never generated, K5)', () => {
    const result = importScore(fixtureBytes('mx01-notes-rests.musicxml'), {
      documentId: 'nope',
      generateId: sequentialIds(),
    });
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toEqual(['invalid-document']);
    expect(result.issues.map((i) => i.path)).toEqual([['id']]);
  });

  it('uses random MHD ids by default', () => {
    const result = importScore(fixtureBytes('mx01-notes-rests.musicxml'), {
      documentId: DOCUMENT_ID,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.document.masterBars[0]?.id).toMatch(/^[0-9A-Za-z]{12}$/);
  });

  it('negative control: a wrong expectation is detected', () => {
    const result = importScore(fixtureBytes('mx01-notes-rests.musicxml'), options);
    expect(() =>
      expect(result).toMatchObject({
        document: { masterBars: [{ timeSignature: { numerator: 3 } }] },
      }),
    ).toThrow();
  });
});

describe('public API (K1)', () => {
  it('exports importScore, exportGp7 and the diagnostics types only, never fromAlphaTab', () => {
    expect(Object.keys(engine).sort()).toEqual([
      'DIAGNOSTIC_CODES',
      'buildNoteEvents',
      'createBrowserPlayback',
      'exportGp7',
      'importScore',
    ]);
    expect(engine.DIAGNOSTIC_CODES).toEqual([
      'invalid-document',
      'unsupported',
      'approximated',
      'render-limited',
      'playback-ignored',
      'engine-policy',
      'extension-ignored',
      'unsupported-format',
      'load-failed',
      'limit-exceeded',
      'export-failed',
    ]);
  });

  it('declares its public types without alphaTab', () => {
    for (const file of [
      'index.ts',
      'diagnostics/diagnostic.ts',
      'import/types.ts',
      'export/gp7.ts',
      'export/types.ts',
    ]) {
      const source = readFileSync(path.join(import.meta.dirname, '..', file), 'utf8');
      expect(source, file).not.toContain('@coderline/alphatab');
    }
  });
});
