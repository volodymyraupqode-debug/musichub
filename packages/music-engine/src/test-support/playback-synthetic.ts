// Test support: hand-written MHD documents for the Playback Score (PR 4c; ADR-0002 A5, A28, A29).
// Kept apart from the Render Score inputs, whose goldens are pinned. Not part of the build.
import type { Beat, MhdDocument, Track } from '@musichub/music-model';
import { createBuilder } from './mhd-builder.js';

const STANDARD_TUNING = [64, 59, 55, 50, 45, 40];

/** Brushes with and without a span, on a plain chord and on a triplet chord (P1). */
export function brushDocument(): MhdDocument {
  const b = createBuilder('BR');
  const chord = (fields: Partial<Omit<Beat, 'id' | 'notes'>>, frets = [0, 1, 2]) =>
    b.beat(
      frets.map((fret, index) => b.note({ string: index + 1, fret })),
      fields,
    );
  const triplet = { value: 8 as const, dots: 0 as const, tuplet: { actual: 3, normal: 2 } };
  return b.document(
    [b.firstBar()],
    [
      b.track(
        'Guitar',
        [
          b.staff(
            [
              b.bar([
                [
                  chord({ effects: { brush: { direction: 'down' } } }),
                  chord({ effects: { brush: { direction: 'up', duration: b.duration(16) } } }),
                  chord({ duration: triplet, effects: { brush: { direction: 'down' } } }, [0, 1]),
                  chord({ duration: triplet }),
                  chord({ duration: triplet }),
                  chord({ effects: { brush: { direction: 'up' } } }, [3, 3, 3]),
                ],
              ]),
            ],
            {
              display: { standard: true, tab: true, slash: false, numbered: false },
              stringed: { tuning: STANDARD_TUNING, capo: 0, fretCount: 24 },
              transpositionPitch: -12,
            },
          ),
        ],
        { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
      ),
    ],
  );
}

/**
 * 17 melodic and 2 percussion tracks: 15 melodic tracks with programs 0–14 take every melodic
 * channel; the 16th repeats program 3 (shares), the 17th has program 99 (excluded, A5).
 */
export function manyTracksDocument(): MhdDocument {
  const b = createBuilder('MT');
  const melodic = (program: number): Track =>
    b.track(`Program ${program}`, [b.staff([b.bar([b.quarters(48 + (program % 24))])])], {
      instrument: { family: 'piano', midiProgram: program, percussion: false },
    });
  const drums = (name: string): Track =>
    b.track(name, [b.staff([b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ pitch: 36 })]))])])], {
      instrument: { family: 'drums', midiProgram: 0, percussion: true },
    });
  const tracks = [
    ...[0, 1, 2, 3, 4, 5, 6].map(melodic),
    drums('Drums 1'),
    ...[7, 8, 9, 10, 11, 12, 13, 14].map(melodic),
    melodic(3),
    drums('Drums 2'),
    melodic(99),
  ];
  return b.document([b.firstBar()], tracks);
}

/** `count` melodic tracks with distinct programs, optionally one percussion track first. */
export function melodicTracksDocument(count: number, percussion = false): MhdDocument {
  const b = createBuilder('MC');
  const tracks: Track[] = [];
  if (percussion) {
    tracks.push(
      b.track(
        'Drums',
        [b.staff([b.bar([[0, 1, 2, 3].map(() => b.beat([b.note({ pitch: 38 })]))])])],
        {
          instrument: { family: 'drums', midiProgram: 0, percussion: true },
        },
      ),
    );
  }
  for (let i = 0; i < count; i++) {
    tracks.push(
      b.track(`Track ${i}`, [b.staff([b.bar([b.quarters(60)])])], {
        instrument: { family: 'piano', midiProgram: i, percussion: false },
      }),
    );
  }
  return b.document([b.firstBar()], tracks);
}

/**
 * The A10 pattern `|: 1 2 :| 3 4 :|` (bars 0–5): MHD plays 0 1 2 1 2 3 4 3 4 5, alphaTab
 * 0 1 2 1 2 3 4 1 2 1 2 3 4 5 (A29).
 */
export function repeatAfterRepeatDocument(): MhdDocument {
  const b = createBuilder('RR');
  return b.document(
    [
      b.firstBar(),
      b.masterBar({ repeatStart: true }),
      b.masterBar({ repeatEnd: { count: 2 } }),
      b.masterBar(),
      b.masterBar({ repeatEnd: { count: 2 } }),
      b.masterBar(),
    ],
    [b.track('Piano', [b.staff([0, 1, 2, 3, 4, 5].map((i) => b.bar([b.quarters(60 + i)])))])],
  );
}

export type PedalStaff = {
  /** Pitch per quarter of each bar (one voice, four quarters per bar). */
  bars: number[][];
  /** Pedal markings per bar index: [numerator, denominator, type]. */
  pedal?: Record<number, [number, number, 'down' | 'up'][]>;
};

/** A keyboard track (one or two staves) plus optional other tracks, with pedal markings. */
export function pedalDocument(
  staves: PedalStaff[],
  extra: { keyboard?: PedalStaff[]; guitar?: number[][] } = {},
): MhdDocument {
  const b = createBuilder('PD');
  const barCount = Math.max(...staves.map((staff) => staff.bars.length));
  const staffOf = (staff: PedalStaff) =>
    b.staff(
      staff.bars.map((pitches, barIndex) => {
        const pedal = staff.pedal?.[barIndex];
        return b.bar([pitches.map((pitch) => b.pitched(pitch))], {
          ...(pedal
            ? {
                sustainPedal: pedal.map(([n, d, type]) => ({
                  position: [n, d] as [number, number],
                  type,
                })),
              }
            : {}),
        });
      }),
    );
  const piano = (name: string, list: PedalStaff[]) =>
    b.track(name, list.map(staffOf), {
      instrument: { family: 'piano', midiProgram: 0, percussion: false },
    });
  const tracks: Track[] = [piano('Piano', staves)];
  if (extra.keyboard) tracks.push(piano('Piano 2', extra.keyboard));
  if (extra.guitar) {
    tracks.push(
      b.track(
        'Guitar',
        [b.staff(extra.guitar.map((pitches) => b.bar([pitches.map((pitch) => b.pitched(pitch))])))],
        { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
      ),
    );
  }
  return b.document(
    Array.from({ length: barCount }, (_, index) => (index === 0 ? b.firstBar() : b.masterBar())),
    tracks,
  );
}

export const PLAYBACK_SYNTHETIC: Readonly<Record<string, () => MhdDocument>> = {
  brush: brushDocument,
  'many-tracks': manyTracksDocument,
  'repeat-after-repeat': repeatAfterRepeatDocument,
  pedal: () =>
    pedalDocument([
      {
        bars: [
          [72, 74, 76, 77],
          [79, 77, 76, 74],
        ],
        pedal: { 0: [[1, 4, 'down']], 1: [[1, 2, 'up']] },
      },
      {
        bars: [
          [48, 52, 55, 52],
          [43, 47, 50, 47],
        ],
        pedal: { 1: [[1, 4, 'down']] },
      },
    ]),
};
