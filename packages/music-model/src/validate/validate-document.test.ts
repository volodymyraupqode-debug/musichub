import { describe, expect, it } from 'vitest';
import type { MasterBar, MhdDocument } from '../schema/document.js';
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
import { ISSUE_CODES } from './issues.js';
import { validateDocument } from './validate-document.js';

const NOTE_0 = ['tracks', 0, 'staves', 0, 'bars', 0, 'voices', 0, 'beats', 0, 'notes', 0];
const VOICE_0 = ['tracks', 0, 'staves', 0, 'bars', 0, 'voices', 0];

function issuesOf(doc: unknown) {
  return validateDocument(doc).issues;
}

function expectClean(doc: unknown) {
  const result = validateDocument(doc);
  expect(result.issues).toEqual([]);
  expect(result.valid).toBe(true);
}

function expectIssue(
  doc: unknown,
  code: string,
  path: readonly (string | number)[],
  severity = 'error',
) {
  const issues = issuesOf(doc);
  expect(issues).toContainEqual(expect.objectContaining({ code, path, severity }));
}

function piano(
  staffBars: Parameters<typeof bar>[0][][],
  extraTrack: Partial<ReturnType<typeof track>> = {},
) {
  const staves = staffBars.map((bars, index) =>
    pitchStaff(
      bars.map((beats) => bar(beats)),
      { hand: index === 0 ? 'right' : 'left' },
    ),
  );
  return { ...track('piano', staves), ...extraTrack };
}

function masterBars(doc: MhdDocument, changes: Partial<Omit<MasterBar, 'id'>>[]): MhdDocument {
  const bars = changes.map((change, index) => ({
    ...(index === 0 ? doc.masterBars[0] : { id: testId() }),
    ...change,
  }));
  const tracks = doc.tracks.map((t) => ({
    ...t,
    staves: t.staves.map((staff) => ({ ...staff, bars: changes.map(() => bar([rest(1)])) })),
  }));
  return { ...doc, masterBars: bars as MasterBar[], tracks };
}

describe('validateDocument: result shape and purity', () => {
  it('accepts a valid v1 document', () => {
    const doc = minimalDocument();
    const result = validateDocument(doc);
    expect(result).toMatchObject({ valid: true, issues: [] });
    expect(result.document).toEqual(doc);
  });

  it('rejects a newer schema version with an update hint and no other issues', () => {
    const result = validateDocument({
      ...minimalDocument(),
      schemaVersion: 2,
      unknownV2Field: true,
    });
    expect(result.valid).toBe(false);
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.unsupportedSchemaVersion,
        path: ['schemaVersion'],
        severity: 'error',
      }),
    ]);
    expect(result.issues[0]?.message).toMatch(/Update MusicHub/);
  });

  it('reports schema issues as schema.<code> with paths and skips cross-field checks', () => {
    const doc = { ...minimalDocument(), extra: 1, masterBars: [] };
    const result = validateDocument(doc);
    expect(result.valid).toBe(false);
    expect(result.document).toBeUndefined();
    expect(
      result.issues.every(
        (issue) => issue.code.startsWith('schema.') && issue.severity === 'error',
      ),
    ).toBe(true);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: 'schema.unrecognized_keys', path: [] }),
    );
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: 'schema.too_small', path: ['masterBars'] }),
    );
  });

  it.each([[null], ['text'], [42], [[]], [{ schemaVersion: 'x' }]])(
    'rejects non-document input %j',
    (input) => {
      expect(validateDocument(input).valid).toBe(false);
    },
  );

  it('does not mutate the input, keeps extensions verbatim and generates no ids', () => {
    const doc = deepFreeze({
      ...minimalDocument(),
      extensions: { 'alphatab.unmapped': { T00000000001: { raw: [1, 2, { deep: null }] } } },
    });
    const before = JSON.stringify(doc);
    const result = validateDocument(doc);
    expect(result.valid).toBe(true);
    expect(JSON.stringify(doc)).toBe(before);
    expect(JSON.stringify(result.document)).toBe(before);
    expect(result.document?.extensions).toEqual(doc.extensions);
  });

  it('keeps warnings without making the document invalid', () => {
    const doc = documentWith([
      track('guitar', [guitarStaff([bar([beat(2, [note({ string: 1, fret: 0 })])])])]),
    ]);
    const result = validateDocument(doc);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({ code: ISSUE_CODES.voiceIncomplete, severity: 'warning' }),
    ]);
  });
});

describe('invariant 1: ids are unique within the document', () => {
  it('accepts distinct ids', () => expectClean(minimalDocument()));

  it('reports a duplicate id at its second location', () => {
    const doc = minimalDocument();
    const target = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0];
    if (target) target.id = doc.tracks[0]?.id ?? '';
    expectIssue(doc, ISSUE_CODES.duplicateId, [...NOTE_0, 'id']);
  });

  it('uses a UUIDv7 for the document and 12-character base62 ids for elements', () => {
    const doc = minimalDocument();
    expect(doc.id).toMatch(/^[0-9a-f-]{36}$/);
    expectClean(doc);
    // An element may not use the document id format, and the document may not use an element id.
    expect(issuesOf({ ...doc, id: doc.masterBars[0]?.id })).toContainEqual(
      expect.objectContaining({ code: 'schema.invalid_format', path: ['id'] }),
    );
    const first = doc.masterBars[0];
    if (first) first.id = doc.id;
    expect(issuesOf(doc)).toContainEqual(
      expect.objectContaining({ code: 'schema.invalid_format', path: ['masterBars', 0, 'id'] }),
    );
  });
});

describe('invariant 2: every staff has one bar per master bar', () => {
  it('accepts equal counts', () => {
    expectClean(documentWith([track('guitar', [guitarStaff([bar([rest()]), bar([rest()])])])], 2));
  });

  it('reports a mismatch', () => {
    const doc = documentWith([track('guitar', [guitarStaff([bar([rest()])])])], 2);
    expectIssue(doc, ISSUE_CODES.barCountMismatch, ['tracks', 0, 'staves', 0, 'bars']);
  });
});

