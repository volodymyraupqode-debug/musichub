// Independent intent of each S4 fixture under the current MHD v1 rules (A20–A23, A26). Written
// from the fixture specifications (fixtures/import/SOURCES.md and the files' header comments), not
// from importer output. Known alphaTab limitations (K8) and the NBSP rule (K9) are asserted as such.
import type { Beat, MhdDocument, Note } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_ID, fixtureBytes, sequentialIds } from '../test-support/fixtures.js';
import { importScore } from './index.js';

type Step = NonNullable<Note['spelling']>['step'];
const SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Sounding pitch and spelling of a spelled note (C4 = 60). */
function p(name: `${Step}${'' | '#' | 'b'}${number}`): Partial<Note> {
  const match = /^([A-G])(#|b)?(-?\d+)$/.exec(name);
  if (!match) throw new Error(name);
  const step = match[1] as Step;
  const alter = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = Number(match[3]);
  return { pitch: 12 * (octave + 1) + SEMITONES[step] + alter, spelling: { step, alter } };
}

const d = (value: Beat['duration']['value'], dots: 0 | 1 = 0) => ({ value, dots });
const beat = (duration: Beat['duration'], notes: Partial<Note>[], extra: Partial<Beat> = {}) => ({
  duration,
  rest: false,
  notes,
  ...extra,
});
const rest = (duration: Beat['duration']) => ({ duration, rest: true, notes: [] });

function load(file: string): MhdDocument {
  const result = importScore(fixtureBytes(file), {
    documentId: DOCUMENT_ID,
    generateId: sequentialIds(),
  });
  if (!result.ok) throw new Error(`${file} did not import: ${JSON.stringify(result.diagnostics)}`);
  return result.document;
}

/** Beats of one voice of one staff, bar by bar. */
function voiceBeats(doc: MhdDocument, track = 0, staff = 0, voice = 0): unknown[][] {
  return (doc.tracks[track]?.staves[staff]?.bars ?? []).map(
    (bar) => bar.voices[voice]?.beats ?? [],
  );
}

const FIRST = {
  timeSignature: { numerator: 4, denominator: 4 },
  keySignature: { fifths: 0, mode: 'major' },
  tempoChanges: [{ position: [0, 1], bpm: 120 }],
};

const NOTES_AND_RESTS = [
  [beat(d(4), [p('C4')]), beat(d(4), [p('D4')]), beat(d(2), [p('E4')])],
  [
    beat(d(8), [p('F4')]),
    beat(d(8), [p('G4')]),
    beat(d(4, 1), [p('A4')]),
    rest(d(4)),
    beat(d(16), [p('B4')]),
    beat(d(16), [p('C5')]),
  ],
  [rest(d(1))],
  [beat(d(1), [p('C5')])],
];

describe('S4 fixture intent under MHD v1', () => {
  it.each(['mx01-notes-rests.musicxml', 'mx14-compressed.mxl'])(
    '%s: notes and rests, whole to 16th',
    (file) => {
      const doc = load(file);
      expect(doc.masterBars).toMatchObject([FIRST, {}, {}, {}]);
      expect(doc.tracks[0]).toMatchObject({
        name: 'Piano',
        instrument: { family: 'piano', midiProgram: 0, percussion: false },
      });
      expect(voiceBeats(doc)).toMatchObject(NOTES_AND_RESTS);
    },
  );

  it('mx02: meter and key changes, sharp and flat spellings', () => {
    const doc = load('mx02-meter-key.musicxml');
    expect(doc.masterBars).toMatchObject([
      { ...FIRST, keySignature: { fifths: 1, mode: 'major' } },
      {
        timeSignature: { numerator: 3, denominator: 4 },
        keySignature: { fifths: -1, mode: 'major' },
      },
      {
        timeSignature: { numerator: 6, denominator: 8 },
        keySignature: { fifths: 0, mode: 'minor' },
      },
      {},
    ]);
    expect(doc.masterBars[3]).not.toHaveProperty('timeSignature');
    expect(voiceBeats(doc)).toMatchObject([
      [beat(d(4), [p('G4')]), beat(d(4), [p('F#4')]), beat(d(4), [p('E4')]), beat(d(4), [p('D4')])],
      [beat(d(4), [p('F4')]), beat(d(4), [p('Bb4')]), beat(d(4), [p('A4')])],
      [
        beat(d(4, 1), [p('A4')]),
        beat(d(8), [p('C5')]),
        beat(d(8), [p('E5')]),
        beat(d(8), [p('G#4')]),
      ],
      [beat(d(2, 1), [p('A4')])],
    ]);
  });

  it('mx03: ties across and within a bar, eighth and quarter triplets', () => {
    const triplet = (value: 4 | 8) => ({
      value,
      dots: 0 as const,
      tuplet: { actual: 3, normal: 2 },
    });
    expect(voiceBeats(load('mx03-ties-tuplets.musicxml'))).toMatchObject([
      [beat(d(2), [p('C4')]), beat(d(2), [p('E4')])],
      [
        beat(d(4), [{ ...p('E4'), tiedFromPrevious: true }]),
        beat(triplet(8), [p('G4')]),
        beat(triplet(8), [p('A4')]),
        beat(triplet(8), [p('B4')]),
        beat(d(2), [p('C5')]),
      ],
      [
        beat(d(4), [p('D5')]),
        beat(d(4), [{ ...p('D5'), tiedFromPrevious: true }]),
        beat(triplet(4), [p('E5')]),
        beat(triplet(4), [p('F5')]),
        beat(triplet(4), [p('G5')]),
      ],
      [beat(d(1), [p('C5')])],
    ]);
  });

  it('mx04: grand staff with two voices on the upper staff', () => {
    const doc = load('mx04-voices-staves.musicxml');
    expect(doc.tracks).toHaveLength(1);
    expect(doc.tracks[0]?.staves).toHaveLength(2);
    expect(voiceBeats(doc, 0, 0, 0)).toMatchObject([
      [beat(d(2), [p('E5')]), beat(d(2), [p('D5')])],
      [beat(d(1), [p('C5')])],
    ]);
    expect(voiceBeats(doc, 0, 0, 1)[0]).toMatchObject([
      beat(d(4), [p('C5')]),
      beat(d(4), [p('B4')]),
      beat(d(2), [p('A4')]),
    ]);
    expect(doc.tracks[0]?.staves[1]?.bars[0]?.clef).toBe('F4');
    expect(voiceBeats(doc, 0, 1, 0)).toMatchObject([
      [beat(d(1), [p('C3')])],
      [beat(d(2), [p('C3')]), beat(d(2), [p('G2')])],
    ]);
  });

  it('mx05: tempo change in the middle of a bar; dynamics p, mf, ff', () => {
    const doc = load('mx05-tempo-dynamics.musicxml');
    expect(doc.masterBars).toMatchObject([
      { ...FIRST, tempoChanges: [{ position: [0, 1], bpm: 90 }] },
      { tempoChanges: [{ position: [1, 2], bpm: 120 }] },
      {},
    ]);
    expect(voiceBeats(doc)).toMatchObject([
      [
        beat(d(4), [p('C4')], { dynamic: 'p' }),
        beat(d(4), [p('D4')]),
        beat(d(4), [p('E4')]),
        beat(d(4), [p('F4')]),
      ],
      [beat(d(2), [p('G4')]), beat(d(2), [p('A4')], { dynamic: 'mf' })],
      [beat(d(1), [p('B4')], { dynamic: 'ff' })],
    ]);
    // Marks only where the dynamic changes (A23).
    const marks = voiceBeats(doc)
      .flat()
      .filter((b) => (b as Beat).dynamic !== undefined);
    expect(marks).toHaveLength(3);
  });

  it('mx06: staccato, accent, strong accent, tenuto (A20) and a fermata', () => {
    const doc = load('mx06-articulations.musicxml');
    expect(doc.masterBars).toMatchObject([FIRST, { fermatas: [{ position: [0, 1] }] }]);
    expect(doc.masterBars[1]?.fermatas?.[0]).not.toHaveProperty('type');
    expect(voiceBeats(doc)).toMatchObject([
      [
        beat(d(4), [{ ...p('C5'), effects: { staccato: true } }]),
        beat(d(4), [{ ...p('D5'), effects: { accent: 'normal' } }]),
        beat(d(4), [{ ...p('E5'), effects: { accent: 'heavy' } }]),
        beat(d(4), [{ ...p('F5'), effects: { tenuto: true } }]),
      ],
      [beat(d(1), [p('G5')])],
    ]);
  });

  it('mx07: repeat with endings, segno, To Coda, coda; D.S. al Coda arrives as Dal Segno (K8)', () => {
    const doc = load('mx07-repeats-navigation.musicxml');
    expect(doc.masterBars).toMatchObject([
      { ...FIRST, repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [2] },
      { direction: 'segno' },
      { direction: 'toCoda' },
      // Intent is dalSegnoAlCoda; alphaTab 1.9.0 loads it as JumpDalSegno (documented limitation).
      { direction: 'dalSegno' },
      { direction: 'coda' },
    ]);
    expect(voiceBeats(doc)).toMatchObject(
      ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4'].map((name) => [beat(d(1), [p(name as 'C4')])]),
    );
  });

  it('mx08: guitar TAB staff, string and fret, five-note chord; U+00A0 kept (K9)', () => {
    const doc = load('mx08-guitar-tab.musicxml');
    const track = doc.tracks[0];
    expect(track?.name).toBe('Acoustic Guitar');
    expect(track?.instrument).toEqual({ family: 'guitar', midiProgram: 25, percussion: false });
    expect(track?.staves[0]).toMatchObject({
      display: { standard: false, tab: true, slash: false, numbered: false },
      stringed: { tuning: [64, 59, 55, 50, 45, 40], capo: 0, fretCount: 24 },
    });
    const s = (string: number, fret: number) => ({ string, fret });
    expect(voiceBeats(doc)).toMatchObject([
      [beat(d(4), [s(6, 3)]), beat(d(4), [s(5, 3)]), beat(d(4), [s(4, 2)]), beat(d(4), [s(3, 0)])],
      [beat(d(1), [s(5, 3), s(4, 2), s(3, 0), s(2, 1), s(1, 0)])],
    ]);
    for (const note of voiceBeats(doc)
      .flat()
      .flatMap((b) => (b as Beat).notes)) {
      expect(note).not.toHaveProperty('pitch');
    }
  });

  it('mx09: two parts with their programs, families and clefs', () => {
    const doc = load('mx09-multiple-parts.musicxml');
    expect(doc.tracks).toMatchObject([
      { name: 'Flute', instrument: { family: 'woodwinds', midiProgram: 73, percussion: false } },
      { name: 'Cello', instrument: { family: 'strings', midiProgram: 42, percussion: false } },
    ]);
    expect(voiceBeats(doc, 0)).toMatchObject([[beat(d(1), [p('C5')])]]);
    expect(voiceBeats(doc, 1)).toMatchObject([[beat(d(1), [p('C3')])]]);
    expect(doc.tracks[1]?.staves[0]?.bars[0]?.clef).toBe('F4');
  });

  it('mx10: grace notes; an unslashed steal-time-previous grace arrives on the beat (K8)', () => {
    expect(voiceBeats(load('mx10-grace-notes.musicxml'))).toMatchObject([
      [
        beat(d(8), [p('D5')], { grace: 'beforeBeat' }),
        beat(d(4), [p('C5')]),
        beat(d(8), [p('E5')], { grace: 'onBeat' }),
        beat(d(4), [p('D5')]),
        // Intent is beforeBeat (steal-time-previous); alphaTab 1.9.0 does not read steal-time.
        beat(d(8), [p('F5')], { grace: 'onBeat' }),
        beat(d(2), [p('E5')]),
      ],
    ]);
  });

  it('mx11: unpitched percussion as GM keys 36, 38, 42', () => {
    const doc = load('mx11-percussion.musicxml');
    expect(doc.tracks[0]).toMatchObject({
      name: 'Drums',
      instrument: { family: 'drums', percussion: true },
    });
    const k = (pitch: number) => ({ pitch });
    expect(voiceBeats(doc)).toMatchObject([
      [
        beat(d(4), [k(36), k(42)]),
        beat(d(4), [k(38)]),
        beat(d(4), [k(36), k(42)]),
        beat(d(4), [k(38)]),
      ],
    ]);
    for (const note of voiceBeats(doc)
      .flat()
      .flatMap((b) => (b as Beat).notes)) {
      expect(note).not.toHaveProperty('drumTechnique');
      expect(note).not.toHaveProperty('spelling');
    }
  });

  it('mx12: B♭ clarinet, written D major = concert C major, sounding C5 D5 E5 (A22, K3)', () => {
    const doc = load('mx12-transposing.musicxml');
    expect(doc.masterBars[0]?.keySignature).toEqual({ fifths: 0, mode: 'major' });
    expect(doc.tracks[0]).toMatchObject({
      name: 'Clarinet in Bb',
      instrument: { family: 'woodwinds', midiProgram: 71 },
      staves: [{ transpositionPitch: -2 }],
    });
    expect(voiceBeats(doc)).toMatchObject([
      [beat(d(4), [p('C5')]), beat(d(4), [p('D5')]), beat(d(2), [p('E5')])],
    ]);
  });

  it('mx13: one lyric per note and a slur from the second to the third note (A21)', () => {
    const doc = load('mx13-lyrics-slur.musicxml');
    expect(doc.tracks[0]?.instrument.family).toBe('vocals');
    const beats = voiceBeats(doc)[0] as Beat[];
    expect(beats).toMatchObject([
      beat(d(4), [p('C4')], { lyrics: ['la'] }),
      beat(d(4), [p('D4')], { lyrics: ['li'] }),
      beat(d(2), [p('E4')], { lyrics: ['lo'] }),
    ]);
    expect(doc.tracks[0]?.slurs).toEqual([
      { id: expect.any(String), from: beats[1]?.notes[0]?.id, to: beats[2]?.notes[0]?.id },
    ]);
  });
});
