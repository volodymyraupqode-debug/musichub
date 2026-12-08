// Test support: hand-written MHD v1 documents for the GP7 export (ADR-0002 A44–A48). Each one is a
// valid document that isolates export rules: channels, left-out tracks (K11), slurs (including the
// order that crashes alphaTab's writer), and the known losses. Not part of the build.
import type { MhdDocument, Note, Track } from '@musichub/music-model';
import { createBuilder } from './mhd-builder.js';

const GUITAR_TUNING = [64, 59, 55, 50, 45, 40];
const BASS_TUNING = [43, 38, 33, 28];
const tabAndStandard = { standard: true, tab: true, slash: false, numbered: false };

/**
 * A band: a two-staff guitar (slurs forward, across the bar line and one from the second staff to
 * the first, tenuto with accent, ottava), a 4-string bass, drums with the A12 half-open hi-hat on
 * GM 42, and a piano (no strings: left out, K11). An unplaced fermata on bar 2.
 */
export function bandDocument(): MhdDocument {
  const b = createBuilder('EX');
  const masterBars = [b.firstBar(), b.masterBar({ fermatas: [{ position: [1, 8] }] })];
  const fret = (string: number, value: number, fields: Partial<Note> = {}): Note =>
    b.note({ string, fret: value, ...fields });
  const [g1, g2, g3, g4] = [0, 2, 3, 5].map((value) => fret(2, value)) as [Note, Note, Note, Note];
  const [g5, g6] = [7, 8].map((value) => fret(2, value)) as [Note, Note];
  const accented = fret(1, 0, { effects: { accent: 'normal', tenuto: true } });
  const [low1, low2] = [3, 5].map((value) => fret(5, value)) as [Note, Note];
  const guitarStaff = (bars: ReturnType<typeof b.bar>[]) =>
    b.staff(bars, {
      display: tabAndStandard,
      stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 },
      transpositionPitch: -12,
    });
  const upper = guitarStaff([
    b.bar([[g1, g2, g3, g4].map((note) => b.beat([note]))]),
    b.bar([[g5, g6, accented, fret(1, 3)].map((note) => b.beat([note]))], { ottava: '8va' }),
  ]);
  const lower = guitarStaff([
    b.bar([[low1, low2, fret(5, 7), fret(5, 8)].map((note) => b.beat([note]))]),
    b.bar([[0, 1, 2, 3].map(() => b.beat([fret(6, 0)]))]),
  ]);
  const slur = (from: Note, to: Note) => ({ id: b.id(), from: from.id, to: to.id });
  const guitar = b.track('Guitar', [upper, lower], {
    instrument: { family: 'guitar', midiProgram: 25, percussion: false },
    slurs: [
      slur(g1, g3), // forward, in one voice
      slur(g4, g5), // across the bar line
      slur(low1, g4), // from the second staff to the first: crashes alphaTab's writer (A46)
    ],
  });
  const bass = b.track(
    'Bass',
    [
      b.staff(
        [
          b.bar([[0, 1, 2, 3].map(() => b.beat([fret(4, 0)]))]),
          b.bar([[0, 1, 2, 3].map(() => b.beat([fret(3, 2)]))]),
        ],
        {
          display: tabAndStandard,
          stringed: { tuning: BASS_TUNING, capo: 0, fretCount: 24 },
          transpositionPitch: -12,
        },
      ),
    ],
    { color: 'track.2', instrument: { family: 'bass', midiProgram: 33, percussion: false } },
  );
  const drum = (pitch: number, drumTechnique?: Note['drumTechnique']): Note =>
    b.note(drumTechnique ? { pitch, drumTechnique } : { pitch });
  const drums = b.track(
    'Drums',
    [
      b.staff([
        b.bar([
          [
            b.beat([drum(42, 'halfOpen'), drum(36)]),
            b.beat([drum(38)]),
            b.beat([drum(42)]),
            b.beat([drum(38)]),
          ],
        ]),
        b.bar([[b.beat([drum(36)]), b.beat([drum(38)]), b.beat([drum(36)]), b.beat([drum(38)])]]),
      ]),
    ],
    { color: 'track.3', instrument: { family: 'drums', midiProgram: 0, percussion: true } },
  );
  const piano = b.track('Piano', [b.staff([b.bar([b.quarters(60)]), b.bar([b.quarters(64)])])], {
    color: 'track.4',
  });
  return b.document(masterBars, [guitar, bass, drums, piano], {
    meta: { title: 'Export band', artist: 'MusicHub test fixture' },
  });
}