describe('invariant 3: voice length', () => {
  const guitarWith = (...beats: ReturnType<typeof beat>[]) =>
    documentWith([track('guitar', [guitarStaff([bar(beats)])])]);
  const open = () => [note({ string: 1, fret: 0 })];

  it('accepts exact fills with dots, tuplets and grace notes', () => {
    const triplet = (extra = {}) => ({
      ...beat(4, open()),
      duration: { value: 4 as const, dots: 0 as const, tuplet: { actual: 3, normal: 2 } },
      ...extra,
    });
    expectClean(guitarWith(triplet(), triplet(), triplet(), beat(2, open())));
    expectClean(
      guitarWith({ ...beat(2, open()), duration: { value: 2, dots: 1 } }, beat(4, open())),
    );
    expectClean(guitarWith(beat(8, open(), { grace: 'beforeBeat' }), beat(1, open())));
    const sevenEighths = { ...beat(2, open()), duration: { value: 2 as const, dots: 2 as const } };
    expectClean(guitarWith(sevenEighths, beat(8, open())));
  });

  it('reports an overfull voice as an error', () => {
    expectIssue(guitarWith(beat(1, open()), beat(4, open())), ISSUE_CODES.voiceOverfull, VOICE_0);
  });

  it('reports an incomplete voice as a warning', () => {
    expectIssue(guitarWith(beat(2, open())), ISSUE_CODES.voiceIncomplete, VOICE_0, 'warning');
  });

  it('warns for an empty primary voice but not for an empty secondary voice', () => {
    const doc = guitarWith(beat(1, open()));
    const firstBar = doc.tracks[0]?.staves[0]?.bars[0];
    firstBar?.voices.push({ id: testId(), beats: [] });
    expectClean(doc);
    if (firstBar?.voices[0]) firstBar.voices[0].beats = [];
    expectIssue(doc, ISSUE_CODES.voiceIncomplete, VOICE_0, 'warning');
  });

  it('allows a short pickup bar and uses the current time signature', () => {
    const doc = guitarWith(beat(4, open()));
    const first = doc.masterBars[0];
    if (first) first.isAnacrusis = true;
    expectClean(doc);

    const waltz = documentWith(
      [
        track('guitar', [
          guitarStaff([
            bar([beat(1, open())]),
            bar([{ ...beat(2, open()), duration: { value: 2, dots: 1 } }]),
          ]),
        ]),
      ],
      2,
    );
    const second = waltz.masterBars[1];
    if (second) second.timeSignature = { numerator: 3, denominator: 4 };
    expectClean(waltz);
  });
});

describe('invariant 4: strings and frets', () => {
  const guitarNotes = (...notes: ReturnType<typeof note>[]) =>
    documentWith([track('guitar', [guitarStaff([bar([beat(1, notes)])])])]);

  it('accepts a chord on different strings', () => {
    expectClean(
      guitarNotes(
        note({ string: 1, fret: 0 }),
        note({ string: 2, fret: 1 }),
        note({ string: 6, fret: 24 }),
      ),
    );
  });

  it('reports a string beyond the tuning', () => {
    expectIssue(guitarNotes(note({ string: 7, fret: 0 })), ISSUE_CODES.stringOutOfRange, [
      ...NOTE_0,
      'string',
    ]);
  });

  it('reports a fret beyond fretCount', () => {
    expectIssue(guitarNotes(note({ string: 1, fret: 25 })), ISSUE_CODES.fretOutOfRange, [
      ...NOTE_0,
      'fret',
    ]);
  });

  it('reports two notes on one string in a beat', () => {
    const doc = guitarNotes(note({ string: 3, fret: 0 }), note({ string: 3, fret: 2 }));
    expectIssue(doc, ISSUE_CODES.duplicateStringInBeat, [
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
      1,
      'string',
    ]);
  });

  it('reports a capo beyond fretCount', () => {
    const doc = guitarNotes(note({ string: 1, fret: 0 }));
    const stringed = doc.tracks[0]?.staves[0]?.stringed;
    if (stringed) stringed.capo = 25;
    expectIssue(doc, ISSUE_CODES.capoOutOfRange, ['tracks', 0, 'staves', 0, 'stringed', 'capo']);
  });

  it('requires exactly one pitch authority', () => {
    expectIssue(
      guitarNotes(note({ string: 1, fret: 0, pitch: 64 })),
      ISSUE_CODES.notePitchConflict,
      [...NOTE_0, 'pitch'],
    );
    expectIssue(guitarNotes(note({ string: 1 })), ISSUE_CODES.notePitchMissing, NOTE_0);
    const pianoDoc = documentWith([
      piano([[[beat(1, [note({ pitch: 60, string: 1, fret: 0 })])]]]),
    ]);
    expectIssue(pianoDoc, ISSUE_CODES.notePitchConflict, NOTE_0);
    const noPitch = documentWith([piano([[[beat(1, [note({})])]]])]);
    expectIssue(noPitch, ISSUE_CODES.notePitchMissing, [...NOTE_0, 'pitch']);
  });
});

describe('left-hand fingering (ADR-0002 A49)', () => {
  // MHD numbers the fretting hand: 0 open string / no left-hand finger, 1 index, 2 middle,
  // 3 ring, 4 little, 5 thumb. The schema checks the range; the meaning is documented.
  const fingered = (left: unknown) =>
    documentWith([
      track('guitar', [
        guitarStaff([
          bar([beat(1, [note({ string: 5, fret: 0, effects: { fingering: { left } } } as never)])]),
        ]),
      ]),
    ]);

  it.each([0, 1, 2, 3, 4, 5])('accepts finger %i', (left) => {
    const result = validateDocument(fingered(left));
    expect(result.issues).toEqual([]);
    expect(
      result.document?.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0]?.effects,
    ).toEqual({ fingering: { left } });
  });

  it.each([-1, 6, 2.5, '1', null])('rejects %j', (left) => {
    const result = validateDocument(fingered(left));
    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        path: [...NOTE_0, 'effects', 'fingering', 'left'],
        severity: 'error',
      }),
    );
  });

  it('keeps an absent finger absent: it is not 0 (open string)', () => {
    const result = validateDocument(
      documentWith([
        track('guitar', [
          guitarStaff([
            bar([beat(1, [note({ string: 5, fret: 0, effects: { fingering: { right: 'i' } } })])]),
          ]),
        ]),
      ]),
    );
    expect(result.issues).toEqual([]);
    const fingering =
      result.document?.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0]?.effects
        ?.fingering;
    expect(fingering).toEqual({ right: 'i' });
    expect(fingering).not.toHaveProperty('left');
  });
});

describe('invariant 5: a rest has no notes', () => {
  it('accepts an empty rest', () =>
    expectClean(documentWith([track('guitar', [guitarStaff([bar([rest()])])])])));

  it('reports a rest with notes', () => {
    const doc = documentWith([
      track('guitar', [
        guitarStaff([bar([beat(1, [note({ string: 1, fret: 0 })], { rest: true })])]),
      ]),
    ]);
    expectIssue(doc, ISSUE_CODES.restWithNotes, [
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
    ]);
  });
});

