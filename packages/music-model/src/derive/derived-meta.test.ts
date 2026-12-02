// DerivedMeta without durationMs (API.md §5; ADR-0002 A35).
import { describe, expect, it } from 'vitest';
import band from '../../fixtures/v1/band-repeats.mhd.json' with { type: 'json' };
import guitar from '../../fixtures/v1/guitar-basic.mhd.json' with { type: 'json' };
import piano from '../../fixtures/v1/piano-grand-staff.mhd.json' with { type: 'json' };
import {
  bar,
  beat,
  deepFreeze,
  documentWith,
  guitarStaff,
  minimalDocument,
  note,
  pitchStaff,
  rest,
  testId,
  track,
} from '../test-support/builders.js';
import type { MhdDocument } from '../schema/document.js';
import { validateDocument } from '../validate/validate-document.js';
import { deriveMeta, keySignatureName, noteName, type DerivedMeta } from './derived-meta.js';

function meta(doc: MhdDocument): DerivedMeta {
  const result = deriveMeta(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.meta;
}

const fixture = (source: unknown) => JSON.parse(JSON.stringify(source)) as MhdDocument;

describe('deriveMeta: summary', () => {
  it('a minimal document (one bar, one track)', () => {
    expect(meta(minimalDocument())).toEqual({
      summary: {
        bars: 1,
        durationMs: 2000, // one 4/4 bar at 120 bpm
        tempo: 120,
        timeSignature: '4/4',
        keySignature: 'C major',
        trackCount: 1,
      },
      tracks: [
        {
          position: 0,
          name: 'guitar',
          instrumentFamily: 'guitar',
          midiProgram: 25,
          hasTab: true,
          hasNotation: true,
          stringCount: 6,
          tuning: 'E2 A2 D3 G3 B3 E4',
        },
      ],
    });
  });

  it('a track whose bar is only a rest (no notes at all)', () => {
    const doc = documentWith([track('piano', [pitchStaff([bar([rest(1)])])])]);
    expect(meta(doc).summary).toMatchObject({ bars: 1, trackCount: 1 });
    expect(meta(doc).tracks[0]).toMatchObject({ stringCount: null, tuning: null, hasTab: false });
  });

  it('takes tempo, time signature and key from bar 0, not from later changes', () => {
    const doc = minimalDocument();
    const first = doc.masterBars[0];
    if (!first) throw new Error('setup');
    first.timeSignature = { numerator: 6, denominator: 8 };
    first.keySignature = { fifths: -3, mode: 'minor' };
    first.tempoChanges = [
      { position: [0, 1], bpm: 96 },
      { position: [1, 2], bpm: 140 },
    ];
    doc.tracks[0] = track('guitar', [
      guitarStaff([
        bar([beat(2, [note({ string: 1, fret: 0 })], { duration: { value: 2, dots: 1 } })]),
      ]),
    ]);
    doc.masterBars.push({
      id: testId(),
      timeSignature: { numerator: 3, denominator: 4 },
      keySignature: { fifths: 2, mode: 'major' },
      tempoChanges: [{ position: [0, 1], bpm: 180 }],
    });
    doc.tracks[0]?.staves[0]?.bars.push(
      bar([beat(2, [note({ string: 1, fret: 0 })], { duration: { value: 2, dots: 1 } })]),
    );
    // 6/8 = 2880 ticks: 1440 at 96 bpm (937.5 ms), 1440 at 140 bpm; then 3/4 at 180 bpm (1000 ms).
    expect(meta(doc).summary.durationMs).toBeCloseTo(
      937.5 + (1440 * 60_000) / (140 * 960) + 1000,
      9,
    );
    expect(meta(doc).summary).toEqual({
      bars: 2,
      durationMs: expect.any(Number),
      tempo: 96,
      timeSignature: '6/8',
      keySignature: 'C minor',
      trackCount: 1,
    });
  });

  it('the canonical fixtures', () => {
    expect(meta(fixture(guitar)).summary).toMatchObject({ trackCount: 1 });
    expect(meta(fixture(piano)).tracks[0]).toMatchObject({
      instrumentFamily: 'piano',
      hasNotation: true,
      hasTab: false,
      stringCount: null,
      tuning: null,
    });
    const bandMeta = meta(fixture(band));
    expect(bandMeta.summary.trackCount).toBe(bandMeta.tracks.length);
    expect(bandMeta.tracks.map((t) => t.position)).toEqual(bandMeta.tracks.map((_, i) => i));
    expect(bandMeta.tracks.some((t) => t.instrumentFamily === 'drums')).toBe(true);
  });
});

describe('deriveMeta: tracks', () => {
  it('several tracks in document order with 0-based positions', () => {
    const doc = documentWith([
      track('guitar', [guitarStaff([bar([rest()])])]),
      track(
        'drums',
        [
          pitchStaff([bar([rest()])], {
            display: { standard: false, tab: true, slash: false, numbered: false },
          }),
        ],
        true,
      ),
      track('synth', [
        pitchStaff([bar([rest()])], {
          display: { standard: false, tab: false, slash: true, numbered: false },
        }),
      ]),
    ]);
    const tracks = meta(doc).tracks;
    expect(tracks.map((t) => [t.position, t.instrumentFamily, t.hasTab, t.hasNotation])).toEqual([
      [0, 'guitar', true, true],
      [1, 'drums', true, false],
      [2, 'synth', false, false],
    ]);
  });

  it('flags are true when any staff shows the view; tuning comes from the first stringed staff', () => {
    const tab = guitarStaff([bar([rest()])]);
    tab.display = { standard: false, tab: true, slash: false, numbered: false };
    const drop = guitarStaff([bar([rest()])]);
    if (drop.stringed) drop.stringed.tuning = [64, 59, 55, 50, 45, 38, 33];
    drop.display = { standard: true, tab: false, slash: false, numbered: false };
    const doc = documentWith([track('guitar', [pitchStaff([bar([rest()])]), tab, drop])]);
    expect(meta(doc).tracks[0]).toMatchObject({
      hasTab: true,
      hasNotation: true,
      stringCount: 6,
      tuning: 'E2 A2 D3 G3 B3 E4',
    });
  });

  it('keeps an MHD instrument family the DATABASE.md list does not have', () => {
    const doc = documentWith([track('woodwinds', [pitchStaff([bar([rest()])])])]);
    expect(meta(doc).tracks[0]?.instrumentFamily).toBe('woodwinds');
  });
});

describe('deriveMeta: purity and validation', () => {
  it('does not change the document and gives the same result twice', () => {
    const doc = deepFreeze(fixture(band));
    expect(meta(doc)).toEqual(meta(doc));
  });

  it('an invalid document gives its validation issues and no metadata', () => {
    const doc = minimalDocument();
    const first = doc.masterBars[0];
    if (!first) throw new Error('setup');
    delete first.tempoChanges;
    const result = deriveMeta(doc);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues.some((issue) => issue.severity === 'error')).toBe(true);
  });

  it('warnings do not stop it', () => {
    const doc = documentWith([
      track('guitar', [guitarStaff([bar([beat(2, [note({ string: 1, fret: 0 })])])])]),
    ]);
    const issues = validateDocument(doc).issues;
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.severity === 'warning')).toBe(true); // an incomplete bar
    expect(deriveMeta(doc).ok).toBe(true);
  });
});

describe('noteName and keySignatureName', () => {
  it('note names with sharps, C4 = 60', () => {
    expect([0, 21, 40, 60, 61, 70, 127].map(noteName)).toEqual([
      'C-1',
      'A0',
      'E2',
      'C4',
      'C#4',
      'A#4',
      'G9',
    ]);
  });

  it('every key from 7 flats to 7 sharps', () => {
    const majors = [];
    const minors = [];
    for (let fifths = -7; fifths <= 7; fifths++) {
      majors.push(keySignatureName({ fifths, mode: 'major' }));
      minors.push(keySignatureName({ fifths, mode: 'minor' }));
    }
    expect(majors.join(',')).toBe(
      'Cb major,Gb major,Db major,Ab major,Eb major,Bb major,F major,C major,G major,D major,A major,E major,B major,F# major,C# major',
    );
    expect(minors.join(',')).toBe(
      'Ab minor,Eb minor,Bb minor,F minor,C minor,G minor,D minor,A minor,E minor,B minor,F# minor,C# minor,G# minor,D# minor,A# minor',
    );
  });
});
