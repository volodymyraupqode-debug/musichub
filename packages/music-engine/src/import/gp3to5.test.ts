// Guitar Pro 3–5 import (MUSIC_ENGINE.md §4.2): alphaTab 1.9.0's reader for these formats puts the
// header tempo twice on bar 1 (once with the bar, once after all bars), which MHD refuses
// (`positions-not-increasing`); before the fix no GP3, GP4 or GP5 file could be imported. The files
// are written by test-support/gp3to5-file.ts (own content, no Guitar Pro).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportGp7 } from '../export/gp7.js';
import { buildNoteEvents } from '../playback/note-events.js';
import { gp3To5Fixtures, GUITAR_PRO_FIXTURES } from '../test-support/gp3to5-fixtures.js';
import { writeGp3To5, type Gp3To5Song, type Gp3To5Version } from '../test-support/gp3to5-file.js';
import { importScore } from './index.js';

const DOCUMENT_ID = '01936d5e-7c00-7000-8000-000000000005';
const VERSIONS: Gp3To5Version[] = ['3.00', '4.06', '5.00', '5.10'];
const GUITAR = [64, 59, 55, 50, 45, 40];

type Beats = Gp3To5Song['tracks'][number]['bars'][number];
const four = (tempos: Record<number, number> = {}): Beats =>
  [0, 1, 2, 3].map((fret) => ({
    string: 1,
    fret,
    ...(tempos[fret] === undefined ? {} : { tempo: tempos[fret] }),
  }));

function song(version: Gp3To5Version, tracks: Beats[][], tempo = 103): Gp3To5Song {
  return {
    version,
    title: 'Tempo',
    tempo,
    ...(version.startsWith('5') ? { tempoName: 'Moderate' } : {}),
    tracks: tracks.map((bars, i) => ({
      name: `Guitar ${i + 1}`,
      program: 25,
      tuning: GUITAR,
      bars,
    })),
  };
}

function imported(bytes: Uint8Array) {
  const result = importScore(bytes, { documentId: DOCUMENT_ID });
  if (!result.ok) throw new Error(JSON.stringify([result.diagnostics, result.issues]));
  return result;
}

const tempos = (result: ReturnType<typeof imported>) =>
  result.document.masterBars.map((bar) => bar.tempoChanges ?? []);
const tempoNotes = (result: ReturnType<typeof imported>) =>
  result.diagnostics.filter((d) => d.feature === 'masterBar.tempoChanges');

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