describe('invariant 6: a tie needs the same pitch in the previous beat of the voice', () => {
  const TIE_BAR_1 = [
    'tracks',
    0,
    'staves',
    0,
    'bars',
    1,
    'voices',
    0,
    'beats',
    0,
    'notes',
    0,
    'tiedFromPrevious',
  ];
  const pianoTie = (firstPitch: number, tiedPitch: number) =>
    documentWith(
      [
        track('piano', [
          pitchStaff(
            [
              bar([beat(1, [note({ pitch: firstPitch })])]),
              bar([beat(1, [note({ pitch: tiedPitch, tiedFromPrevious: true })])]),
            ],
            { hand: 'right' },
          ),
        ]),
      ],
      2,
    );

  it('accepts a tie across the bar line', () => expectClean(pianoTie(60, 60)));

  it('accepts a tie inside a bar', () => {
    expectClean(
      documentWith([
        piano([
          [
            [
              beat(2, [note({ pitch: 60 })]),
              beat(2, [note({ pitch: 60, tiedFromPrevious: true })]),
            ],
          ],
        ]),
      ]),
    );
  });

  it('reports a tie to a different pitch', () => {
    expectIssue(pianoTie(60, 62), ISSUE_CODES.tieWithoutOrigin, TIE_BAR_1);
  });

  it('reports a tie on the first beat of the piece or after a rest', () => {
    expectIssue(
      documentWith([piano([[[beat(1, [note({ pitch: 60, tiedFromPrevious: true })])]]])]),
      ISSUE_CODES.tieWithoutOrigin,
      [...NOTE_0, 'tiedFromPrevious'],
    );
    const afterRest = documentWith([
      piano([[[rest(2), beat(2, [note({ pitch: 60, tiedFromPrevious: true })])]]]),
    ]);
    expectIssue(afterRest, ISSUE_CODES.tieWithoutOrigin, [
      'tracks',
      0,
      'staves',
      0,
      'bars',
      0,
      'voices',
      0,
      'beats',
      1,
      'notes',
      0,
      'tiedFromPrevious',
    ]);
  });
});

describe('invariant 7: repeats and directions are well-formed', () => {
  it('accepts consecutive repeat sections and complete jump targets', () => {
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { repeatEnd: { count: 2 } },
        { repeatStart: true, repeatEnd: { count: 3 } },
      ]),
    );
    expectClean(
      masterBars(minimalDocument(), [
        { direction: 'segno' },
        { direction: 'toCoda' },
        { direction: 'dalSegnoAlCoda' },
        { direction: 'coda' },
      ]),
    );
    expectClean(
      masterBars(minimalDocument(), [{}, { direction: 'fine' }, { direction: 'daCapoAlFine' }]),
    );
  });

  it('reports a repeat start inside an open repeat', () => {
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { repeatStart: true },
      { repeatEnd: { count: 2 } },
    ]);
    expectIssue(doc, ISSUE_CODES.repeatStartNested, ['masterBars', 1, 'repeatStart']);
  });

  it.each([
    ['dalSegno', [{}, { direction: 'dalSegno' as const }]],
    ['daCapoAlCoda', [{ direction: 'coda' as const }, { direction: 'daCapoAlCoda' as const }]],
    ['dalSegnoAlFine', [{ direction: 'segno' as const }, { direction: 'dalSegnoAlFine' as const }]],
    ['toCoda', [{}, { direction: 'toCoda' as const }]],
  ])('reports a missing jump target for %s', (_name, bars) => {
    expectIssue(masterBars(minimalDocument(), bars), ISSUE_CODES.directionTargetMissing, [
      'masterBars',
      1,
      'direction',
    ]);
  });
});

describe('invariant 8: bar 0 defines the initial state, later bars only changes', () => {
  it('accepts real changes later on', () => {
    // 2/2 differs from 4/4 but has the same length, so the whole-rest bars stay complete.
    expectClean(
      masterBars(minimalDocument(), [
        {},
        {
          timeSignature: { numerator: 2, denominator: 2 },
          keySignature: { fifths: 2, mode: 'major' },
        },
      ]),
    );
  });

  it.each([
    ['timeSignature', ISSUE_CODES.firstBarTimeSignatureMissing],
    ['keySignature', ISSUE_CODES.firstBarKeySignatureMissing],
    ['tempoChanges', ISSUE_CODES.firstBarTempoMissing],
  ] as const)('reports a missing %s on bar 0', (key, code) => {
    const doc = minimalDocument();
    const first = doc.masterBars[0];
    if (first) Reflect.deleteProperty(first, key);
    expectIssue(doc, code, ['masterBars', 0, key]);
  });

  it('requires the first tempo at position [0, 1]', () => {
    const doc = minimalDocument();
    const first = doc.masterBars[0];
    if (first) first.tempoChanges = [{ position: [1, 2], bpm: 90 }];
    expectIssue(doc, ISSUE_CODES.firstBarTempoMissing, ['masterBars', 0, 'tempoChanges']);
  });

  it('reports repeated signatures that are not changes', () => {
    const doc = masterBars(minimalDocument(), [
      {},
      {
        timeSignature: { numerator: 4, denominator: 4 },
        keySignature: { fifths: 0, mode: 'major' },
      },
    ]);
    expectIssue(doc, ISSUE_CODES.redundantTimeSignature, ['masterBars', 1, 'timeSignature']);
    expectIssue(doc, ISSUE_CODES.redundantKeySignature, ['masterBars', 1, 'keySignature']);
  });

  it('allows a pickup only on bar 0', () => {
    const doc = masterBars(minimalDocument(), [{}, { isAnacrusis: true }]);
    expectIssue(doc, ISSUE_CODES.anacrusisNotFirstBar, ['masterBars', 1, 'isAnacrusis']);
  });
});

describe('invariant 9: alternate endings match their repeat', () => {
  it('accepts |: A |1. B :|2. C | with count 2, and multi-bar endings', () => {
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
      ]),
    );
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1, 2] },
        { alternateEndings: [1, 2], repeatEnd: { count: 3 } },
        { alternateEndings: [3] },
      ]),
    );
  });

  it('reports an ending number above the repeat count', () => {
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [3] },
    ]);
    expectIssue(doc, ISSUE_CODES.alternateEndingExceedsCount, [
      'masterBars',
      2,
      'alternateEndings',
    ]);
  });

  it('reports endings without a repeat end', () => {
    const doc = masterBars(minimalDocument(), [{}, { alternateEndings: [1] }]);
    expectIssue(doc, ISSUE_CODES.alternateEndingWithoutRepeat, [
      'masterBars',
      1,
      'alternateEndings',
    ]);
  });

  it('reports duplicate ending numbers and different counts in one group', () => {
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1, 1], repeatEnd: { count: 3 } },
      { alternateEndings: [2], repeatEnd: { count: 2 } },
    ]);
    expectIssue(doc, ISSUE_CODES.alternateEndingDuplicate, ['masterBars', 1, 'alternateEndings']);
    expectIssue(doc, ISSUE_CODES.alternateEndingCountMismatch, [
      'masterBars',
      2,
      'repeatEnd',
      'count',
    ]);
  });
});

