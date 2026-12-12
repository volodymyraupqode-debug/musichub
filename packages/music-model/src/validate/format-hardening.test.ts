// MHD v1 format hardening (owner decisions M3–M15, 2026-12-12; MUSIC_ENGINE.md §3.3 invariants 9,
// 13 and 17–20; docs/audits/2026-12-12-mhd-v1-finalization-audit.md). Each rule is tested at its
// boundary, valid and invalid, with its issue code and path.
import { describe, expect, it } from 'vitest';
import { migrate } from '../migrations/index.js';
import type { MhdDocument, Note, Staff } from '../schema/document.js';
import {
  bar,
  beat,
  documentWith,
  guitarStaff,
  minimalDocument,
  note,
  pitchStaff,
  rest,
  testId,
  track,
} from '../test-support/builders.js';
import { ISSUE_CODES } from './issues.js';
import { validateDocument } from './validate-document.js';

const codes = (doc: unknown) => validateDocument(doc).issues.map((issue) => issue.code);
const errors = (doc: unknown) =>
  validateDocument(doc)
    .issues.filter((issue) => issue.severity === 'error')
    .map((issue) => ({ code: issue.code, path: issue.path.join('.') }));
const expectValid = (doc: unknown) =>
  expect(validateDocument(doc)).toMatchObject({ valid: true, issues: [] });

/** One whole note of `fields` on a staff without strings. */
const pitchedDocument = (fields: Omit<Note, 'id'>, family: 'piano' | 'woodwinds' = 'piano') =>
  documentWith([track(family, [pitchStaff([bar([beat(1, [note(fields)])])])])]);

/** One whole note of `fields` on a guitar staff with `stringed`. */
const stringedDocument = (fields: Omit<Note, 'id'>, stringed?: Staff['stringed']) => {
  const staff = guitarStaff([bar([beat(1, [note(fields)])])]);
  if (stringed) staff.stringed = stringed;
  return documentWith([track('guitar', [staff])]);
};

/** One whole drum note on a percussion track. */
const drumDocument = (fields: Omit<Note, 'id'>, staff: Partial<Staff> = {}) =>
  documentWith([
    track('drums', [pitchStaff([bar([beat(1, [note(fields)])])], { ...staff })], true),
  ]);

describe('M4 / invariant 18: a spelling spells its pitch', () => {
  it.each([
    ['C for 60', 60, 'C', 0],
    ['B♯ for 60', 60, 'B', 1],
    ['D𝄫 for 60', 60, 'D', -2],
    ['B♭ for 70', 70, 'B', -1],
    ['A♯ for 70', 70, 'A', 1],
    ['C𝄪 for 62', 62, 'C', 2],
    ['C for 0 (lowest MIDI key)', 0, 'C', 0],
    ['G for 127 (highest MIDI key)', 127, 'G', 0],
  ] as const)('accepts %s', (_name, pitch, step, alter) => {
    expectValid(pitchedDocument({ pitch, spelling: { step, alter } }));
  });

  it.each([
    ['D for 60', 60, 'D', 0, 'D'],
    ['C♯ for 60', 60, 'C', 1, 'C♯'],
    ['B♭ for 71', 71, 'B', -1, 'B♭'],
    ['E𝄪 for 64', 64, 'E', 2, 'E♯♯'],
  ] as const)('rejects %s with its path', (_name, pitch, step, alter, spelled) => {
    const result = validateDocument(pitchedDocument({ pitch, spelling: { step, alter } }));
    expect(result.valid).toBe(false);
    expect(result.issues).toEqual([
      {
        code: ISSUE_CODES.spellingPitchMismatch,
        path: [
          'tracks',
          0,
          'staves',
          0,
          'bars',
          0,
          'voices',
          0,
          'beats',
          0,
          'notes',
          0,
          'spelling',
        ],
        message: `Spelling ${spelled} does not spell MIDI pitch ${pitch}`,
        severity: 'error',
      },
    ]);
  });

  it('checks a stringed note against the pitch derived from string, fret, tuning and capo', () => {
    // String 1 (E4 = 64), capo 2, fret 1: sounding 67 (G).
    const stringed = { tuning: [64, 59, 55, 50, 45, 40], capo: 2, fretCount: 24 };
    expectValid(
      stringedDocument({ string: 1, fret: 1, spelling: { step: 'G', alter: 0 } }, stringed),
    );
    expectValid(
      stringedDocument({ string: 1, fret: 1, spelling: { step: 'F', alter: 2 } }, stringed),
    );
    expect(
      codes(stringedDocument({ string: 1, fret: 1, spelling: { step: 'F', alter: 0 } }, stringed)),
    ).toEqual([ISSUE_CODES.spellingPitchMismatch]);
  });

  it('checks a percussion note against its General MIDI key', () => {
    expectValid(drumDocument({ pitch: 38, spelling: { step: 'D', alter: 0 } }));
    expect(codes(drumDocument({ pitch: 38, spelling: { step: 'E', alter: 0 } }))).toEqual([
      ISSUE_CODES.spellingPitchMismatch,
    ]);
  });

  it('leaves a note without a determinable pitch to the pitch-authority rules', () => {
    const doc = pitchedDocument({ spelling: { step: 'C', alter: 0 } });
    expect(codes(doc)).toEqual([ISSUE_CODES.notePitchMissing]);
  });
});