/** Only tracks without strings (flute, horn in F): no track can be written (A45). */
export function unstrungDocument(): MhdDocument {
  const b = createBuilder('UN');
  const flute = b.track('Flute', [b.staff([b.bar([b.quarters(72)])])], {
    instrument: { family: 'woodwinds', midiProgram: 73, percussion: false },
  });
  const horn = b.track(
    'Horn in F',
    [b.staff([b.bar([b.quarters(60)])], { transpositionPitch: -7 })],
    {
      color: 'track.2',
      instrument: { family: 'brass', midiProgram: 60, percussion: false },
    },
  );
  return b.document([b.firstBar()], [flute, horn]);
}

/**
 * `count` one-bar guitar tracks (a percussion track first), with the programs given in document
 * order (cycled). Exercises the A44 channel plan: pairs up to 7 melodic tracks, single channels
 * for 8–15, sharing or leaving out from the 16th.
 */
export function manyGuitarsDocument(count: number, programs: readonly number[]): MhdDocument {
  const b = createBuilder('MG');
  const guitar = (index: number): Track =>
    b.track(
      `Guitar ${index + 1}`,
      [
        b.staff(
          [b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ string: 3, fret: index % 12 })]))])],
          {
            display: tabAndStandard,
            stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 },
            transpositionPitch: -12,
          },
        ),
      ],
      {
        instrument: {
          family: 'guitar',
          midiProgram: programs[index % programs.length] ?? 25,
          percussion: false,
        },
      },
    );
  const drums = b.track(
    'Drums',
    [b.staff([b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ pitch: 36 })]))])])],
    {
      instrument: { family: 'drums', midiProgram: 0, percussion: true },
    },
  );
  return b.document([b.firstBar()], [drums, ...Array.from({ length: count }, (_, i) => guitar(i))]);
}

/**
 * A guitar repeat of `highest` passes: endings 1 … highest − 1 on one bar, `highest` on the next
 * (like the Render Score's endings document). alphaTab 1.9.0's GP7 writer drops every ending of a
 * bar whose mask has bit 31 set (ending 32), so `highest = 32` cannot be exported (A47).
 */
export function guitarEndingsDocument(highest: number): MhdDocument {
  const b = createBuilder('GE');
  const passes = Array.from({ length: highest - 1 }, (_, index) => index + 1) as [
    number,
    ...number[],
  ];
  const masterBars = [
    b.firstBar({ repeatStart: true }),
    b.masterBar({ alternateEndings: passes, repeatEnd: { count: highest } }),
    b.masterBar({ alternateEndings: [highest] }),
    b.masterBar(),
  ];
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        masterBars.map((_, index) =>
          b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ string: 2, fret: index })]))]),
        ),
        {
          display: tabAndStandard,
          stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 },
          transpositionPitch: -12,
        },
      ),
    ],
    { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
  );
  return b.document(masterBars, [guitar]);
}

const DROP_D = [64, 59, 55, 50, 45, 38];
const BASS_5 = [43, 38, 33, 28, 23];

/**
 * GP7 feature coverage (the GP7 compatibility matrix, MUSIC_ENGINE.md §4.4): a guitar, a 5-string
 * bass and drums carrying the notation the export can write. Guitar: drop-D tuning, capo 2, written
 * an octave up; chords, dotted values, a triplet, ties, before-beat and on-beat graces, slides,
 * hammer-on, bends, vibrato, a natural harmonic, palm mute, let ring, dead and ghost notes,
 * staccato, accents, a tenuto, both hands' fingering, dynamics, text, lyrics, a second voice, beat
 * effects (tremolo picking, pick stroke, brush, tap, whammy, fade-in, crescendo, beat vibrato), a
 * trill and an ottava. Structure: tempo, key and time-signature changes, triplet feel, a section, a
 * repeat with two alternate endings, segno and D.S. al Fine with Fine, a fermata.
 */