describe('invariant 10: hands and sustain pedal only on keyboard tracks', () => {
  it('accepts a grand staff with hands and pedal', () => {
    const doc = documentWith([
      piano([[[beat(1, [note({ pitch: 72, hand: 'left' })])]], [[beat(1, [note({ pitch: 48 })])]]]),
    ]);
    const lower = doc.tracks[0]?.staves[1]?.bars[0];
    if (lower)
      lower.sustainPedal = [
        { position: [0, 1], type: 'down' },
        { position: [3, 4], type: 'up' },
      ];
    expectClean(doc);
  });

  it('reports hands on a guitar staff and note', () => {
    const doc = documentWith([
      track('guitar', [
        {
          ...guitarStaff([bar([beat(1, [note({ string: 1, fret: 0, hand: 'right' })])])]),
          hand: 'right',
        },
      ]),
    ]);
    expectIssue(doc, ISSUE_CODES.keyboardOnlyHand, ['tracks', 0, 'staves', 0, 'hand']);
    expectIssue(doc, ISSUE_CODES.keyboardOnlyHand, [...NOTE_0, 'hand']);
  });

  it('reports a sustain pedal on a guitar bar', () => {
    const doc = documentWith([
      track('guitar', [
        guitarStaff([bar([rest()], { sustainPedal: [{ position: [0, 1], type: 'down' }] })]),
      ]),
    ]);
    expectIssue(doc, ISSUE_CODES.keyboardOnlyPedal, [
      'tracks',
      0,
      'staves',
      0,
      'bars',
      0,
      'sustainPedal',
    ]);
  });

  it('reports a keyboard track with three staves', () => {
    const doc = documentWith([piano([[[rest()]], [[rest()]], [[rest()]]])]);
    expectIssue(doc, ISSUE_CODES.keyboardStaffCount, ['tracks', 0, 'staves']);
  });
});

describe('invariant 11: tempo and pedal positions strictly increase', () => {
  it('accepts increasing positions and a pedal held across bars and to the end', () => {
    const doc = documentWith([piano([[[rest()], [rest()]]])], 2);
    const first = doc.masterBars[0];
    if (first)
      first.tempoChanges = [
        { position: [0, 1], bpm: 120 },
        { position: [1, 2], bpm: 90, label: 'rit.' },
      ];
    const bars = doc.tracks[0]?.staves[0]?.bars;
    if (bars?.[0] && bars[1]) {
      bars[0].sustainPedal = [{ position: [1, 2], type: 'down' }];
      bars[1].sustainPedal = [
        { position: [1, 4], type: 'up' },
        { position: [1, 2], type: 'down' },
      ];
    }
    expectClean(doc);
  });

  it('reports equal or decreasing tempo positions', () => {
    const doc = minimalDocument();
    const first = doc.masterBars[0];
    if (first) {
      first.tempoChanges = [
        { position: [0, 1], bpm: 120 },
        { position: [1, 2], bpm: 100 },
        { position: [1, 2], bpm: 90 },
        { position: [1, 4], bpm: 80 },
      ];
    }
    expectIssue(doc, ISSUE_CODES.positionsNotIncreasing, [
      'masterBars',
      0,
      'tempoChanges',
      2,
      'position',
    ]);
    expectIssue(doc, ISSUE_CODES.positionsNotIncreasing, [
      'masterBars',
      0,
      'tempoChanges',
      3,
      'position',
    ]);
  });

  it('reports decreasing pedal positions and invalid down/up sequences', () => {
    const doc = documentWith([piano([[[rest()]]])]);
    const pedalBar = doc.tracks[0]?.staves[0]?.bars[0];
    const PEDAL = ['tracks', 0, 'staves', 0, 'bars', 0, 'sustainPedal'];
    if (pedalBar)
      pedalBar.sustainPedal = [
        { position: [1, 2], type: 'down' },
        { position: [1, 4], type: 'up' },
      ];
    expectIssue(doc, ISSUE_CODES.positionsNotIncreasing, [...PEDAL, 1, 'position']);

    if (pedalBar) pedalBar.sustainPedal = [{ position: [0, 1], type: 'up' }];
    expectIssue(doc, ISSUE_CODES.pedalSequenceInvalid, [...PEDAL, 0, 'type']);

    if (pedalBar)
      pedalBar.sustainPedal = [
        { position: [0, 1], type: 'down' },
        { position: [1, 2], type: 'down' },
      ];
    expectIssue(doc, ISSUE_CODES.pedalSequenceInvalid, [...PEDAL, 1, 'type']);
  });
});

describe('invariant 12: ties on stringed staves keep string and fret', () => {
  const TIE = [
    'tracks',
    0,
    'staves',
    0,
    'bars',
    1,
    'voices',
    0,
    'beats',
    0,
    'notes',
    0,
    'tiedFromPrevious',
  ];
  const guitarTie = (
    from: { string: number; fret: number },
    to: { string: number; fret: number },
  ) =>
    documentWith(
      [
        track('guitar', [
          guitarStaff([
            bar([beat(1, [note(from)])]),
            bar([beat(1, [note({ ...to, tiedFromPrevious: true })])]),
          ]),
        ]),
      ],
      2,
    );

  it('accepts a tie across the bar line on the same string and fret', () => {
    expectClean(guitarTie({ string: 1, fret: 5 }, { string: 1, fret: 5 }));
  });

  it('reports a tie to the same pitch on another string', () => {
    // String 1 fret 5 and string 2 fret 10 both sound A4 (69) in standard tuning.
    expectIssue(
      guitarTie({ string: 1, fret: 5 }, { string: 2, fret: 10 }),
      ISSUE_CODES.tieStringFretMismatch,
      TIE,
    );
  });

  it('reports a tie to a different pitch', () => {
    expectIssue(
      guitarTie({ string: 1, fret: 5 }, { string: 1, fret: 7 }),
      ISSUE_CODES.tieWithoutOrigin,
      TIE,
    );
  });
});

describe('invariant 13: percussion notes have no string and fret', () => {
  const drums = (...notes: ReturnType<typeof note>[]) =>
    documentWith([track('drums', [pitchStaff([bar([beat(1, notes)])])], true)]);

  it('accepts General MIDI keys as pitch', () => {
    expectClean(drums(note({ pitch: 36 }), note({ pitch: 42 })));
  });

  it('reports string and fret on a percussion note', () => {
    expectIssue(
      drums(note({ pitch: 36, string: 1, fret: 0 })),
      ISSUE_CODES.percussionNoteWithString,
      NOTE_0,
    );
  });

  it('reports a percussion note without a pitch', () => {
    expectIssue(drums(note({})), ISSUE_CODES.notePitchMissing, [...NOTE_0, 'pitch']);
  });
});

