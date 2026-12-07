// Test support: hand-written MHD v1 documents for the Render Score adapter (PR 4b). Each one is a
// valid document that isolates one mapping rule; `render/intent.test.ts` states the expected
// alphaTab result independently. Not part of the build.
import type { MhdDocument, Note } from '@musichub/music-model';
import { createBuilder } from './mhd-builder.js';

const STANDARD_TUNING = [64, 59, 55, 50, 45, 40];

/** B♭ clarinet, horn in F, guitar and piano; concert B major, then F major (A22). */
export function transposingDocument(): MhdDocument {
  const b = createBuilder('TR');
  const masterBars = [
    b.firstBar({ keySignature: { fifths: 5, mode: 'major' } }),
    b.masterBar({ keySignature: { fifths: -1, mode: 'major' } }),
  ];
  const clarinet = b.track(
    'Clarinet in B♭',
    [
      b.staff(
        [
          b.bar([
            [
              b.beat([b.note({ pitch: 71, spelling: { step: 'B', alter: 0 } })]),
              b.beat([b.note({ pitch: 70, spelling: { step: 'A', alter: 1 } })]),
              b.beat([b.note({ pitch: 70, spelling: { step: 'B', alter: -1 } })]),
              b.beat([b.note({ pitch: 72 })]),
            ],
          ]),
          b.bar([
            [
              b.beat([b.note({ pitch: 65, spelling: { step: 'F', alter: 0 } })]),
              b.beat([b.note({ pitch: 70, spelling: { step: 'B', alter: -1 } })]),
              // A spelling that does not match the pitch: alphaTab's default spelling is used.
              b.beat([b.note({ pitch: 60, spelling: { step: 'D', alter: 0 } })]),
              b.pitched(67),
            ],
          ]),
        ],
        { transpositionPitch: -2 },
      ),
    ],
    { instrument: { family: 'woodwinds', midiProgram: 71, percussion: false } },
  );
  const horn = b.track(
    'Horn in F',
    [b.staff([b.bar([b.quarters(65)]), b.bar([b.quarters(60)])], { transpositionPitch: -7 })],
    {
      instrument: { family: 'brass', midiProgram: 60, percussion: false },
    },
  );
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        [
          b.bar([[0, 1, 2, 3].map((fret) => b.beat([b.note({ string: 2, fret })]))]),
          b.bar([[0, 1, 2, 3].map((fret) => b.beat([b.note({ string: 6, fret })]))]),
        ],
        {
          display: { standard: true, tab: true, slash: false, numbered: false },
          stringed: { tuning: STANDARD_TUNING, capo: 2, fretCount: 24 },
          transpositionPitch: -12,
        },
      ),
    ],
    { instrument: { family: 'guitar', midiProgram: 24, percussion: false } },
  );
  const piano = b.track('Piano', [b.staff([b.bar([b.quarters(60)]), b.bar([b.quarters(62)])])]);
  return b.document(masterBars, [clarinet, horn, guitar, piano]);
}

/** A23: one mark in one voice; a voice absent from a bar keeps its state; staves independent. */
export function dynamicsDocument(): MhdDocument {
  const b = createBuilder('DY');
  const masterBars = [b.firstBar(), b.masterBar(), b.masterBar()];
  const upper = b.staff([
    b.bar([
      [b.pitched(72), b.pitched(72, { dynamic: 'p' }), b.pitched(72), b.pitched(72)],
      [b.pitched(60), b.pitched(60), b.pitched(60), b.pitched(60)],
    ]),
    b.bar([b.quarters(72)]),
    b.bar([
      b.quarters(72),
      [b.pitched(60, { dynamic: 'ff' }), b.pitched(60), b.pitched(60), b.pitched(60)],
    ]),
  ]);
  const lower = b.staff([
    b.bar([b.quarters(48)]),
    b.bar([b.quarters(48)]),
    b.bar([b.quarters(48)]),
  ]);
  return b.document(masterBars, [b.track('Piano', [upper, lower])]);
}

