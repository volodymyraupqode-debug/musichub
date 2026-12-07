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