describe('invariant 14: every pass before the last reaches a repeat end of its ending group', () => {
  const codesOf = (doc: unknown) => issuesOf(doc).map((issue) => issue.code);

  it('rejects the D2 example |: 1 |1. 2 :|(3×) |2.3. 3 | 4 (ADR-0002 A11)', () => {
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 3 } },
      { alternateEndings: [2, 3] },
      {},
    ]);
    expect(issuesOf(doc)).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.repeatPassWithoutRepeatEnd,
        path: ['masterBars', 1, 'alternateEndings'],
        severity: 'error',
        message: 'Pass 2 of the 3× repeat reaches no repeat end in this ending group',
      }),
    ]);
  });

  it('accepts several repeat ends that cover different passes (owner decision C2)', () => {
    // |: A |1. B :|(3×) |2. C :|(3×) |3. D |
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1], repeatEnd: { count: 3 } },
        { alternateEndings: [2], repeatEnd: { count: 3 } },
        { alternateEndings: [3] },
      ]),
    );
  });

  it('reports the passes no repeat end of the group covers', () => {
    // |: A |1. B :|(4×) |2. C :|(4×) |4. D |: pass 3 reaches no repeat end.
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 4 } },
      { alternateEndings: [2], repeatEnd: { count: 4 } },
      { alternateEndings: [4] },
    ]);
    expect(codesOf(doc)).toEqual([ISSUE_CODES.repeatPassWithoutRepeatEnd]);
    expectIssue(doc, ISSUE_CODES.repeatPassWithoutRepeatEnd, ['masterBars', 1, 'alternateEndings']);
  });

  it('lists every missing pass in one issue', () => {
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 4 } },
      { alternateEndings: [2, 3, 4] },
    ]);
    expect(issuesOf(doc)).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.repeatPassWithoutRepeatEnd,
        message: 'Passes 2, 3 of the 4× repeat reach no repeat end in this ending group',
      }),
    ]);
  });

  it('accepts repeat ends without alternate endings, which are played on every pass', () => {
    expectClean(
      masterBars(minimalDocument(), [{ repeatStart: true }, { repeatEnd: { count: 3 } }]),
    );
    expectClean(masterBars(minimalDocument(), [{}, { repeatEnd: { count: 99 } }]));
  });

  it('accepts a closing bar that also lists the final pass', () => {
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1, 2, 3], repeatEnd: { count: 3 } },
      ]),
    );
  });

  it('checks the lowest count: count 2 needs pass 1 to reach a repeat end', () => {
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
      ]),
    );
    // |: A |1. B |2. C :|(2×): pass 1 skips the closing bar C.
    expectIssue(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1] },
        { alternateEndings: [2], repeatEnd: { count: 2 } },
      ]),
      ISSUE_CODES.repeatPassWithoutRepeatEnd,
      ['masterBars', 2, 'alternateEndings'],
    );
  });

  it('checks the highest count: count 99 needs passes 1–98', () => {
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: Array.from({ length: 97 }, (_, i) => i + 1), repeatEnd: { count: 99 } },
      { alternateEndings: [98, 99] },
    ]);
    expect(issuesOf(doc)).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.repeatPassWithoutRepeatEnd,
        message: 'Pass 98 of the 99× repeat reaches no repeat end in this ending group',
      }),
    ]);
  });

  it('checks adjacent ending groups independently', () => {
    // |: A |1. B :|(2×) |2. C |:1. D :|(3×) |2.3. E |: D is a one-bar repeat with its own first
    // ending, so the groups are adjacent; the second group misses pass 2. (An ending bar that
    // opens the next repeat, `|2. C |: …`, is invalid since owner decision M8; see below.)
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [2] },
      { repeatStart: true, alternateEndings: [1], repeatEnd: { count: 3 } },
      { alternateEndings: [2, 3] },
    ]);
    expect(codesOf(doc)).toEqual([ISSUE_CODES.repeatPassWithoutRepeatEnd]);
    expectIssue(doc, ISSUE_CODES.repeatPassWithoutRepeatEnd, ['masterBars', 3, 'alternateEndings']);
  });

  it('leaves a group without a repeat end to invariant 9', () => {
    const doc = masterBars(minimalDocument(), [{ repeatStart: true }, { alternateEndings: [1] }]);
    expect(codesOf(doc)).toEqual([ISSUE_CODES.alternateEndingWithoutRepeat]);
  });

  it('regression: keeps the invariant 9 result for a group with several repeat ends', () => {
    // The document of the invariant 9 "number reused by another bracket" test: passes 1 and 2
    // reach a repeat end, so invariant 14 adds nothing.
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 3 } },
      { alternateEndings: [2], repeatEnd: { count: 3 } },
      { alternateEndings: [1] },
    ]);
    expect(codesOf(doc)).toEqual([ISSUE_CODES.alternateEndingDuplicate]);
  });
});

describe('invariant 15: at most one segno and one coda', () => {
  it('accepts one segno and one coda', () => {
    expectClean(
      masterBars(minimalDocument(), [
        {},
        { direction: 'segno' },
        { direction: 'toCoda' },
        { direction: 'dalSegnoAlCoda' },
        { direction: 'coda' },
      ]),
    );
  });

  it('reports every segno after the first', () => {
    const doc = masterBars(minimalDocument(), [
      { direction: 'segno' },
      { direction: 'segno' },
      {},
      { direction: 'segno' },
      { direction: 'dalSegno' },
    ]);
    expect(issuesOf(doc)).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.navigationMarkerDuplicate,
        path: ['masterBars', 1, 'direction'],
        severity: 'error',
        message: 'A document may contain only one "segno"; the first is at bar 0',
      }),
      expect.objectContaining({
        code: ISSUE_CODES.navigationMarkerDuplicate,
        path: ['masterBars', 3, 'direction'],
      }),
    ]);
  });

  it('reports a second coda', () => {
    const doc = masterBars(minimalDocument(), [
      {},
      { direction: 'toCoda' },
      { direction: 'coda' },
      { direction: 'coda' },
    ]);
    expect(issuesOf(doc)).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.navigationMarkerDuplicate,
        path: ['masterBars', 3, 'direction'],
        message: 'A document may contain only one "coda"; the first is at bar 2',
      }),
    ]);
  });

  it('does not count segnoSegno or doubleCoda', () => {
    expectClean(
      masterBars(minimalDocument(), [
        { direction: 'segno' },
        { direction: 'segnoSegno' },
        { direction: 'segnoSegno' },
        { direction: 'coda' },
        { direction: 'doubleCoda' },
        { direction: 'doubleCoda' },
      ]),
    );
  });
});

// ── Corrective decisions after the S2-02 architecture review ──────────────────

