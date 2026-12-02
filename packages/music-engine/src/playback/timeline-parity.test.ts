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

  // A40 as decided (truncate once to integer ticks) is not what alphaTab 1.9.0 does: it keeps a
  // tempo change's fractional tick (ModelUtils.ratioPositionToTick) and sums a pickup bar's
  // per-beat truncated durations (MasterBar.calculateDuration). Both differences are pinned here
  // and reported to the owner; the Playback Score diagnostics do not report them.
  it('A40: a tempo change at 1/7 of a bar: same order, the timeline truncates the tick (alphaTab does not)', () => {
    const result = compare(documentOf([{}, { tempoChanges: [{ position: [1, 7], bpm: 90 }] }, {}]));
    expect(result.warnings).toEqual([]);
    expect(result.mhd).toBe(result.alphaTab);
    const ms = (ticks: number, bpm: number) => (ticks * 60_000) / (bpm * 960);
    const exactTick = 3840 + 3840 / 7; // alphaTab's tempo event tick
    expect(result.durationMs).toBeCloseTo(ms(3840 + 548, 120) + ms(11520 - 3840 - 548, 90), 9);
    expect(result.alphaTabEndMs).toBeCloseTo(ms(exactTick, 120) + ms(11520 - exactTick, 90), 9);
  });

  it('A40: a pickup of seven 7:4 sixteenths: the timeline gives 960 ticks, alphaTab 959', () => {
    const b = createBuilder('TQ');
    const septuplet = { value: 16 as const, dots: 0 as const, tuplet: { actual: 7, normal: 4 } };
    const doc = b.document(
      [b.firstBar({ isAnacrusis: true }), b.masterBar()],
      [
        b.track('Piano', [
          b.staff([
            b.bar([Array.from({ length: 7 }, () => b.pitched(60, { duration: septuplet }))]),
            b.bar([b.quarters(62)]),
          ]),
        ]),
      ],
    );
    const timeline = buildTimeline(doc);
    const render = toAlphaTab(doc);
    if (!timeline.ok || !render.ok) throw new Error('setup');
    expect(timeline.timeline.written.barLengthTicks[0]).toBe(960);
    expect(renderMidi(render.score).lookup.masterBars[1]?.start).toBe(959);
  });
});