export function gp7FeatureDocument(): MhdDocument {
  const b = createBuilder('GF');
  const d = b.duration;
  const n = (string: number, fret: number, fields: Partial<Note> = {}) =>
    b.note({ string, fret, ...fields });
  const masterBars = [
    b.firstBar({
      tempoChanges: [
        { position: [0, 1], bpm: 100 },
        { position: [1, 2], bpm: 120 },
      ],
      section: { letter: 'A', text: 'Intro' },
      direction: 'segno',
    }),
    b.masterBar({
      repeatStart: true,
      keySignature: { fifths: 1, mode: 'major' },
      tripletFeel: '8th',
    }),
    b.masterBar({ alternateEndings: [1], repeatEnd: { count: 2 } }),
    b.masterBar({
      alternateEndings: [2],
      timeSignature: { numerator: 3, denominator: 4 },
      fermatas: [{ position: [0, 1] }],
      direction: 'fine',
    }),
    b.masterBar({ timeSignature: { numerator: 4, denominator: 4 }, tripletFeel: 'none' }),
    b.masterBar({ direction: 'dalSegnoAlFine' }),
  ];
  const triplet = { value: 8, dots: 0, tuplet: { actual: 3, normal: 2 } } as const;
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        [
          b.bar([
            [
              b.beat(
                [
                  n(6, 0, { effects: { fingering: { left: 0, right: 'p' } } }),
                  n(5, 2, { effects: { fingering: { left: 1, right: 'i' } } }),
                  n(4, 2, { effects: { fingering: { left: 2, right: 'm' } } }),
                ],
                { dynamic: 'mf', text: 'chord' },
              ),
              b.beat([n(3, 2, { effects: { accent: 'normal' } })], { duration: d(8, 1) }),
              b.beat([n(2, 3, { effects: { tenuto: true } })], { duration: d(16) }),
              b.beat([n(1, 0)], { duration: triplet }),
              b.beat([n(1, 2)], { duration: triplet }),
              b.beat([n(1, 3)], { duration: triplet }),
              b.beat([n(2, 5)], { grace: 'beforeBeat', duration: d(16) }),
              b.beat([n(2, 7)], { lyrics: ['la'] }),
            ],
          ]),
          b.bar([
            [
              b.beat([n(3, 4)]),
              b.beat([n(3, 4, { tiedFromPrevious: true })]),
              b.beat([n(4, 5, { effects: { slideOut: 'shift' } })]),
              b.beat([n(4, 7, { effects: { hammerPullOrigin: true } })], { lyrics: ['da'] }),
            ],
            [b.beat([n(6, 3)], { duration: d(2) }), b.beat([n(6, 5)], { duration: d(2) })],
          ]),
          b.bar([
            [
              b.beat([
                n(2, 7, {
                  effects: {
                    bend: [
                      { offset: 0, value: 0 },
                      { offset: 30, value: 4 },
                      { offset: 60, value: 4 },
                    ],
                  },
                }),
              ]),
              b.beat([n(1, 7, { effects: { vibrato: 'wide' } })]),
              b.beat([n(3, 12, { effects: { harmonic: { type: 'natural', fret: 12 } } })]),
              b.beat([n(5, 3, { effects: { palmMute: true, staccato: true } })], {
                dynamic: 'f',
              }),
            ],
          ]),
          b.bar(
            [
              [
                b.beat([n(4, 0, { effects: { deadNote: true } })], { dynamic: 'p' }),
                b.beat([n(3, 2, { effects: { ghost: true } })]),
                b.beat([n(2, 3, { effects: { letRing: true, accent: 'heavy' } })]),
              ],
            ],
            { ottava: '8va' },
          ),
          b.bar([
            [
              b.beat([n(1, 5)], { effects: { tremoloPicking: 16 } }),
              b.beat([n(3, 2), n(2, 3), n(1, 2)], { effects: { pickStroke: 'down' } }),
              b.beat([n(3, 2), n(2, 3), n(1, 2)], {
                effects: { brush: { direction: 'up', duration: d(32) } },
              }),
              b.beat([n(1, 12)], { effects: { tap: true } }),
            ],
          ]),
          b.bar([
            [
              b.beat([n(3, 7)], { effects: { fadeIn: true, vibrato: 'slight' } }),
              b.beat([n(2, 8)], { effects: { crescendo: 'crescendo' } }),
              b.beat([n(2, 5, { effects: { trill: { fret: 7, speed: 16 } } })]),
              b.beat([n(3, 7)], {
                grace: 'onBeat',
                duration: d(16),
              }),
              b.beat([n(3, 9)], {
                effects: {
                  whammy: [
                    { offset: 0, value: 0 },
                    { offset: 60, value: -4 },
                  ],
                },
              }),
            ],
          ]),
        ],
        {
          display: tabAndStandard,
          stringed: { tuning: DROP_D, capo: 2, fretCount: 24 },
          transpositionPitch: -12,
        },
      ),
    ],
    { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
  );
  const bassBar = (fret: number, fields: Parameters<typeof b.beat>[1] = {}) =>
    b.bar([[0, 1, 2, 3].map(() => b.beat([n(4, fret)], fields))]);
  const bass = b.track(
    'Bass',
    [
      b.staff(
        [
          bassBar(3),
          bassBar(5),
          bassBar(7),
          b.bar([[0, 1, 2].map(() => b.beat([n(5, 5)]))]),
          b.bar([
            [
              b.beat([n(3, 5)], { effects: { slap: true } }),
              b.beat([n(2, 7)], { effects: { pop: true } }),
              b.beat([n(3, 5)]),
              b.beat([n(3, 5)]),
            ],
          ]),
          bassBar(0),
        ],
        {
          display: tabAndStandard,
          stringed: { tuning: BASS_5, capo: 0, fretCount: 24 },
          transpositionPitch: -12,
        },
      ),
    ],
    { color: 'track.2', instrument: { family: 'bass', midiProgram: 33, percussion: false } },
  );
  const drum = (pitch: number, drumTechnique?: Note['drumTechnique']): Note =>
    b.note(drumTechnique ? { pitch, drumTechnique } : { pitch });
  const kit = (beats: Note[][], count = 4) =>
    b.bar([beats.slice(0, count).map((notes) => b.beat(notes))]);
  const groove = () => [
    [drum(36), drum(42)],
    [drum(38), drum(42)],
    [drum(36), drum(46)],
    [drum(38)],
  ];
  const drums = b.track(
    'Drums',
    [
      b.staff([
        kit(groove()),
        kit([[drum(36), drum(49, 'choke')], [drum(38, 'rimshot')], [drum(51, 'edge')], [drum(37)]]),
        kit(groove()),
        kit(groove(), 3),
        kit([[drum(36), drum(44)], [drum(38)], [drum(53)], [drum(57)]]),
        kit(groove()),
      ]),
    ],
    { color: 'track.3', instrument: { family: 'drums', midiProgram: 0, percussion: true } },
  );
  return b.document(masterBars, [guitar, bass, drums], {
    meta: { title: 'GP7 features', artist: 'MusicHub test fixture', subtitle: 'coverage' },
  });
}