describe('M6 / invariant 17: sounding pitch within MIDI 0–127', () => {
  const tuningFrom = (top: number) => [top, top - 5, top - 9, top - 14, top - 19, top - 24];

  it('accepts the boundaries: open string 0 at fret 0, and 127 exactly', () => {
    expectValid(
      stringedDocument(
        { string: 6, fret: 0 },
        { tuning: [24, 19, 14, 10, 5, 0], capo: 0, fretCount: 24 },
      ),
    );
    expectValid(
      stringedDocument({ string: 1, fret: 0 }, { tuning: tuningFrom(127), capo: 0, fretCount: 24 }),
    );
    expectValid(
      stringedDocument({ string: 1, fret: 3 }, { tuning: tuningFrom(124), capo: 0, fretCount: 24 }),
    );
  });

  it('rejects a fretted pitch above 127, counting the capo', () => {
    expect(
      errors(
        stringedDocument(
          { string: 1, fret: 1 },
          { tuning: tuningFrom(127), capo: 0, fretCount: 24 },
        ),
      ),
    ).toEqual([
      {
        code: ISSUE_CODES.soundingPitchOutOfRange,
        path: 'tracks.0.staves.0.bars.0.voices.0.beats.0.notes.0.fret',
      },
    ]);
    // 120 + capo 5 + fret 3 = 128.
    expect(
      codes(
        stringedDocument(
          { string: 1, fret: 3 },
          { tuning: tuningFrom(120), capo: 5, fretCount: 24 },
        ),
      ),
    ).toEqual([ISSUE_CODES.soundingPitchOutOfRange]);
  });

  it('rejects a trill whose fret sounds above 127; a note at 127 with a lower trill is valid', () => {
    const stringed = { tuning: tuningFrom(120), capo: 0, fretCount: 24 };
    expect(
      errors(
        stringedDocument(
          { string: 1, fret: 5, effects: { trill: { fret: 8, speed: 16 } } },
          stringed,
        ),
      ),
    ).toEqual([
      {
        code: ISSUE_CODES.soundingPitchOutOfRange,
        path: 'tracks.0.staves.0.bars.0.voices.0.beats.0.notes.0.effects.trill.fret',
      },
    ]);
    expectValid(
      stringedDocument(
        { string: 1, fret: 7, effects: { trill: { fret: 5, speed: 16 } } },
        stringed,
      ),
    );
  });

  it('does not check harmonics (their sounding pitch depends on a node table MHD does not define)', () => {
    const stringed = { tuning: tuningFrom(100), capo: 0, fretCount: 24 };
    expectValid(
      stringedDocument(
        { string: 1, fret: 12, effects: { harmonic: { type: 'natural' } } },
        stringed,
      ),
    );
  });
});