describe('regression: adjacent alternate-ending groups (audit finding 2)', () => {
  // |: A |1. B :|(2) |2. C, and C opens the next repeat |: … |1.2. D :|(3) |3. E |
  const adjacent = (dEndings: number[], eEndings: number[]) =>
    masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [2], repeatStart: true },
      { alternateEndings: dEndings, repeatEnd: { count: 3 } },
      { alternateEndings: eEndings },
    ]);

  it('rejects the bar that ends group 1 and opens the next repeat (owner decision M8)', () => {
    // Its playback order is not defined (the timeline refused it); since M8 it is invalid.
    expect(issuesOf(adjacent([1, 2], [3])).map((issue) => issue.code)).toEqual([
      ISSUE_CODES.alternateEndingOpensRepeat,
    ]);
    expectIssue(adjacent([1, 2], [3]), ISSUE_CODES.alternateEndingOpensRepeat, [
      'masterBars',
      2,
      'repeatStart',
    ]);
  });

  it('accepts a one-bar repeat section with its own first ending after another group', () => {
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
        { repeatStart: true, alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
      ]),
    );
  });

  it('still reports an ending above the count of its own repeat', () => {
    expectIssue(adjacent([1, 2], [4]), ISSUE_CODES.alternateEndingExceedsCount, [
      'masterBars',
      4,
      'alternateEndings',
    ]);
  });

  it('rejects an invalid ending number (0 or above 99) in the schema', () => {
    expectIssue(adjacent([0], [3]), 'schema.too_small', ['masterBars', 3, 'alternateEndings', 0]);
    expectIssue(adjacent([100], [3]), 'schema.too_big', ['masterBars', 3, 'alternateEndings', 0]);
  });

  it('reports a number reused by another bracket of the same group', () => {
    const doc = masterBars(minimalDocument(), [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 3 } },
      { alternateEndings: [2], repeatEnd: { count: 3 } },
      { alternateEndings: [1] },
    ]);
    expectIssue(doc, ISSUE_CODES.alternateEndingDuplicate, ['masterBars', 3, 'alternateEndings']);
  });

  it('allows the same numbers on consecutive bars of one multi-bar bracket', () => {
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: [1] },
        { alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
      ]),
    );
  });
});

describe('repeat counts and ending numbers allow up to 99', () => {
  it('accepts count 99 and ending 99', () => {
    // Passes 1–98 return from the closing bar (invariant 14); pass 99 plays the last ending.
    const firstPasses = Array.from({ length: 98 }, (_, i) => i + 1);
    expectClean(
      masterBars(minimalDocument(), [
        { repeatStart: true },
        { alternateEndings: firstPasses, repeatEnd: { count: 99 } },
        { alternateEndings: [99] },
      ]),
    );
  });

  it('rejects count 100', () => {
    expectIssue(masterBars(minimalDocument(), [{ repeatEnd: { count: 100 } }]), 'schema.too_big', [
      'masterBars',
      0,
      'repeatEnd',
      'count',
    ]);
  });
});

describe('invariant 5 (both directions): rest ⇔ no notes', () => {
  it('reports a non-rest beat without notes', () => {
    const doc = documentWith([track('guitar', [guitarStaff([bar([beat(1, [])])])])]);
    expectIssue(doc, ISSUE_CODES.beatWithoutNotes, [...VOICE_0, 'beats', 0, 'notes']);
  });
});

describe('brush duration uses the MHD rhythmic duration', () => {
  const strum = (brush: object) =>
    documentWith([
      track('guitar', [
        guitarStaff([
          bar([
            beat(1, [note({ string: 1, fret: 0 }), note({ string: 2, fret: 1 })], {
              effects: { brush: brush as never },
            }),
          ]),
        ]),
      ]),
    ]);
  const BRUSH = [...VOICE_0, 'beats', 0, 'effects', 'brush'];

  it('accepts a brush with a rhythmic duration or without one (engine default)', () => {
    expectClean(strum({ direction: 'down', duration: { value: 32, dots: 0 } }));
    expectClean(strum({ direction: 'up' }));
  });

  it('rejects the removed durationTicks field', () => {
    expectIssue(strum({ direction: 'down', durationTicks: 60 }), 'schema.unrecognized_keys', BRUSH);
  });

  it('rejects a brush longer than its beat', () => {
    const doc = documentWith([
      track('guitar', [
        guitarStaff([
          bar([
            beat(4, [note({ string: 1, fret: 0 })], {
              effects: { brush: { direction: 'down', duration: { value: 2, dots: 0 } } },
            }),
            beat(4, [note({ string: 1, fret: 0 })]),
            beat(2, [note({ string: 1, fret: 0 })]),
          ]),
        ]),
      ]),
    ]);
    expectIssue(doc, ISSUE_CODES.brushLongerThanBeat, [...BRUSH, 'duration']);
  });
});

describe('drum techniques (GM pitch + optional technique)', () => {
  const drumsWith = (...notes: ReturnType<typeof note>[]) =>
    documentWith([track('drums', [pitchStaff([bar([beat(1, notes)])])], true)]);
  const TECHNIQUE = [...NOTE_0, 'drumTechnique'];

  it.each([
    ['halfOpen', 42],
    ['halfOpen', 46],
    ['rimshot', 38],
    ['rimshot', 40],
    ['edge', 51],
    ['edge', 59],
    ['choke', 49],
    ['choke', 52],
    ['choke', 55],
    ['choke', 57],
  ] as const)('accepts %s on General MIDI key %i', (drumTechnique, pitch) => {
    expectClean(drumsWith(note({ pitch, drumTechnique })));
  });

  it.each([
    ['rimshot', 42],
    ['edge', 38],
    ['choke', 51],
    ['halfOpen', 36],
  ] as const)('reports %s on General MIDI key %i', (drumTechnique, pitch) => {
    expectIssue(
      drumsWith(note({ pitch, drumTechnique })),
      ISSUE_CODES.drumTechniquePitchMismatch,
      TECHNIQUE,
    );
  });

  it('accepts a valid GM key without a technique (plain sound)', () => {
    expectClean(drumsWith(note({ pitch: 42 }), note({ pitch: 53 }), note({ pitch: 36 })));
  });

  it('keeps pitch required next to the technique', () => {
    expectIssue(drumsWith(note({ drumTechnique: 'choke' })), ISSUE_CODES.notePitchMissing, [
      ...NOTE_0,
      'pitch',
    ]);
  });

  it('rejects an unknown technique value', () => {
    expectIssue(
      drumsWith(note({ pitch: 42, drumTechnique: 'flam' as never })),
      'schema.invalid_value',
      TECHNIQUE,
    );
  });

  it('rejects the removed drumArticulation field', () => {
    expectIssue(
      drumsWith(note({ pitch: 42, ...({ drumArticulation: 'hihat.half' } as object) })),
      'schema.unrecognized_keys',
      NOTE_0,
    );
  });

  it('reports a technique on a non-percussion track', () => {
    const doc = documentWith([
      piano([[[beat(1, [note({ pitch: 42, drumTechnique: 'halfOpen' })])]]]),
    ]);
    expectIssue(doc, ISSUE_CODES.drumTechniqueNotPercussion, TECHNIQUE);
  });

  it('keeps extensions verbatim next to drum techniques', () => {
    const doc = {
      ...drumsWith(note({ pitch: 55, drumTechnique: 'choke' })),
      extensions: { 'alphatab.unmapped': { T00000000001: { articulation: 'unknown' } } },
    };
    const result = validateDocument(doc);
    expect(result.valid).toBe(true);
    expect(result.document?.extensions).toEqual(doc.extensions);
  });
});