/** A3: an ottava line on every beat (grace beats too) of its bar only. */
export function ottavaDocument(): MhdDocument {
  const b = createBuilder('OT');
  const masterBars = [b.firstBar(), b.masterBar(), b.masterBar()];
  const piano = b.track('Piano', [
    b.staff([
      b.bar(
        [
          [
            b.pitched(84, { grace: 'beforeBeat', duration: b.duration(8) }),
            b.pitched(86),
            b.pitched(88),
            b.pitched(89),
            b.pitched(91),
          ],
          [b.pitched(72, { duration: b.duration(2) }), b.pitched(74, { duration: b.duration(2) })],
        ],
        { ottava: '8va' },
      ),
      b.bar([b.quarters(72)]),
      b.bar([b.quarters(36)], { ottava: '15mb' }),
    ]),
  ]);
  const tabOnly = b.track(
    'Guitar (tab only)',
    [
      b.staff(
        [
          b.bar([[0, 1, 2, 3].map((fret) => b.beat([b.note({ string: 1, fret })]))], {
            ottava: '8va',
          }),
          b.bar([[0, 1, 2, 3].map((fret) => b.beat([b.note({ string: 1, fret })]))]),
          b.bar([[0, 1, 2, 3].map((fret) => b.beat([b.note({ string: 1, fret })]))]),
        ],
        {
          display: { standard: false, tab: true, slash: false, numbered: false },
          stringed: { tuning: STANDARD_TUNING, capo: 0, fretCount: 24 },
          transpositionPitch: -12,
        },
      ),
    ],
    { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
  );
  return b.document(masterBars, [piano, tabOnly]);
}

/** Percussion articulations: techniques, A12 half-open hi-hat, a lost technique, custom keys. */
export function percussionDocument(): MhdDocument {
  const b = createBuilder('PC');
  const drum = (pitch: number, drumTechnique?: Note['drumTechnique']): Note =>
    b.note(drumTechnique ? { pitch, drumTechnique } : { pitch });
  const masterBars = [b.firstBar(), b.masterBar(), b.masterBar()];
  const drums = b.track(
    'Drums',
    [
      b.staff([
        b.bar([
          [
            b.beat([drum(42, 'halfOpen'), drum(36)]),
            b.beat([drum(46, 'halfOpen')]),
            b.beat([drum(59, 'edge'), drum(38, 'rimshot')]),
            b.beat([drum(59), drum(40, 'rimshot')]),
          ],
        ]),
        b.bar([
          [
            b.beat([drum(51, 'edge')]),
            b.beat([drum(49, 'choke'), drum(42)]),
            b.beat([drum(27)]),
            b.beat([drum(91)]),
          ],
        ]),
        b.bar([[b.beat([drum(36)]), b.beat([drum(38)]), b.beat([drum(36)]), b.beat([drum(38)])]], {
          ottava: '8va',
        }),
      ]),
    ],
    { instrument: { family: 'drums', midiProgram: 0, percussion: true } },
  );
  return b.document(masterBars, [drums]);
}

/**
 * A repeat of `highest` passes: endings 1 … highest − 1 on one bar, `highest` on the next (A27).
 * Endings 9–32 are drawn without numbers; a document with an ending above 32 is not converted.
 */
export function endingsDocument(highest: number): MhdDocument {
  const b = createBuilder('EN');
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
  const piano = b.track('Piano', [
    b.staff(masterBars.map((_, index) => b.bar([b.quarters(60 + index)]))),
  ]);
  return b.document(masterBars, [piano]);
}

/** A21: overlapping, nested, chained, cross-bar, cross-voice and cross-staff slurs; shared ends. */
export function slursDocument(): MhdDocument {
  const b = createBuilder('SL');
  const masterBars = [b.firstBar(), b.masterBar()];
  const [a, bb, c, d] = [72, 74, 76, 77].map((pitch) => b.note({ pitch })) as [
    Note,
    Note,
    Note,
    Note,
  ];
  const [e, f] = [60, 62].map((pitch) => b.note({ pitch })) as [Note, Note];
  const [g, h, i, j] = [79, 77, 76, 74].map((pitch) => b.note({ pitch })) as [
    Note,
    Note,
    Note,
    Note,
  ];
  const [k, l, m, n] = [48, 50, 52, 53].map((pitch) => b.note({ pitch })) as [
    Note,
    Note,
    Note,
    Note,
  ];
  const upper = b.staff([
    b.bar([
      [a, bb, c, d].map((note) => b.beat([note])),
      [e, f].map((note) => b.beat([note], { duration: b.duration(2) })),
    ]),
    b.bar([[g, h, i, j].map((note) => b.beat([note]))]),
  ]);
  const lower = b.staff([
    b.bar([[k, l, m, n].map((note) => b.beat([note]))]),
    b.bar([b.quarters(48)]),
  ]);
  const slur = (from: Note, to: Note) => ({ id: b.id(), from: from.id, to: to.id });
  const slurs = [
    slur(a, c), // overlaps the next one
    slur(bb, d),
    slur(d, g), // chained to the previous one, across the bar line
    slur(e, h), // from voice 2 to voice 1
    slur(k, f), // from the lower staff to the upper staff
    slur(g, j), // contains the next one (nested)
    slur(h, i),
    slur(a, bb), // shares its start with the first slur: cannot be held
    slur(l, c), // shares its end with the first slur: cannot be held
  ] as [ReturnType<typeof slur>, ...ReturnType<typeof slur>[]];
  return b.document(masterBars, [b.track('Piano', [upper, lower], { slurs })]);
}

/** A20 tenuto, accents, fingering (A49), velocity and hands. */
export function articulationsDocument(): MhdDocument {
  const b = createBuilder('AR');
  const masterBars = [b.firstBar()];
  const upper = b.staff(
    [
      b.bar([
        [
          b.beat([b.note({ pitch: 72, effects: { tenuto: true } })]),
          b.beat([b.note({ pitch: 72, effects: { accent: 'normal', tenuto: true } })]),
          b.beat([b.note({ pitch: 72, effects: { accent: 'heavy', staccato: true } })]),
          b.beat([
            b.note({
              pitch: 72,
              velocity: 90,
              hand: 'left',
              effects: { fingering: { left: 2, right: 'i' } },
            }),
          ]),
        ],
      ]),
    ],
    { hand: 'right' },
  );
  const lower = b.staff([b.bar([b.quarters(48)])], { hand: 'left' });
  return b.document(masterBars, [b.track('Piano', [upper, lower])]);
}

/** A4: fermatas on a beat, off the tick grid, and where no beat starts. */
export function fermatasDocument(): MhdDocument {
  const b = createBuilder('FE');
  const masterBars = [
    b.firstBar({ fermatas: [{ position: [0, 1] }, { position: [1, 7] }] }),
    b.masterBar({ fermatas: [{ position: [1, 8] }, { position: [3, 4], type: 'long' }] }),
  ];
  return b.document(masterBars, [
    b.track('Piano', [b.staff([b.bar([b.quarters(60)]), b.bar([b.quarters(62)])])]),
  ]);
}

/** Grace groups, bends, whammy, effects alphaTab drops, a pre-bent spelled note, extensions. */
export function finishedDocument(): MhdDocument {
  const b = createBuilder('FI');
  const masterBars = [b.firstBar(), b.masterBar()];
  const grace = (fret: number, value: 8 | 16 | 32) =>
    b.beat([b.note({ string: 3, fret })], { grace: 'beforeBeat', duration: b.duration(value) });
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        [
          b.bar([
            [
              grace(2, 16),
              b.beat([b.note({ string: 3, fret: 4 })]),
              grace(2, 32),
              grace(3, 32),
              b.beat([b.note({ string: 3, fret: 5 })]),
              b.beat([
                b.note({
                  string: 2,
                  fret: 5,
                  effects: {
                    bend: [
                      { offset: 0, value: 0 },
                      { offset: 30, value: 4 },
                      { offset: 60, value: 4 },
                    ],
                  },
                }),
              ]),
              b.beat([
                b.note({
                  string: 2,
                  fret: 7,
                  effects: {
                    bend: [
                      { offset: 0, value: 0 },
                      { offset: 60, value: 4 },
                    ],
                  },
                }),
              ]),
            ],
          ]),
          b.bar([
            [
              b.beat(
                [
                  b.note({
                    string: 1,
                    fret: 5,
                    effects: {
                      bend: [
                        { offset: 0, value: 2 },
                        { offset: 60, value: 2 },
                      ],
                    },
                    spelling: { step: 'A', alter: 0 },
                  }),
                ],
                {
                  effects: {
                    whammy: [
                      { offset: 0, value: 0 },
                      { offset: 30, value: -4 },
                      { offset: 60, value: -4 },
                    ],
                  },
                },
              ),
              b.beat([b.note({ string: 1, fret: 7 })]),
              b.beat([b.note({ string: 1, fret: 8, effects: { slideOut: 'shift' } })]),
              b.beat([b.note({ string: 4, fret: 2, effects: { hammerPullOrigin: true } })]),
            ],
          ]),
        ],
        {
          display: { standard: true, tab: true, slash: false, numbered: false },
          stringed: { tuning: STANDARD_TUNING, capo: 0, fretCount: 22 },
          transpositionPitch: -12,
        },
      ),
    ],
    {
      color: 'track.7',
      mixer: { volume: 0.7, pan: -0.3, mute: false, solo: false },
      instrument: { family: 'guitar', midiProgram: 0, percussion: false },
    },
  );
  return b.document(masterBars, [guitar], { extensions: { 'acme.notes': { reviewed: true } } });
}