/**
 * Staff transposition (MUSIC_ENGINE.md §4.4): a two-staff guitar whose staves are both written an
 * octave up (one value per track, which GP7 can hold), and a two-staff guitar whose staves differ
 * (GP7 cannot hold that: reported on export).
 */
export function staffTranspositionDocument(): MhdDocument {
  const b = createBuilder('ST');
  const staff = (transpositionPitch: number | undefined, fret: number) =>
    b.staff([b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ string: 3, fret })]))])], {
      display: tabAndStandard,
      stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 },
      ...(transpositionPitch === undefined ? {} : { transpositionPitch }),
    });
  const guitar = (name: string, first: number | undefined, second: number | undefined) =>
    b.track(name, [staff(first, 2), staff(second, 5)], {
      instrument: { family: 'guitar', midiProgram: 25, percussion: false },
    });
  return b.document(
    [b.firstBar()],
    [guitar('Same octave', -12, -12), guitar('Different', -12, undefined)],
  );
}

/**
 * GP7 technique variants (the compatibility matrix): a pickup bar, a minor key, a tempo label,
 * every harmonic type, both slides in and the other slides out, three voices, double dots, a 5:4
 * tuplet, tremolo picking 8 and 32, a decrescendo, a brush without a span, ppp and fff, every meta
 * field, a short name, a mixer volume and pan, and an instrument bank.
 */
