// Public `importScore` behaviour (MUSIC_ENGINE.md §4.1a, A26 K1, K6, K7): failures are returned as
// error diagnostics without a document; the function never throws.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as engine from '../index.js';
import { DOCUMENT_ID, fixtureBytes, sequentialIds } from '../test-support/fixtures.js';
import * as alphaTab from '@coderline/alphatab';
import { fromAlphaTab } from './from-alphatab.js';
import { importScore, isGpifFile } from './index.js';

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
  it('exports importScore, exportGp7, exportMidi, exportAlphaTex and the diagnostics types only, never fromAlphaTab', () => {
    expect(Object.keys(engine).sort()).toEqual([
      'DIAGNOSTIC_CODES',
      'buildNoteEvents',
      'createBrowserPlayback',
      'exportAlphaTex',
      'exportGp7',
      'exportMidi',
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
      'audio-not-started',
      'audio-interrupted',
      'player-failed',
      'playback-failed',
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

describe('importScore: MusicXML left-hand fingering (A49)', () => {
  // Own synthetic MusicXML: a guitar TAB part, MusicXML <fingering> 0–5 (0 open string … 4 little,
  // 5 thumb on a fretted instrument, as alphaTab 1.9.0's MusicXML importer reads them).
  const note = (string: number, fret: number, step: string, octave: number, finger: number) =>
    `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type><notations><technical><string>${string}</string><fret>${fret}</fret><fingering>${finger}</fingering></technical></notations></note>`;
  const tuning = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
    .map(
      (pitch, line) =>
        `<staff-tuning line="${line + 1}"><tuning-step>${pitch[0]}</tuning-step><tuning-octave>${pitch[1]}</tuning-octave></staff-tuning>`,
    )
    .join('');
  const xml = (name: string, program: number) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>${name}</part-name><score-instrument id="P1-I1"><instrument-name>${name}</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-program>${program}</midi-program></midi-instrument></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines>${tuning}</staff-details></attributes>
${note(5, 0, 'A', 2, 0)}${note(5, 2, 'B', 2, 1)}${note(4, 2, 'E', 3, 2)}${note(3, 2, 'A', 3, 3)}${note(2, 3, 'D', 4, 4)}${note(6, 3, 'G', 2, 5)}<note><rest/><duration>2</duration><voice>1</voice><type>quarter</type></note>
</measure></part></score-partwise>`;

  const fingering = (name: string, program: number) => {
    const result = importScore(new TextEncoder().encode(xml(name, program)), options);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(
      result.diagnostics.filter((d) => d.feature.startsWith('note.effects.fingering')),
    ).toEqual([]);
    const beats = result.document.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats ?? [];
    return beats.slice(0, 6).map((beat) => beat.notes[0]?.effects?.fingering?.left);
  };

  it('reads a fretted part: 0 open string, 1–4 index to little, 5 thumb', () => {
    expect(fingering('Guitar', 26)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('reads a keyboard part with keyboard numbering (1 thumb … 5 little), the same fingers', () => {
    // alphaTab reads MusicXML fingering by the part's MIDI program (GM 1, Acoustic Grand Piano).
    expect(fingering('Piano', 1)).toEqual([0, 5, 1, 2, 3, 4]);
  });
});

describe('importScore: Guitar Pro 6–8 (GPIF) staff transposition', () => {
  const GP7 = (name: string) =>
    new Uint8Array(
      readFileSync(path.join(import.meta.dirname, '../../fixtures/export/gp7', `${name}.gp`)),
    );

  it('recognises GPIF files by their container, nothing else', () => {
    expect(isGpifFile(GP7('band'))).toBe(true);
    expect(isGpifFile(new TextEncoder().encode('BCFZ....'))).toBe(true); // GP6 .gpx
    expect(isGpifFile(new TextEncoder().encode('BCFS....'))).toBe(true);
    expect(isGpifFile(fixtureBytes('mx01-notes-rests.musicxml'))).toBe(false);
    // A ZIP without Content/score.gpif (e.g. a compressed MusicXML .mxl) is not GPIF.
    expect(isGpifFile(fixtureBytes('mx14-compressed.mxl'))).toBe(false);
    expect(isGpifFile(new Uint8Array([0x50, 0x4b, 0x03]))).toBe(false);
  });

  it("alphaTab's GPIF reader sets the track transposition on the first staff only; the importer gives it to every staff", () => {
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(
      GP7('band'),
      new alphaTab.Settings(),
    );
    // The reader bug itself (alphaTab 1.9.0): the second guitar staff comes back with 0.
    expect(score.tracks[0]?.staves.map((staff) => staff.displayTranspositionPitch)).toEqual([
      -12, 0,
    ]);
    const plain = fromAlphaTab(score, options);
    const gpif = fromAlphaTab(score, options, { trackTransposition: true });
    if (!plain.ok || !gpif.ok) throw new Error('import');
    expect(plain.document.tracks[0]?.staves.map((s) => s.transpositionPitch)).toEqual([
      -12,
      undefined,
    ]);
    expect(gpif.document.tracks[0]?.staves.map((s) => s.transpositionPitch)).toEqual([-12, -12]);
    // importScore detects the format and applies it.
    const imported = importScore(GP7('band'), options);
    if (!imported.ok) throw new Error('import');
    expect(imported.document.tracks[0]?.staves.map((s) => s.transpositionPitch)).toEqual([
      -12, -12,
    ]);
  });
});