/**
 * A49: left-hand finger 0–5 on a guitar (0 open string / no finger, 1 index, 2 middle, 3 ring,
 * 4 little, 5 thumb), next to right-hand fingering and other effects, a note without fingering, and
 * 0 and 5 on a keyboard program (alphaTab draws keyboard fingering there and no mark for 0).
 */
export function fingeringDocument(): MhdDocument {
  const b = createBuilder('FG');
  const masterBars = [b.firstBar(), b.masterBar()];
  const left = (finger: 0 | 1 | 2 | 3 | 4 | 5, string: number, fret: number, extra = {}) =>
    b.beat([b.note({ string, fret, effects: { fingering: { left: finger }, ...extra } })]);
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        [
          b.bar([
            [
              left(0, 5, 0),
              b.beat([
                b.note({
                  string: 5,
                  fret: 2,
                  effects: { fingering: { left: 1, right: 'a' }, palmMute: true },
                }),
              ]),
              left(2, 4, 2),
              left(3, 3, 2),
            ],
          ]),
          b.bar([
            [
              left(4, 2, 3),
              left(5, 6, 3, { staccato: true }),
              b.beat([b.note({ string: 1, fret: 0 })]),
              b.beat([b.note({ string: 1, fret: 1, effects: { fingering: { right: 'm' } } })]),
            ],
          ]),
        ],
        {
          display: { standard: true, tab: true, slash: false, numbered: false },
          stringed: { tuning: STANDARD_TUNING, capo: 0, fretCount: 24 },
        },
      ),
    ],
    { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
  );
  const piano = b.track('Piano', [
    b.staff([
      b.bar([
        [
          b.beat([b.note({ pitch: 60, effects: { fingering: { left: 0 } } })]),
          b.beat([b.note({ pitch: 62, effects: { fingering: { left: 5 } } })]),
          b.pitched(64),
          b.pitched(65),
        ],
      ]),
      b.bar([b.quarters(67)]),
    ]),
  ]);
  return b.document(masterBars, [guitar, piano]);
}

/** Every synthetic document by golden name. */
export const RENDER_SYNTHETIC: Readonly<Record<string, () => MhdDocument>> = {
  transposing: transposingDocument,
  dynamics: dynamicsDocument,
  ottava: ottavaDocument,
  percussion: percussionDocument,
  'endings-10': () => endingsDocument(10),
  'endings-32': () => endingsDocument(32),
  slurs: slursDocument,
  articulations: articulationsDocument,
  fermatas: fermatasDocument,
  finished: finishedDocument,
  fingering: fingeringDocument,
};