describe('percussion flag and the drums family', () => {
  it('requires percussion: true for drums', () => {
    const doc = documentWith([
      track('drums', [pitchStaff([bar([beat(1, [note({ pitch: 36 })])])])], false),
    ]);
    expectIssue(doc, ISSUE_CODES.drumsNotPercussion, ['tracks', 0, 'instrument', 'percussion']);
  });

  it('allows other families to be percussion tracks', () => {
    expectClean(
      documentWith([track('other', [pitchStaff([bar([beat(1, [note({ pitch: 56 })])])])], true)]),
    );
  });
});

describe('keyboard families: piano and synth', () => {
  const synth = (staves: ReturnType<typeof pitchStaff>[]) => ({
    ...track('synth', staves),
    instrument: { family: 'synth' as const, midiProgram: 81, percussion: false },
  });

  it('allows hand and sustain pedal on a synth track', () => {
    const staff = pitchStaff(
      [
        bar([beat(1, [note({ pitch: 60, hand: 'left' })])], {
          sustainPedal: [{ position: [0, 1], type: 'down' }],
        }),
      ],
      {
        hand: 'right',
      },
    );
    expectClean(documentWith([synth([staff])]));
  });

  it('limits a synth track to two staves', () => {
    const staves = [1, 2, 3].map(() => pitchStaff([bar([rest()])]));
    expectIssue(documentWith([synth(staves)]), ISSUE_CODES.keyboardStaffCount, [
      'tracks',
      0,
      'staves',
    ]);
  });

  it('still rejects hand and pedal on a bass track', () => {
    const staff = pitchStaff(
      [bar([rest()], { sustainPedal: [{ position: [0, 1], type: 'down' }] })],
      { hand: 'left' },
    );
    const doc = documentWith([track('bass', [staff])]);
    expectIssue(doc, ISSUE_CODES.keyboardOnlyHand, ['tracks', 0, 'staves', 0, 'hand']);
    expectIssue(doc, ISSUE_CODES.keyboardOnlyPedal, [
      'tracks',
      0,
      'staves',
      0,
      'bars',
      0,
      'sustainPedal',
    ]);
  });
});

describe('canonical optional flags: true or absent', () => {
  it.each([
    ['repeatStart', ['masterBars', 0, 'repeatStart']],
    ['isAnacrusis', ['masterBars', 0, 'isAnacrusis']],
  ] as const)('rejects %s: false', (key, path) => {
    const doc = minimalDocument();
    Object.assign(doc.masterBars[0] ?? {}, { [key]: false });
    expectIssue(doc, 'schema.invalid_value', path);
  });

  it('rejects false on note flags and effect flags', () => {
    const flags = documentWith([
      track('guitar', [
        guitarStaff([
          bar([
            beat(
              1,
              [
                note({
                  string: 1,
                  fret: 0,
                  tiedFromPrevious: false as never,
                  effects: { palmMute: false as never },
                }),
              ],
              {
                effects: { tap: false as never },
              },
            ),
          ]),
        ]),
      ]),
    ]);
    expectIssue(flags, 'schema.invalid_value', [...NOTE_0, 'tiedFromPrevious']);
    expectIssue(flags, 'schema.invalid_value', [...NOTE_0, 'effects', 'palmMute']);
    expectIssue(flags, 'schema.invalid_value', [...VOICE_0, 'beats', 0, 'effects', 'tap']);
  });

  it('accepts true flags', () => {
    const doc = documentWith([
      track('guitar', [
        guitarStaff([
          bar([
            beat(1, [note({ string: 1, fret: 0, effects: { palmMute: true, letRing: true } })], {
              effects: { tap: true },
            }),
          ]),
        ]),
      ]),
    ]);
    expectClean(doc);
  });

  it('keeps true/false for required booleans with their own meaning', () => {
    const doc = minimalDocument();
    const firstTrack = doc.tracks[0];
    if (firstTrack) firstTrack.mixer = { volume: 1, pan: 0, mute: false, solo: true };
    expectClean(doc);
    expectClean(documentWith([track('guitar', [guitarStaff([bar([rest()])])])]));
  });
});

describe('invariant 7: more direction combinations', () => {
  it('allows a repeat end without a repeat start (repeat from the beginning)', () => {
    expectClean(masterBars(minimalDocument(), [{}, { repeatEnd: { count: 2 } }]));
  });

  it.each([
    [
      'daCapoAlCoda without toCoda',
      [{ direction: 'coda' as const }, { direction: 'daCapoAlCoda' as const }],
      'toCoda',
    ],
    [
      'dalSegnoAlCoda without coda',
      [
        { direction: 'segno' as const },
        { direction: 'toCoda' as const },
        { direction: 'dalSegnoAlCoda' as const },
      ],
      'coda',
    ],
    ['daCapoAlFine without fine', [{}, { direction: 'daCapoAlFine' as const }], 'fine'],
  ])('reports %s', (_name, bars, target) => {
    const issues = issuesOf(masterBars(minimalDocument(), bars));
    const last = bars.length - 1;
    const issue = issues.find(
      (candidate) =>
        candidate.code === ISSUE_CODES.directionTargetMissing && candidate.path[1] === last,
    );
    expect(issue?.path).toEqual(['masterBars', last, 'direction']);
    expect(issue?.message).toContain(target);
  });
});

describe('invariant 8: tempo is not checked for redundancy', () => {
  it('accepts the same bpm again in a later bar', () => {
    expectClean(
      masterBars(minimalDocument(), [
        {},
        { tempoChanges: [{ position: [0, 1], bpm: 120, label: 'a tempo' }] },
      ]),
    );
  });
});

