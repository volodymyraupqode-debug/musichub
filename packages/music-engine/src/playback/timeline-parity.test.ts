// The MHD timeline (music-model, ADR-0002 A36–A41) against what alphaTab 1.9.0 plays: the master
// bar order of `MidiFileGenerator` and the end time of its MIDI in alphaTab's sequencer. A
// difference must be exactly where the Playback Score reports one (A29, A38, A39); without a
// report the orders and durations agree. Node only: no browser, no audio output, and no claim of
// the S5 parity criterion (note events are not compared).
import { buildTimeline, type MasterBar, type MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { createBuilder } from '../test-support/mhd-builder.js';
import { renderMidi, steppedSynth } from '../test-support/playback-midi.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { toPlaybackScore } from './to-playback-score.js';

type Spec = Partial<Omit<MasterBar, 'id'>>[];

/** One piano track with four quarter notes in every 4/4 bar (bar 0 sets 4/4, C, 120 bpm). */
function documentOf(spec: Spec): MhdDocument {
  const b = createBuilder('TP');
  return b.document(
    spec.map((fields, index) => (index === 0 ? b.firstBar(fields) : b.masterBar(fields))),
    [b.track('Piano', [b.staff(spec.map((_, index) => b.bar([b.quarters(60 + index)])))])],
  );
}

function compare(doc: MhdDocument) {
  const timeline = buildTimeline(doc);
  if (!timeline.ok) throw new Error(JSON.stringify(timeline.issues));
  const render = toAlphaTab(doc);
  const playback = toPlaybackScore(doc);
  if (!render.ok || !playback.ok) throw new Error('conversion failed');
  const midi = renderMidi(render.score);
  const { synth, destroy } = steppedSynth();
  let alphaTabEndMs = Number.NaN;
  synth.midiLoaded.on((e) => {
    alphaTabEndMs = e.endTime;
  });
  synth.loadMidiFile(midi.file);
  destroy();
  return {
    mhd: timeline.timeline.played.map((bar) => bar.bar).join(' '),
    alphaTab: midi.lookup.masterBars.map((bar) => bar.masterBar.index).join(' '),
    durationMs: timeline.timeline.durationMs,
    alphaTabEndMs,
    warnings: playback.diagnostics
      .filter(
        (d) => d.feature === 'masterBar.repeatEnd' || d.feature === 'masterBar.alternateEndings',
      )
      .map((d) => d.location?.bar),
  };
}

const SAME: [string, Spec][] = [
  [
    'A36: the A19 example',
    [
      {},
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 3 } },
      { alternateEndings: [2], repeatEnd: { count: 3 } },
      { alternateEndings: [3] },
      {},
    ],
  ],
  [
    'A36: endings out of order',
    [
      { repeatStart: true },
      { alternateEndings: [1, 3], repeatEnd: { count: 4 } },
      { alternateEndings: [2], repeatEnd: { count: 4 } },
      { alternateEndings: [4] },
      {},
    ],
  ],
  [
    'A36: the final bracket written first',
    [
      { repeatStart: true },
      { alternateEndings: [3] },
      { alternateEndings: [1], repeatEnd: { count: 3 } },
      { alternateEndings: [2], repeatEnd: { count: 3 } },
      {},
    ],
  ],
  [
    'A36: no repeat start',
    [
      {},
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [2], repeatEnd: { count: 2 } },
      {},
    ],
  ],
  [
    'explicit repeat starts',
    [
      { repeatStart: true },
      { repeatEnd: { count: 2 } },
      { repeatStart: true },
      { repeatEnd: { count: 2 } },
      {},
    ],
  ],
  [
    'D.S. al Coda',
    [
      {},
      { direction: 'segno' },
      { direction: 'toCoda' },
      {},
      { direction: 'dalSegnoAlCoda' },
      { direction: 'coda' },
      {},
    ],
  ],
  ['D.C. al Fine', [{}, { direction: 'fine' }, {}, { direction: 'daCapoAlFine' }]],
  [
    'A34: tempo carried across a repeat',
    [
      {},
      { repeatStart: true },
      { repeatEnd: { count: 2 }, tempoChanges: [{ position: [1, 2], bpm: 60 }] },
      {},
    ],
  ],
];

