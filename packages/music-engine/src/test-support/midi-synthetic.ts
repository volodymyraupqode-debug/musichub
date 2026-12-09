// Test support: hand-written MHD v1 documents for the MIDI export (ADR-0002 A50–A55). Each one is
// valid and isolates export rules whose expected values are worked out by hand in the tests. Not
// part of the build.
import type { MhdDocument, Note } from '@musichub/music-model';
import { createBuilder } from './mhd-builder.js';

const GUITAR_TUNING = [64, 59, 55, 50, 45, 40];

/**
 * The MIDI feature document. Played order 0, 1, 2, 1, 2, 3 (a repeat of bars 1–2):
 *
 * | bar | signature | key | tempo | played at (ticks) |
 * |---|---|---|---|---|
 * | 0 | 4/4 pickup, one quarter | C major | 120 | 0 |
 * | 1 | 4/4 | C major | 90 from its middle | 960, 7680 |
 * | 2 | 3/4 | 3 flats, minor | — | 4800, 11520 |
 * | 3 | 6/8 | (3 flats, minor) | 150 | 14400 (end 17280) |
 *
 * Piano (two staves, keyboard): bar 1 has an explicit velocity (100), a tie, a key struck again
 * while a second voice still holds it (62), and a pedal over both staves (OR rule: down at the
 * bar's start, up at its last beat); dynamics *p* in bar 2 and *ff* in bar 3. Guitar: transposed an
 * octave down, capo 2, a natural harmonic and a dead note. Drums: kick, snare, hi-hat.
 */
export function midiFeatureDocument(): MhdDocument {
  const b = createBuilder('MI');
  const masterBars = [
    b.firstBar({ isAnacrusis: true }),
    b.masterBar({ repeatStart: true, tempoChanges: [{ position: [1, 2], bpm: 90 }] }),
    b.masterBar({
      timeSignature: { numerator: 3, denominator: 4 },
      keySignature: { fifths: -3, mode: 'minor' },
      repeatEnd: { count: 2 },
    }),
    b.masterBar({
      timeSignature: { numerator: 6, denominator: 8 },
      tempoChanges: [{ position: [0, 1], bpm: 150 }],
    }),
  ];
  const dottedQuarter = b.duration(4, 1);
  const upper = b.staff([
    b.bar([[b.pitched(60)]]),
    b.bar(
      [
        [
          b.beat([b.note({ pitch: 64, velocity: 100 })]),
          b.pitched(62),
          b.pitched(67),
          b.beat([b.note({ pitch: 67, tiedFromPrevious: true })]),
        ],
        [b.pitched(62, { duration: b.duration(2) }), b.rest(2)],
      ],
      {
        sustainPedal: [
          { position: [0, 1], type: 'down' },
          { position: [1, 2], type: 'up' },
        ],
      },
    ),
    b.bar([[b.pitched(72, { dynamic: 'p' }), b.pitched(74), b.pitched(76)]]),
    b.bar([
      [
        b.pitched(72, { dynamic: 'ff', duration: dottedQuarter }),
        b.pitched(79, { duration: dottedQuarter }),
      ],
    ]),
  ]);
  const lower = b.staff([
    b.bar([[b.rest(4)]]),
    b.bar([[b.pitched(48, { duration: b.duration(1) })]], {
      sustainPedal: [
        { position: [1, 4], type: 'down' },
        { position: [3, 4], type: 'up' },
      ],
    }),
    b.bar([[b.pitched(43, { duration: b.duration(2, 1) })]]),
    b.bar([
      [b.pitched(36, { duration: dottedQuarter }), b.pitched(36, { duration: dottedQuarter })],
    ]),
  ]);
  const piano = b.track('Piano', [upper, lower], {
    instrument: { family: 'piano', midiProgram: 0, percussion: false },
    mixer: { volume: 0.8, pan: -0.5, mute: false, solo: false },
  });

  const fret = (string: number, value: number, fields: Partial<Note> = {}): Note =>
    b.note({ string, fret: value, ...fields });
  const guitar = b.track(
    'Guitar',
    [
      b.staff(
        [
          b.bar([[b.rest(4)]]),
          b.bar([
            [
              b.beat([fret(6, 0)]),
              b.beat([fret(1, 12, { effects: { harmonic: { type: 'natural' } } })]),
              b.beat([fret(3, 5, { effects: { deadNote: true } })]),
              b.beat([fret(2, 1)]),
            ],
          ]),
          b.bar([[b.beat([fret(4, 2)]), b.beat([fret(3, 2)]), b.beat([fret(2, 3)])]]),
          b.bar([[b.beat([fret(1, 0)], { duration: b.duration(2, 1) })]]),
        ],
        {
          display: { standard: true, tab: true, slash: false, numbered: false },
          stringed: { tuning: GUITAR_TUNING, capo: 2, fretCount: 24 },
          transpositionPitch: -12,
        },
      ),
    ],
    {
      instrument: { family: 'guitar', midiProgram: 27, percussion: false },
      mixer: { volume: 1, pan: 1, mute: false, solo: false },
    },
  );

  const drum = (pitch: number): Note => b.note({ pitch });
  const drums = b.track(
    'Drums',
    [
      b.staff([
        b.bar([[b.beat([drum(42)])]]),
        b.bar([
          [
            b.beat([drum(36), drum(42)]),
            b.beat([drum(42)]),
            b.beat([drum(38), drum(42)]),
            b.beat([drum(42)]),
          ],
        ]),
        b.bar([[b.beat([drum(36)]), b.beat([drum(38)]), b.beat([drum(38)])]]),
        b.bar([[b.beat([drum(49), drum(36)], { duration: b.duration(2, 1) })]]),
      ]),
    ],
    {
      instrument: { family: 'drums', midiProgram: 0, percussion: true },
      mixer: { volume: 0.9, pan: 0, mute: true, solo: false },
    },
  );
  return b.document(masterBars, [piano, guitar, drums], {
    meta: { title: 'MIDI features', copyright: '© MusicHub test fixture' },
  });
}

/** One guitar of four bars at 120 bpm: the smallest single-track file (tick and byte checks). */
export function midiGuitarDocument(): MhdDocument {
  const b = createBuilder('MG');
  const masterBars = [b.firstBar(), b.masterBar()];
  const guitar = b.track(
    'Guitar',
    [
      b.staff([
        b.bar([[b.pitched(64), b.pitched(67), b.pitched(71), b.pitched(76)]]),
        b.bar([[b.pitched(76, { duration: b.duration(1) })]]),
      ]),
    ],
    { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
  );
  return b.document(masterBars, [guitar], { meta: { title: 'MIDI guitar' } });
}

/**
 * `count` melodic tracks with the given programs in turn, plus one drum track: from the 16th
 * melodic track channels are shared (same program and bank) or the track is left out (A5).
 */
export function midiManyTracksDocument(count: number, programs: readonly number[]): MhdDocument {
  const b = createBuilder('MT');
  const masterBars = [b.firstBar()];
  const tracks = Array.from({ length: count }, (_, index) =>
    b.track(`Synth ${index + 1}`, [b.staff([b.bar([b.quarters(60 + (index % 12))])])], {
      instrument: {
        family: 'synth',
        midiProgram: programs[index % programs.length] ?? 0,
        percussion: false,
      },
    }),
  );
  const drums = b.track('Drums', [b.staff([b.bar([b.quarters(38)])])], {
    instrument: { family: 'drums', midiProgram: 0, percussion: true },
  });
  return b.document(masterBars, [drums, ...tracks], { meta: { title: 'Many tracks' } });
}