describe('M7: string n is the n-th tablature line from the top (re-entrant tunings)', () => {
  // Ukulele (re-entrant): A4 E4 C4 G4. String 4 (bottom line) sounds higher than string 3.
  const ukulele = { tuning: [69, 64, 60, 67], capo: 0, fretCount: 18 };

  it('accepts a tuning that is not ordered by pitch, and derives each string from its own entry', () => {
    expectValid(
      stringedDocument({ string: 4, fret: 0, spelling: { step: 'G', alter: 0 } }, ukulele),
    );
    expectValid(
      stringedDocument({ string: 3, fret: 0, spelling: { step: 'C', alter: 0 } }, ukulele),
    );
    expect(
      codes(stringedDocument({ string: 4, fret: 0, spelling: { step: 'C', alter: 0 } }, ukulele)),
    ).toEqual([ISSUE_CODES.spellingPitchMismatch]);
  });
});

describe('M6 / invariant 13: instrument and staff consistency', () => {
  it('rejects strings and a transposition on a percussion staff (also a transposition of 0)', () => {
    const stringed = { tuning: [64, 59, 55, 50], capo: 0, fretCount: 24 };
    expect(errors(drumDocument({ pitch: 38 }, { stringed }))).toEqual([
      { code: ISSUE_CODES.percussionStaffStringed, path: 'tracks.0.staves.0.stringed' },
    ]);
    expect(errors(drumDocument({ pitch: 38 }, { transpositionPitch: -12 }))).toEqual([
      { code: ISSUE_CODES.percussionStaffTransposed, path: 'tracks.0.staves.0.transpositionPitch' },
    ]);
    expect(codes(drumDocument({ pitch: 38 }, { transpositionPitch: 0 }))).toEqual([
      ISSUE_CODES.percussionStaffTransposed,
    ]);
  });

  it('allows tablature on stringed and percussion staves, rejects it on other staves', () => {
    expectValid(minimalDocument()); // guitar: notation + tab
    expectValid(
      drumDocument(
        { pitch: 38 },
        { display: { standard: false, tab: true, slash: false, numbered: false } },
      ),
    );
    const piano = pitchedDocument({ pitch: 60 });
    const staff = piano.tracks[0]?.staves[0];
    if (staff) staff.display.tab = true;
    expect(errors(piano)).toEqual([
      { code: ISSUE_CODES.tabWithoutStrings, path: 'tracks.0.staves.0.display.tab' },
    ]);
  });

  it('allows a staff with every display option off (owner modification of M6)', () => {
    const doc = pitchedDocument({ pitch: 60 });
    const staff = doc.tracks[0]?.staves[0];
    if (staff) staff.display = { standard: false, tab: false, slash: false, numbered: false };
    expectValid(doc);
  });

  it('allows a non-drums family on a percussion track (no new restriction)', () => {
    const doc = drumDocument({ pitch: 38 });
    const first = doc.tracks[0];
    if (first) first.instrument.family = 'woodwinds';
    expectValid(doc);
  });
});

describe('M8 / invariant 9: an ending bar cannot open the next repeat', () => {
  const withBars = (bars: MhdDocument['masterBars']) => {
    const doc = documentWith(
      [track('piano', [pitchStaff(bars.map(() => bar([rest()])))])],
      bars.length,
    );
    doc.masterBars = bars;
    return doc;
  };
  const first = () => ({
    id: testId(),
    timeSignature: { numerator: 4, denominator: 4 } as const,
    keySignature: { fifths: 0, mode: 'major' as const },
    tempoChanges: [{ position: [0, 1] as [number, number], bpm: 120 }],
  });

  it('rejects |: A |1. B :| |2. C |: … with the bar and a fix in the message', () => {
    const doc = withBars([
      { ...first(), repeatStart: true },
      { id: testId(), alternateEndings: [1], repeatEnd: { count: 2 } },
      { id: testId(), alternateEndings: [2], repeatStart: true },
      { id: testId(), repeatEnd: { count: 2 } },
      { id: testId() },
    ]);
    const result = validateDocument(doc);
    expect(result.valid).toBe(false);
    expect(result.issues).toEqual([
      {
        code: ISSUE_CODES.alternateEndingOpensRepeat,
        path: ['masterBars', 2, 'repeatStart'],
        message:
          'A bar with alternate endings cannot open the next repeat; start the next repeat in the following bar',
        severity: 'error',
      },
    ]);
  });

  it('accepts the next repeat starting in the bar after the ending', () => {
    expectValid(
      withBars([
        { ...first(), repeatStart: true },
        { id: testId(), alternateEndings: [1], repeatEnd: { count: 2 } },
        { id: testId(), alternateEndings: [2] },
        { id: testId(), repeatStart: true },
        { id: testId(), repeatEnd: { count: 2 } },
      ]),
    );
  });

  it('accepts a one-bar repeat with its own ending (it closes its repeat)', () => {
    expectValid(
      withBars([
        { ...first(), repeatStart: true, alternateEndings: [1], repeatEnd: { count: 2 } },
        { id: testId(), alternateEndings: [2] },
      ]),
    );
  });
});