export function gp7VariantsDocument(): MhdDocument {
  const b = createBuilder('GV');
  const d = b.duration;
  const n = (string: number, fret: number, fields: Partial<Note> = {}) =>
    b.note({ string, fret, ...fields });
  const harmonic = (type: NonNullable<NonNullable<Note['effects']>['harmonic']>['type']) =>
    b.beat([n(3, 7, { effects: { harmonic: { type, fret: 12 } } })], { duration: d(8) });
  const quintuplet = { value: 16, dots: 0, tuplet: { actual: 5, normal: 4 } } as const;
  const masterBars = [
    b.firstBar({
      timeSignature: { numerator: 4, denominator: 4 },
      keySignature: { fifths: -3, mode: 'minor' },
      tempoChanges: [{ position: [0, 1], bpm: 90, label: 'Slowly' }],
      isAnacrusis: true,
    }),
    b.masterBar(),
    b.masterBar(),
    b.masterBar(),
  ];
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        [
          b.bar([[b.beat([n(1, 3)], { dynamic: 'ppp' })]]),
          b.bar([
            [
              harmonic('natural'),
              harmonic('artificial'),
              harmonic('pinch'),
              harmonic('tap'),
              harmonic('semi'),
              harmonic('feedback'),
              b.beat([n(2, 5, { effects: { slideIn: 'intoFromBelow' } })], { duration: d(8) }),
              b.beat([n(2, 7, { effects: { slideIn: 'intoFromAbove' } })], { duration: d(8) }),
            ],
            [b.beat([n(6, 0)], { duration: d(1) })],
            [b.beat([n(5, 0)], { duration: d(2, 2) }), b.beat([n(5, 2)], { duration: d(8) })],
          ]),
          b.bar([
            [
              b.beat([n(3, 5, { effects: { slideOut: 'legato' } })]),
              b.beat([n(3, 7, { effects: { slideOut: 'outUp' } })]),
              b.beat([n(3, 9, { effects: { slideOut: 'outDown' } })]),
              ...[0, 2, 3, 5, 7].map((fret) => b.beat([n(1, fret)], { duration: quintuplet })),
            ],
          ]),
          b.bar([
            [
              b.beat([n(1, 5)], { effects: { tremoloPicking: 8 }, dynamic: 'fff' }),
              b.beat([n(1, 5)], { effects: { tremoloPicking: 32 } }),
              b.beat([n(3, 2), n(2, 3)], { effects: { brush: { direction: 'down' } } }),
              b.beat([n(2, 3)], { effects: { crescendo: 'decrescendo' } }),
            ],
          ]),
        ],
        { display: tabAndStandard, stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 } },
      ),
    ],
    {
      shortName: 'Gtr.',
      mixer: { volume: 0.5, pan: -0.5, mute: false, solo: false },
      instrument: { family: 'guitar', midiProgram: 27, bank: 8, percussion: false },
    },
  );
  return b.document(masterBars, [guitar], {
    meta: {
      title: 'GP7 variants',
      subtitle: 'Every field',
      artist: 'MusicHub test fixture',
      album: 'Fixtures',
      composer: 'MusicHub project',
      lyricist: 'Nobody',
      transcriber: 'MusicHub',
      copyright: 'Own work',
      notes: 'Notes about the score',
    },
  });
}

/**
 * Custom drum-kit pieces and percussion ottava (MUSIC_ENGINE.md §4.4): drums with GM keys alphaTab
 * has no piece for, three whose number belongs to a built-in piece (91 rim shot, 92 half-open
 * hi-hat, 126 ride middle) and one whose number is free (27), the built-in rim shot itself
 * (38 + rimshot, input 91), and kick and snare under an 8va; a guitar with its own 8va bar.
 * `order` reverses the custom notes (the allocation must not depend on it).
 */
export function percussionKitDocument(order: 'forward' | 'reverse' = 'forward'): MhdDocument {
  const b = createBuilder('PK');
  const drum = (pitch: number, drumTechnique?: Note['drumTechnique']) =>
    b.beat([b.note(drumTechnique ? { pitch, drumTechnique } : { pitch })]);
  const custom = [91, 92, 126, 27];
  const customs = (order === 'forward' ? custom : [...custom].reverse()).map((key) => drum(key));
  const drums = b.track(
    'Drums',
    [
      b.staff([
        b.bar([customs]),
        b.bar([[drum(38, 'rimshot'), drum(38), drum(36), drum(42)]]),
        b.bar([[drum(36), drum(38), drum(36), drum(38)]], { ottava: '8va' }),
      ]),
    ],
    { instrument: { family: 'drums', midiProgram: 0, percussion: true } },
  );
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        [
          b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ string: 2, fret: 1 })]))]),
          b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ string: 2, fret: 3 })]))]),
          b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ string: 1, fret: 0 })]))], {
            ottava: '8va',
          }),
        ],
        { display: tabAndStandard, stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 } },
      ),
    ],
    { color: 'track.2', instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
  );
  return b.document([b.firstBar(), b.masterBar(), b.masterBar()], [drums, guitar], {
    meta: { title: 'Percussion kit' },
  });
}