describe('fermatas: positioned, master-bar level (decision Q-E)', () => {
  const FERMATAS = ['masterBars', 0, 'fermatas'];
  /** One 4/4 bar: guitar quarter notes and a piano staff with a half rest and a half note. */
  function withFermatas(fermatas: unknown): MhdDocument {
    const doc = documentWith([
      track('guitar', [
        guitarStaff([
          bar([
            beat(4, [note({ string: 1, fret: 0 })]),
            beat(4, [note({ string: 1, fret: 2 })]),
            beat(4, [note({ string: 1, fret: 3 })]),
            beat(4, [note({ string: 1, fret: 5 })]),
          ]),
        ]),
      ]),
    ]);
    Object.assign(doc.masterBars[0] ?? {}, { fermatas });
    return doc;
  }

  it('accepts a standard fermata, short and long types and several fermatas', () => {
    expectClean(withFermatas([{ position: [0, 1] }]));
    expectClean(withFermatas([{ position: [1, 4], type: 'short' }]));
    expectClean(withFermatas([{ position: [3, 4], type: 'long' }]));
    expectClean(
      withFermatas([
        { position: [1, 4], type: 'short' },
        { position: [1, 2] },
        { position: [3, 4], type: 'long' },
      ]),
    );
  });

  it('rejects an empty list, unknown keys, unknown types and unreduced positions', () => {
    expectIssue(withFermatas([]), 'schema.too_small', FERMATAS);
    expectIssue(withFermatas([{ position: [0, 1], length: 2 }]), 'schema.unrecognized_keys', [
      ...FERMATAS,
      0,
    ]);
    expectIssue(withFermatas([{ position: [0, 1], type: 'medium' }]), 'schema.invalid_value', [
      ...FERMATAS,
      0,
      'type',
    ]);
    expectIssue(withFermatas([{ position: [2, 4] }]), 'schema.custom', [
      ...FERMATAS,
      0,
      'position',
    ]);
    expectIssue(withFermatas([{ position: [1, 1] }]), 'schema.custom', [
      ...FERMATAS,
      0,
      'position',
    ]);
  });

  it('rejects the removed `fermata: true` flag as an unknown key', () => {
    const doc = minimalDocument();
    Object.assign(doc.masterBars[0] ?? {}, { fermata: true });
    expectIssue(doc, 'schema.unrecognized_keys', ['masterBars', 0]);
  });

  it('reports equal or decreasing positions with positions-not-increasing', () => {
    const doc = withFermatas([{ position: [1, 2] }, { position: [1, 2] }, { position: [1, 4] }]);
    expectIssue(doc, ISSUE_CODES.positionsNotIncreasing, [...FERMATAS, 1, 'position']);
    expectIssue(doc, ISSUE_CODES.positionsNotIncreasing, [...FERMATAS, 2, 'position']);
    expect(issuesOf(doc).filter((i) => i.code === ISSUE_CODES.positionsNotIncreasing)).toHaveLength(
      2,
    );
  });

  it('warns when no beat of any voice starts at the position', () => {
    const doc = withFermatas([{ position: [1, 8] }, { position: [1, 2] }]);
    const result = validateDocument(doc);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.fermataNotOnBeat,
        path: [...FERMATAS, 0, 'position'],
        severity: 'warning',
      }),
    ]);
  });

  it('counts beats of every track, staff and voice, and rests', () => {
    // Guitar plays a whole note; the piano has a dotted half rest and a quarter note at 3/4.
    const doc = documentWith([
      track('guitar', [guitarStaff([bar([beat(1, [note({ string: 1, fret: 0 })])])])]),
      {
        ...track('piano', [
          pitchStaff([
            bar([{ ...rest(2), duration: { value: 2, dots: 1 } }, beat(4, [note({ pitch: 60 })])]),
          ]),
        ]),
      },
    ]);
    Object.assign(doc.masterBars[0] ?? {}, { fermatas: [{ position: [3, 4] }] });
    expectClean(doc);
    // A rest starts at 0 in a second voice of the guitar: the rest counts as a beat.
    const restDoc = minimalDocument();
    const guitarBar = restDoc.tracks[0]?.staves[0]?.bars[0];
    guitarBar?.voices.push({ id: testId(), beats: [rest(2), rest(2)] });
    Object.assign(restDoc.masterBars[0] ?? {}, { fermatas: [{ position: [1, 2] }] });
    expectClean(restDoc);
  });

  it('does not count grace beats as beat starts', () => {
    // A 16th grace beat before the second half note has no time of its own: the half note still
    // starts at [1, 2]. If the grace took time, it would start at [9, 16]; that is no beat start.
    const doc = documentWith([
      track('guitar', [
        guitarStaff([
          bar([
            beat(2, [note({ string: 1, fret: 0 })]),
            beat(16, [note({ string: 1, fret: 2 })], { grace: 'beforeBeat' }),
            beat(2, [note({ string: 1, fret: 3 })]),
          ]),
        ]),
      ]),
    ]);
    Object.assign(doc.masterBars[0] ?? {}, {
      fermatas: [{ position: [1, 2] }, { position: [9, 16] }],
    });
    const issues = issuesOf(doc);
    expect(issues).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.fermataNotOnBeat,
        path: [...FERMATAS, 1, 'position'],
      }),
    ]);
  });

  it('measures positions against the nominal bar length in a pickup bar', () => {
    // Pickup of one quarter in 4/4: its only beat starts at 0; [1, 4] is after the pickup content.
    const doc = documentWith([
      track('guitar', [guitarStaff([bar([beat(4, [note({ string: 1, fret: 0 })])])])]),
    ]);
    Object.assign(doc.masterBars[0] ?? {}, { isAnacrusis: true, fermatas: [{ position: [0, 1] }] });
    expectClean(doc);
    Object.assign(doc.masterBars[0] ?? {}, { fermatas: [{ position: [1, 4] }] });
    expectIssue(doc, ISSUE_CODES.fermataNotOnBeat, [...FERMATAS, 0, 'position'], 'warning');
  });
});

describe('Bar.ottava: display-only octave line (decision Q-D)', () => {
  const OTTAVA = ['tracks', 0, 'staves', 0, 'bars', 0, 'ottava'];

  it('accepts an ottava on a non-percussion staff with standard notation', () => {
    const doc = documentWith([
      track('piano', [pitchStaff([bar([beat(1, [note({ pitch: 84 })])], { ottava: '8va' })])]),
    ]);
    expectClean(doc);
  });

  it('warns on a staff without standard notation', () => {
    const staff = pitchStaff([bar([beat(1, [note({ pitch: 60 })])], { ottava: '8vb' })], {
      display: { standard: false, tab: false, slash: true, numbered: false },
    });
    const doc = documentWith([track('synth', [staff])]);
    const result = validateDocument(doc);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.ottavaNotDisplayed,
        path: OTTAVA,
        severity: 'warning',
      }),
    ]);
  });

  it('warns on a percussion staff', () => {
    const doc = documentWith([
      track(
        'drums',
        [pitchStaff([bar([beat(1, [note({ pitch: 36 })])], { ottava: '15ma' })])],
        true,
      ),
    ]);
    expectIssue(doc, ISSUE_CODES.ottavaNotDisplayed, OTTAVA, 'warning');
    expect(validateDocument(doc).valid).toBe(true);
  });
});