describe('M15 / invariant 19: degenerate tuplets', () => {
  const tupletDocument = (actual: number, normal: number) => {
    const doc = pitchedDocument({ pitch: 60 });
    const first = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0];
    if (first) {
      // One tuplet rest; the voice length (an incomplete-voice warning at most) is not under test.
      first.beats = [
        {
          id: testId(),
          duration: { value: 2, dots: 0, tuplet: { actual, normal } },
          rest: true,
          notes: [],
        },
      ];
    }
    return doc;
  };

  it('accepts real tuplets (3:2, 2:3, 5:4)', () => {
    for (const [actual, normal] of [
      [3, 2],
      [2, 3],
      [5, 4],
    ] as const) {
      expect(codes(tupletDocument(actual, normal))).not.toContain(ISSUE_CODES.tupletDegenerate);
    }
  });

  it('rejects actual = normal (3:3, 2:2, 15:15)', () => {
    for (const n of [2, 3, 15]) {
      expect(errors(tupletDocument(n, n))).toContainEqual({
        code: ISSUE_CODES.tupletDegenerate,
        path: 'tracks.0.staves.0.bars.0.voices.0.beats.0.duration.tuplet',
      });
    }
  });

  it('checks a brush duration too', () => {
    const doc = pitchedDocument({ pitch: 60 });
    const first = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0];
    if (first) {
      first.effects = {
        brush: {
          direction: 'down',
          duration: { value: 16, dots: 0, tuplet: { actual: 2, normal: 2 } },
        },
      };
    }
    expect(errors(doc)).toEqual([
      {
        code: ISSUE_CODES.tupletDegenerate,
        path: 'tracks.0.staves.0.bars.0.voices.0.beats.0.effects.brush.duration.tuplet',
      },
    ]);
  });

  it('keeps grace rests valid', () => {
    const doc = pitchedDocument({ pitch: 60 });
    const voice = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0];
    voice?.beats.unshift({
      id: testId(),
      duration: { value: 8, dots: 0 },
      rest: true,
      notes: [],
      grace: 'beforeBeat',
    });
    expectValid(doc);
  });
});

describe('M5: triplet feel and clef stay in effect until changed; repeats are allowed', () => {
  const threeBars = () =>
    documentWith([track('piano', [pitchStaff([bar([rest()]), bar([rest()]), bar([rest()])])])], 3);

  it('accepts an identical repeated triplet feel and a change', () => {
    const doc = threeBars();
    const [first, second, third] = doc.masterBars;
    if (first && second && third) {
      first.tripletFeel = 'none';
      second.tripletFeel = '8th';
      third.tripletFeel = '8th';
    }
    expectValid(doc);
  });

  it('accepts an identical repeated clef and a change', () => {
    const doc = threeBars();
    const bars = doc.tracks[0]?.staves[0]?.bars ?? [];
    bars.forEach((item, index) => (item.clef = index === 2 ? 'F4' : 'G2'));
    expectValid(doc);
  });
});