const DIFFERENT: [string, Spec, number[]][] = [
  [
    'A37: |: 1 2 :| 3 4 :|',
    [{}, { repeatStart: true }, { repeatEnd: { count: 2 } }, {}, { repeatEnd: { count: 2 } }, {}],
    [4],
  ],
  ['A37: 0 :| 1 :|', [{ repeatEnd: { count: 2 } }, { repeatEnd: { count: 2 } }, {}], [1]],
  [
    'A38: a first-ending bracket after its repeat end',
    [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [1] },
      { alternateEndings: [2] },
      {},
    ],
    [2],
  ],
  [
    'A39: a repeat end after an ending group',
    [
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [2] },
      {},
      { repeatEnd: { count: 2 } },
      {},
    ],
    [4],
  ],
];

describe('MHD timeline vs alphaTab 1.9.0', () => {
  it.each(SAME)('%s: same order and duration, no warning', (_name, spec) => {
    const result = compare(documentOf(spec));
    expect(result.warnings).toEqual([]);
    expect(result.mhd).toBe(result.alphaTab);
    expect(result.durationMs).toBeCloseTo(result.alphaTabEndMs, 6);
  });

  it.each(DIFFERENT)('%s: different order, reported at the bar', (_name, spec, bars) => {
    const result = compare(documentOf(spec));
    expect(result.mhd).not.toBe(result.alphaTab);
    expect(result.warnings).toEqual(bars);
  });

  it('the observed orders of the divergent cases (alphaTab 1.9.0)', () => {
    const observed = DIFFERENT.map(([name, spec]) => {
      const { mhd, alphaTab } = compare(documentOf(spec));
      return { name, mhd, alphaTab };
    });
    expect(observed).toEqual([
      {
        name: DIFFERENT[0]?.[0],
        mhd: '0 1 2 1 2 3 4 3 4 5',
        alphaTab: '0 1 2 1 2 3 4 1 2 1 2 3 4 5',
      },
      { name: DIFFERENT[1]?.[0], mhd: '0 0 1 1 2', alphaTab: '0 0 1 0 0 1 2' },
      { name: DIFFERENT[2]?.[0], mhd: '0 1 0 3 4', alphaTab: '0 1 0 2 3 4' },
      { name: DIFFERENT[3]?.[0], mhd: '0 1 0 2 3 4 3 4 5', alphaTab: '0 1 0 2 3 4 5' },
    ]);
  });

  // A40 (revised 2026-12-02): the timeline reproduces alphaTab 1.9.0's tick calculations: a tempo
  // change keeps its fractional tick (ModelUtils.ratioPositionToTick) and a pickup bar sums its
  // per-beat truncated lengths, laid out as Voice.finish does (MasterBar.calculateDuration).
  it('A40: a tempo change at 1/7 of a bar: same order and the same end time', () => {
    const result = compare(documentOf([{}, { tempoChanges: [{ position: [1, 7], bpm: 90 }] }, {}]));
    expect(result.warnings).toEqual([]);
    expect(result.mhd).toBe(result.alphaTab);
    expect(result.durationMs).toBeCloseTo(result.alphaTabEndMs, 6);
  });

  const septuplet = { value: 16 as const, dots: 0 as const, tuplet: { actual: 7, normal: 4 } };
  const PICKUPS: [
    string,
    (b: ReturnType<typeof createBuilder>) => ReturnType<ReturnType<typeof createBuilder>['beat']>[],
  ][] = [
    [
      'seven 7:4 sixteenths (959)',
      (b) => Array.from({ length: 7 }, () => b.pitched(60, { duration: septuplet })),
    ],
    [
      'a triplet of eighths',
      (b) =>
        Array.from({ length: 3 }, () =>
          b.pitched(60, { duration: { value: 8, dots: 0, tuplet: { actual: 3, normal: 2 } } }),
        ),
    ],
    ['a double-dotted sixteenth', (b) => [b.pitched(60, { duration: b.duration(16, 2) })]],
    [
      'a before-beat grace, then a quarter (with its lead-in)',
      (b) => [b.pitched(59, { grace: 'beforeBeat', duration: b.duration(8) }), b.pitched(60)],
    ],
    [
      'an on-beat grace, then a quarter',
      (b) => [b.pitched(59, { grace: 'onBeat', duration: b.duration(16) }), b.pitched(60)],
    ],
    [
      'a quarter, a before-beat grace, a quarter',
      (b) => [
        b.pitched(57),
        b.pitched(59, { grace: 'beforeBeat', duration: b.duration(32) }),
        b.pitched(60),
      ],
    ],
  ];

  it.each(PICKUPS)('A33/A40: a pickup of %s: the timeline matches alphaTab', (_name, beats) => {
    const b = createBuilder('TQ');
    const doc = b.document(
      [
        b.firstBar({ isAnacrusis: true }),
        b.masterBar({ tempoChanges: [{ position: [1, 3], bpm: 100 }] }),
      ],
      [b.track('Piano', [b.staff([b.bar([beats(b)]), b.bar([b.quarters(62)])])])],
    );
    const timeline = buildTimeline(doc);
    const render = toAlphaTab(doc);
    if (!timeline.ok || !render.ok) throw new Error('setup');
    expect(timeline.timeline.written.barLengthTicks[0]).toBe(
      render.score.masterBars[0]?.calculateDuration(),
    );
    const result = compare(doc);
    expect(result.durationMs).toBeCloseTo(result.alphaTabEndMs, 6);
  });

  // A before-beat grace at the very start: alphaTab 1.9.0 shifts every MIDI event by the grace
  // length (`_detectTickShift`) except bar 0's own tempo events; its tick lookup (the cursor and clock
  // axis) is not shifted. The timeline keeps score ticks unshifted (the grace before tick 0) and
  // counts milliseconds from the start of that lead-in (owner decision 2026-12-02).
  const LEAD_INS: [string, boolean, Spec[number]][] = [
    ['a regular first bar', false, {}],
    ['a pickup (the grace counts twice)', true, {}],
    [
      'a tempo change inside bar 0',
      false,
      {
        tempoChanges: [
          { position: [0, 1], bpm: 120 },
          { position: [1, 2], bpm: 75 },
        ],
      },
    ],
  ];

  it.each(LEAD_INS)(
    'lead-in, %s: same tick shift, bar starts and end time as alphaTab',
    (_name, pickup, bar0) => {
      const b = createBuilder('TS');
      const first = pickup
        ? [b.pitched(59, { grace: 'beforeBeat', duration: b.duration(8) }), b.pitched(60)]
        : [b.pitched(59, { grace: 'beforeBeat', duration: b.duration(8) }), ...b.quarters(60)];
      const doc = b.document(
        [b.firstBar({ ...(pickup ? { isAnacrusis: true } : {}), ...bar0 }), b.masterBar()],
        [b.track('Piano', [b.staff([b.bar([first]), b.bar([b.quarters(62)])])])],
      );
      const render = toAlphaTab(doc);
      const timeline = buildTimeline(doc);
      if (!render.ok || !timeline.ok) throw new Error('setup');
      const midi = renderMidi(render.score);
      expect(timeline.timeline.leadInTicks).toBe(midi.tickShift);
      expect(timeline.timeline.leadInTicks).toBe(120);
      expect(timeline.timeline.played.map((bar) => bar.startTick)).toEqual(
        midi.lookup.masterBars.map((bar) => bar.start),
      );
      const result = compare(doc);
      expect(result.durationMs).toBeCloseTo(result.alphaTabEndMs, 6);
    },
  );
});