describe.each(VERSIONS)('Guitar Pro %s', (version) => {
  const label = version.startsWith('5') ? { label: 'Moderate' } : {};

  it('imports: the header tempo is there once, with no import note about it', () => {
    const result = imported(
      writeGp3To5(
        song(version, [
          [four(), four()],
          [four(), four()],
        ]),
      ),
    );
    expect(result.document.meta.title).toBe('Tempo');
    expect(result.document.tracks.map((track) => track.name)).toEqual(['Guitar 1', 'Guitar 2']);
    expect(tempos(result)).toEqual([[{ position: [0, 1], bpm: 103, ...label }], []]);
    expect(tempoNotes(result)).toEqual([]);
    const notes = result.document.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats.map((beat) => {
      const { string, fret } = beat.notes[0] ?? {};
      return { string, fret };
    });
    expect(notes).toEqual([0, 1, 2, 3].map((fret) => ({ string: 1, fret })));
  });

  it('a tempo change on the first beat replaces the header tempo and is reported', () => {
    const result = imported(writeGp3To5(song(version, [[four({ 0: 120 })]])));
    expect(tempos(result)).toEqual([[{ position: [0, 1], bpm: 120 }]]);
    expect(tempoNotes(result)).toMatchObject([
      {
        code: 'approximated',
        severity: 'warning',
        aspect: 'playback',
        detail: 'Several tempo changes at one position (103, 120 bpm); 120 bpm is kept',
      },
    ]);
  });

  it('a tempo change inside bar 1 comes after the header tempo', () => {
    const result = imported(writeGp3To5(song(version, [[four({ 2: 120 })]])));
    expect(tempos(result)).toEqual([
      [
        { position: [0, 1], bpm: 103, ...label },
        { position: [1, 2], bpm: 120 },
      ],
    ]);
    expect(tempoNotes(result)).toEqual([]);
  });

  it('tempo changes of two tracks in one bar are put in order', () => {
    const result = imported(
      writeGp3To5(
        song(version, [
          [four(), four({ 3: 90 })],
          [four(), four({ 1: 80 })],
        ]),
      ),
    );
    expect(tempos(result)[1]).toEqual([
      { position: [1, 4], bpm: 80 },
      { position: [3, 4], bpm: 90 },
    ]);
  });

  it('different tempos of two tracks at one position: the last read is kept and reported', () => {
    const result = imported(
      writeGp3To5(
        song(version, [
          [four(), four({ 1: 80 })],
          [four(), four({ 1: 90 })],
        ]),
      ),
    );
    expect(tempos(result)[1]).toEqual([{ position: [1, 4], bpm: 90 }]);
    expect(tempoNotes(result).map((d) => d.detail)).toEqual([
      'Several tempo changes at one position (80, 90 bpm); 90 bpm is kept',
    ]);
  });

  it('the tempo returns to the header tempo in a later bar', () => {
    const result = imported(writeGp3To5(song(version, [[four({ 1: 140 }), four({ 0: 103 })]])));
    expect(tempos(result)[1]).toEqual([{ position: [0, 1], bpm: 103 }]);
  });

  // Known limitation, not wanted behaviour: alphaTab 1.9.0 compares tempo changes of a bar before it
  // sets their positions, drops a value the bar already has, and removes the changes from the beats,
  // so the imported score holds no trace of it to restore or report. If this fails after an alphaTab
  // upgrade, the limitation is gone: update MUSIC_ENGINE.md §4.2 and COVERAGE.md.
  it('LIMITATION: a return to a tempo the same bar already has is lost without a note', () => {
    const result = imported(writeGp3To5(song(version, [[four(), four({ 0: 80, 1: 90, 2: 80 })]])));
    expect(tempos(result)[1]).toEqual([
      { position: [0, 1], bpm: 80 },
      { position: [1, 4], bpm: 90 },
    ]);
    expect(tempoNotes(result)).toEqual([]);
  });

  it.each([19, 401])('a header tempo of %i bpm (outside 20–400) refuses the file', (tempo) => {
    const result = importScore(writeGp3To5(song(version, [[four()]], tempo)), {
      documentId: DOCUMENT_ID,
    });
    expect(result).toMatchObject({
      ok: false,
      issues: [{ path: ['masterBars', 0, 'tempoChanges', 0, 'bpm'] }],
    });
  });

  it('a tempo change of 0 bpm refuses the file', () => {
    const result = importScore(writeGp3To5(song(version, [[four(), four({ 0: 0 })]])), {
      documentId: DOCUMENT_ID,
    });
    expect(result).toMatchObject({
      ok: false,
      issues: [{ path: ['masterBars', 1, 'tempoChanges', 0, 'bpm'] }],
    });
  });

  it('a header tempo of 0 bpm becomes the alphaTab default of 120 bpm', () => {
    const result = imported(writeGp3To5(song(version, [[four()]], 0)));
    expect(tempos(result)[0]).toMatchObject([{ position: [0, 1], bpm: 120 }]);
  });

  it('a file cut off in the middle is refused as unreadable', () => {
    const bytes = writeGp3To5(song(version, [[four(), four()]]));
    const result = importScore(bytes.slice(0, bytes.length - 20), { documentId: DOCUMENT_ID });
    expect(result).toMatchObject({ ok: false, diagnostics: [{ code: 'load-failed' }] });
  });
});

describe('committed Guitar Pro 3–5 fixtures', () => {
  it.each(gp3To5Fixtures())('$file is what the writer gives', ({ file, bytes }) => {
    expect(new Uint8Array(readFileSync(path.join(GUITAR_PRO_FIXTURES, file)))).toEqual(bytes);
  });

  it.each(gp3To5Fixtures())('$file imports, plays and exports', ({ file }) => {
    const { document } = imported(
      new Uint8Array(readFileSync(path.join(GUITAR_PRO_FIXTURES, file))),
    );
    expect(document.tracks.map((track) => track.name)).toEqual(['Guitar', 'Bass']);
    expect(document.masterBars.map((bar) => bar.tempoChanges?.map((t) => t.bpm))).toEqual([
      [100],
      undefined,
      [140],
      undefined,
    ]);
    const events = buildNoteEvents(document);
    expect(events.ok && events.events.length).toBe(32);
    expect(exportGp7(document).ok).toBe(true);
  });
});