describe('M3 / invariant 20: well-formed, non-blank text', () => {
  it('accepts valid Unicode edge cases: surrogate pairs, combining marks, no-break space, RTL', () => {
    const doc = minimalDocument();
    doc.meta.title = '🎸 Café́ — ״שיר״ x';
    doc.meta.notes = '𝄞 𝅘𝅥𝅮 \u{1F3B9}';
    const first = doc.tracks[0];
    if (first) first.name = '\u{1D11E}';
    expectValid(doc);
  });

  it('rejects a lone surrogate anywhere, with its path', () => {
    const doc = minimalDocument();
    doc.meta.title = 'A\uD800';
    doc.meta.artist = '\uDC00B';
    const firstBeat = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0];
    if (firstBeat) firstBeat.lyrics = ['ok', 'x\uDBFF'];
    doc.extensions = { 'acme.data': { nested: ['fine', '\uD83C'], '\uDE00key': 1 } };
    expect(errors(doc)).toEqual([
      { code: ISSUE_CODES.textNotWellFormed, path: 'meta.title' },
      { code: ISSUE_CODES.textNotWellFormed, path: 'meta.artist' },
      {
        code: ISSUE_CODES.textNotWellFormed,
        path: 'tracks.0.staves.0.bars.0.voices.0.beats.0.lyrics.1',
      },
      { code: ISSUE_CODES.textNotWellFormed, path: 'extensions.acme.data.nested.1' },
      { code: ISSUE_CODES.textNotWellFormed, path: 'extensions.acme.data.\uDE00key' },
    ]);
  });

  it('accepts a valid surrogate pair on its own', () => {
    const doc = minimalDocument();
    doc.meta.title = '🎸';
    expectValid(doc);
  });

  it.each([
    ['spaces', '   '],
    ['tab and newline', '\t\n'],
    ['no-break space', ' '],
    ['ideographic space', '　'],
  ])('rejects a title of %s', (_name, title) => {
    const doc = minimalDocument();
    doc.meta.title = title;
    expect(errors(doc)).toEqual([{ code: ISSUE_CODES.textBlank, path: 'meta.title' }]);
  });

  it('rejects a blank track name and accepts names with surrounding spaces', () => {
    const doc = minimalDocument();
    const first = doc.tracks[0];
    if (first) first.name = '  ';
    expect(errors(doc)).toEqual([{ code: ISSUE_CODES.textBlank, path: 'tracks.0.name' }]);
    if (first) first.name = ' Lead ';
    doc.meta.title = ' Song ';
    expectValid(doc);
  });

  it('applies no normalisation: the text is returned exactly as given', () => {
    const doc = minimalDocument();
    doc.meta.title = 'Café'; // decomposed é, not NFC
    expect(validateDocument(doc).document?.meta.title).toBe('Café');
  });
});

describe('M12: extensions', () => {
  it('reserves the musichub. namespace', () => {
    const doc = minimalDocument();
    doc.extensions = { 'musichub.anything': 1, 'acme.tool': { a: 1 } };
    expect(errors(doc)).toEqual([
      { code: ISSUE_CODES.extensionNamespaceReserved, path: 'extensions.musichub.anything' },
    ]);
  });

  it('accepts other vendors, also with names that only start like musichub', () => {
    const doc = minimalDocument();
    doc.extensions = { 'musichub-labs.x': 1, 'musichubx.y': 2, 'acme.musichub': 3 };
    expectValid(doc);
  });

  it('preserves extension values exactly, own "__proto__" keys included', () => {
    const doc = minimalDocument();
    const value = JSON.parse('{"__proto__": {"x": [1, "two", null, true]}, "z": 1.5}') as Record<
      string,
      unknown
    >;
    doc.extensions = { 'acme.data': value as never };
    const parsed = validateDocument(doc).document;
    expect(parsed?.extensions?.['acme.data']).toEqual(value);
    expect(Object.keys(parsed?.extensions?.['acme.data'] as object)).toEqual(['__proto__', 'z']);
  });
});

describe('M9: Note.velocity is authored data, preserved exactly', () => {
  it('is kept by validation and by migrate()', () => {
    const doc = pitchedDocument({ pitch: 60, velocity: 1 });
    const second = documentWith([
      track('piano', [pitchStaff([bar([beat(1, [note({ pitch: 64, velocity: 127 })])])])]),
    ]);
    for (const [input, velocity] of [
      [doc, 1],
      [second, 127],
    ] as const) {
      const validated = validateDocument(input);
      expect(validated.valid).toBe(true);
      expect(
        validated.document?.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0]?.velocity,
      ).toBe(velocity);
      const migrated = migrate(JSON.parse(JSON.stringify(input)));
      expect(migrated.ok && migrated.document).toEqual(JSON.parse(JSON.stringify(input)));
    }
  });
});
