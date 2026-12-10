// The linear `applyPedal` against the previous implementation (S3 audit F1/O1;
// `test-support/pedal-reference.ts`, the code of commit 31b6eaa). Both must leave a MIDI track with
// the same events, in the same order, with the same ticks, and return the same count.
//
// 1. Placement rules, hand-written: each case states the expected order, so the rules themselves are
//    pinned, not only the agreement of two implementations.
// 2. Seeded random tracks (several tracks, shared channels, few keys, many same-tick events,
//    controller, program and tempo events, zero-length notes, unsorted and unpaired events) and
//    random interval lists (the sorted form `pedalIntervals` returns, and unsorted or overlapping
//    lists).
// 3. The production path: `rewriteMidiFile` (the `midiLoad` hook) on every document available here,
//    against the Playback MIDI with the reference pedal applied.
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { applyPedalReference } from '../test-support/pedal-reference.js';
import { build, quietSettings, renderMidi } from '../test-support/playback-midi.js';
import { PLAYBACK_SYNTHETIC, pedalDocument } from '../test-support/playback-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { performanceDocument, rhythmicDocument } from '../test-support/s3-documents.js';
import { editRepeatCount } from '../test-support/s3-edits.js';
import {
  s5CombinationScenarios,
  s5Corpus,
  s5OrderScenarios,
  s5SurfaceScenarios,
} from '../test-support/s5-corpus.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { rewriteMidiFile } from './hook.js';
import { generatePlaybackMidi } from './midi.js';
import { applyPedal, pedalIntervals, type PedalInterval } from './pedal.js';

// --- Hand-built tracks ---------------------------------------------------------------------------

type Spec =
  | ['on' | 'off', number, number, number, number] // kind, track, tick, channel, key
  | ['cc', number, number, number] // kind, track, tick, channel (sustain value 127)
  | ['program', number, number, number] // kind, track, tick, channel
  | ['tempo', number]; // kind, tick

/** A MIDI track holding exactly `specs` in this order; each event is named by its spec index. */
function trackOf(specs: readonly Spec[]) {
  const track = new alphaTab.midi.MidiTrack();
  const names = new Map<alphaTab.midi.MidiEvent, number>();
  specs.forEach((spec, index) => {
    let event: alphaTab.midi.MidiEvent;
    switch (spec[0]) {
      case 'on':
        event = new alphaTab.midi.NoteOnEvent(spec[1], spec[2], spec[3], spec[4], 100);
        break;
      case 'off':
        event = new alphaTab.midi.NoteOffEvent(spec[1], spec[2], spec[3], spec[4], 0);
        break;
      case 'cc':
        event = new alphaTab.midi.ControlChangeEvent(
          spec[1],
          spec[2],
          spec[3],
          alphaTab.midi.ControllerType.HoldPedal,
          127,
        );
        break;
      case 'program':
        event = new alphaTab.midi.ProgramChangeEvent(spec[1], spec[2], spec[3], 0);
        break;
      case 'tempo':
        event = new alphaTab.midi.TempoChangeEvent(spec[1], 500_000);
        break;
    }
    names.set(event, index);
    track.events.push(event);
  });
  return { track, names };
}

/** The track's events as `name@tick`, in order. */
function order(built: ReturnType<typeof trackOf>): string[] {
  return built.track.events.map((event) => `${built.names.get(event) ?? '?'}@${event.tick}`);
}

/** Runs both implementations on fresh copies; returns the new result after checking agreement. */
function both(specs: readonly Spec[], trackIndex: number, intervals: readonly PedalInterval[]) {
  const reference = trackOf(specs);
  const subject = trackOf(specs);
  const expected = applyPedalReference(reference.track, trackIndex, intervals);
  const moved = applyPedal(subject.track, trackIndex, intervals);
  expect(order(subject)).toEqual(order(reference));
  expect(moved).toBe(expected);
  return { moved, order: order(subject) };
}

describe('applyPedal placement rules (each also equal to the previous implementation)', () => {
  it('no intervals, an empty track, a track without notes of this track: unchanged', () => {
    expect(
      both(
        [
          ['on', 0, 0, 0, 60],
          ['off', 0, 960, 0, 60],
        ],
        0,
        [],
      ).moved,
    ).toBe(0);
    expect(both([], 0, [{ down: 0, up: 960 }]).order).toEqual([]);
    expect(
      both(
        [
          ['on', 1, 0, 0, 60],
          ['off', 1, 480, 0, 60],
        ],
        0,
        [{ down: 0, up: 960 }],
      ).order,
    ).toEqual(['0@0', '1@480']);
  });

  it('rules 1 and 2: held to the pedal-up; a note ending at down, or starting at up, is not', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60], // 0
        ['on', 0, 0, 0, 62], // 1
        ['off', 0, 240, 0, 62], // 2: ends exactly at down (240 > 240 is false): not held
        ['off', 0, 300, 0, 60], // 3: sounds after down: held to 960
        ['on', 0, 480, 0, 65], // 4
        ['on', 0, 600, 0, 67], // 5
        ['on', 0, 960, 0, 64], // 6: starts exactly at up: not held
        ['off', 0, 960, 0, 65], // 7: ends exactly at up: nothing to extend
        ['off', 0, 1200, 0, 64], // 8
        ['off', 0, 1440, 0, 67], // 9: ends after up: keeps its own end
      ],
      0,
      [{ down: 240, up: 960 }],
    );
    expect(result.moved).toBe(1);
    expect(result.order).toEqual([
      '0@0',
      '1@0',
      '2@240',
      '4@480',
      '5@600',
      '3@960',
      '6@960',
      '7@960',
      '8@1200',
      '9@1440',
    ]);
  });

  it('an unsorted track: the slot is found in list order, not tick order (both implementations)', () => {
    // alphaTab's tracks are sorted by tick; this pins the existing behaviour for one that is not.
    const result = both(
      [
        ['on', 0, 0, 0, 60], // 0
        ['on', 0, 960, 0, 64], // 1: listed before earlier events
        ['off', 0, 100, 0, 60], // 2 → 960
        ['on', 0, 480, 0, 65], // 3
        ['off', 0, 1200, 0, 64], // 4
      ],
      0,
      [{ down: 0, up: 960 }],
    );
    expect(result.order).toEqual(['0@0', '2@960', '1@960', '3@480', '4@1200']);
  });

  it('a moved note-off goes before every note-on at its tick, after other events at that tick', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60], // 0
        ['off', 0, 100, 0, 60], // 1 → 480
        ['cc', 0, 480, 0], // 2: a controller at 480 stays before the moved note-off
        ['off', 0, 480, 1, 70], // 3: an unmoved note-off of another channel too
        ['program', 0, 480, 0], // 4
        ['on', 0, 480, 1, 72], // 5: the first note-on at 480: the note-off goes before it
        ['tempo', 480], // 6: after a note-on at the same tick: stays after
        ['off', 0, 960, 1, 72], // 7
      ],
      0,
      [{ down: 0, up: 480 }],
    );
    expect(result.order).toEqual([
      '0@0',
      '2@480',
      '3@480',
      '4@480',
      '1@480',
      '5@480',
      '6@480',
      '7@960',
    ]);
  });

  it('moved note-offs with the same target keep their original order; later targets come after', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60], // 0
        ['on', 0, 0, 0, 64], // 1
        ['off', 0, 200, 0, 64], // 2 → 960 (original position 2)
        ['off', 0, 100, 0, 60], // 3 → 960 (original position 3)
        ['on', 0, 300, 0, 67], // 4
        ['off', 0, 400, 0, 67], // 5 → 960
      ],
      0,
      [{ down: 0, up: 960 }],
    );
    expect(result.order).toEqual(['0@0', '1@0', '4@300', '2@960', '3@960', '5@960']);
  });

  it('rule 3: a held note ends at the re-strike of its key, directly before that note-on even when other note-ons share the tick', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60], // 0
        ['off', 0, 240, 0, 60], // 1 → would be 960, re-struck at 480 → 480, anchored before 4
        ['on', 0, 300, 0, 62], // 2
        ['off', 0, 360, 0, 62], // 3 → 960 (unanchored)
        ['on', 0, 480, 0, 64], // 4: another key's note-on at 480, listed before the re-strike
        ['on', 0, 480, 0, 60], // 5: the re-strike (the anchor of 1)
        ['off', 0, 600, 0, 60], // 6 → 960
        ['off', 0, 700, 0, 64], // 7 → 960
      ],
      0,
      [{ down: 0, up: 960 }],
    );
    // 1 is anchored to 5: after 4 (another key at the same tick), directly before 5.
    expect(result.order).toEqual([
      '0@0',
      '2@300',
      '4@480',
      '1@480',
      '5@480',
      '3@960',
      '6@960',
      '7@960',
    ]);
  });

  it('rule 3 when the re-strike starts before the held note-off: not moved', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60],
        ['on', 0, 100, 0, 60], // overlapping same key: pairs first-in first-out
        ['off', 0, 200, 0, 60], // ends the note of 0
        ['off', 0, 300, 0, 60], // ends the note of 1 → 960
      ],
      0,
      [{ down: 0, up: 960 }],
    );
    expect(result.moved).toBe(1);
    expect(result.order).toEqual(['0@0', '1@100', '2@200', '3@960']);
  });

  it('an anchored and an unanchored note-off in one slot keep the processing order', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60], // 0
        ['off', 0, 100, 0, 60], // 1 → 480 anchored to 4 (re-strike)
        ['on', 0, 200, 1, 61], // 2 (channel 1)
        ['off', 0, 300, 1, 61], // 3 → 480, unanchored: before the first note-on at 480, which is 4
        ['on', 0, 480, 0, 60], // 4
        ['off', 0, 600, 0, 60], // 5
      ],
      0,
      [{ down: 0, up: 480 }],
    );
    expect(result.order).toEqual(['0@0', '2@200', '1@480', '3@480', '4@480', '5@600']);
  });

  it('several intervals, repeated down/up, a pedal still down at the end (released at the end)', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60],
        ['off', 0, 100, 0, 60], // → 400
        ['on', 0, 500, 0, 62],
        ['off', 0, 550, 0, 62], // between intervals: unchanged
        ['on', 0, 600, 0, 64],
        ['off', 0, 700, 0, 64], // → 1000
        ['on', 0, 1100, 0, 65],
        ['off', 0, 1200, 0, 65], // terminal interval → 1920 (the end), past the last event
      ],
      0,
      [
        { down: 0, up: 400 },
        { down: 400, up: 450 },
        { down: 600, up: 1000 },
        { down: 1050, up: 1920 },
      ],
    );
    expect(result.order).toEqual([
      '0@0',
      '1@400',
      '2@500',
      '3@550',
      '4@600',
      '5@1000',
      '6@1100',
      '7@1920',
    ]);
  });

  it('other tracks on the same channel and key are never moved, and do not count for rule 3', () => {
    const result = both(
      [
        ['on', 0, 0, 0, 60],
        ['off', 0, 100, 0, 60], // → 960 (the other track's 60 at 480 is not a re-strike)
        ['on', 1, 400, 0, 60],
        ['off', 1, 480, 0, 60], // track 1: unchanged
      ],
      0,
      [{ down: 0, up: 960 }],
    );
    expect(result.order).toEqual(['0@0', '2@400', '3@480', '1@960']);
  });

  it('unsorted or overlapping intervals (not what pedalIntervals returns) use every interval', () => {
    const specs: Spec[] = [
      ['on', 0, 0, 0, 60],
      ['off', 0, 100, 0, 60],
      ['on', 0, 500, 0, 62],
      ['off', 0, 600, 0, 62],
    ];
    const unsorted = [
      { down: 400, up: 800 },
      { down: 0, up: 1200 },
    ];
    expect(both(specs, 0, unsorted).order).toEqual(['0@0', '2@500', '1@1200', '3@1200']);
  });

  it('is deterministic: the same input gives the same output', () => {
    const specs: Spec[] = [
      ['on', 0, 0, 0, 60],
      ['on', 0, 0, 0, 64],
      ['off', 0, 100, 0, 60],
      ['off', 0, 100, 0, 64],
      ['on', 0, 480, 0, 60],
      ['off', 0, 500, 0, 60],
    ];
    const runs = Array.from({ length: 5 }, () => {
      const built = trackOf(specs);
      applyPedal(built.track, 0, [{ down: 0, up: 960 }]);
      return order(built);
    });
    for (const run of runs) expect(run).toEqual(runs[0]);
  });
});

// --- Seeded random tracks ------------------------------------------------------------------------

/** Mulberry32: a small deterministic PRNG. */
function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return { next, int, pick: <T>(list: readonly T[]): T => list[int(list.length)] as T };
}

function randomCase(seed: number): {
  specs: Spec[];
  trackIndex: number;
  intervals: PedalInterval[];
} {
  const r = random(seed);
  const tracks = 1 + r.int(3);
  const grid = r.pick([60, 120, 240]);
  const span = 8 + r.int(40);
  const keys = [60, 62, 64, 67, 72].slice(0, 2 + r.int(4));
  const timed: { tick: number; order: number; spec: Spec }[] = [];
  let order = 0;
  const add = (tick: number, spec: Spec) => timed.push({ tick, order: order++, spec });
  const notes = 5 + r.int(60);
  for (let i = 0; i < notes; i++) {
    const track = r.int(tracks);
    const channel = r.int(3); // shared between tracks
    const key = r.pick(keys);
    const on = r.int(span) * grid;
    const length = r.pick([0, grid, 2 * grid, 4 * grid, r.int(6) * grid]);
    add(on, ['on', track, on, channel, key]);
    add(on + length, ['off', track, on + length, channel, key]);
  }
  for (let i = r.int(8); i > 0; i--) {
    const tick = r.int(span) * grid;
    const kind = r.int(3);
    if (kind === 0) add(tick, ['cc', r.int(tracks), tick, r.int(3)]);
    else if (kind === 1) add(tick, ['program', r.int(tracks), tick, r.int(3)]);
    else add(tick, ['tempo', tick]);
  }
  // Mostly sorted by tick with a random order inside a tick (note-offs may precede note-ons there);
  // sometimes not sorted at all, and sometimes an unpaired note-off.
  const shuffled = timed.map((entry) => ({ ...entry, key: r.next() }));
  if (r.int(10) > 0) shuffled.sort((a, b) => a.tick - b.tick || a.key - b.key);
  else shuffled.sort((a, b) => a.key - b.key);
  const specs = shuffled.map((entry) => entry.spec);
  if (r.int(5) === 0) specs.push(['off', 0, r.int(span) * grid, 0, r.pick(keys)]);

  const intervals: PedalInterval[] = [];
  const count = r.int(6);
  if (r.int(4) > 0) {
    // The sorted, non-overlapping form of `pedalIntervals` (touching intervals allowed).
    let tick = r.int(4) * grid;
    for (let i = 0; i < count; i++) {
      const down = tick + r.pick([0, grid, 3 * grid]);
      const up = down + (1 + r.int(8)) * grid;
      intervals.push({ down, up });
      tick = up;
    }
  } else {
    for (let i = 0; i < count; i++) {
      const down = r.int(span) * grid;
      intervals.push({ down, up: down + r.int(10) * grid });
    }
  }
  return { specs, trackIndex: r.int(tracks), intervals };
}

describe('applyPedal equals the previous implementation on seeded random tracks', () => {
  const CASES = 5000;
  it(`${CASES} cases (several tracks, shared channels, same-tick events, unsorted inputs)`, () => {
    let moved = 0;
    for (let seed = 1; seed <= CASES; seed++) {
      const { specs, trackIndex, intervals } = randomCase(seed);
      const reference = trackOf(specs);
      const subject = trackOf(specs);
      const expected = applyPedalReference(reference.track, trackIndex, intervals);
      const actual = applyPedal(subject.track, trackIndex, intervals);
      if (actual !== expected || order(subject).join() !== order(reference).join()) {
        expect({ seed, actual, order: order(subject) }).toEqual({
          seed,
          actual: expected,
          order: order(reference),
        });
      }
      moved += actual;
    }
    expect(moved).toBeGreaterThan(CASES); // the cases do move note-offs
  }, 120_000);
});

// --- The production path -------------------------------------------------------------------------

type Serialised = (string | number)[];

function serialise(file: alphaTab.midi.MidiFile): Serialised[] {
  return file.tracks.map((track) =>
    track.events.flatMap((event) => {
      const fields: (string | number)[] = [event.constructor.name, event.tick, event.track];
      if (event instanceof alphaTab.midi.NoteEvent)
        fields.push(event.channel, event.noteKey, event.noteVelocity);
      if (event instanceof alphaTab.midi.ControlChangeEvent)
        fields.push(event.channel, event.controller, event.value);
      if (event instanceof alphaTab.midi.ProgramChangeEvent)
        fields.push(event.channel, event.program);
      if (event instanceof alphaTab.midi.TempoChangeEvent)
        fields.push(event.microSecondsPerQuarterNote);
      return [fields.join(':')];
    }),
  );
}

/** The hook's output (production) and the Playback MIDI with the reference pedal. */
function hookAgainstReference(doc: MhdDocument) {
  const settings = quietSettings();
  const playback = build(doc);
  // The Render Score's MIDI as alphaTab generates it, then the hook's rewrite (production).
  const render = renderMidi(toRender(doc), settings);
  rewriteMidiFile(render.file, playback, settings);
  const reference = generatePlaybackMidi(playback.score, settings, render.tickShift);
  let moved = 0;
  for (const index of playback.keyboardTracks) {
    const track = playback.score.tracks[index];
    if (!track) continue;
    const intervals = pedalIntervals(track, reference.tickLookup, reference.tickShift);
    for (const midiTrack of reference.midi.tracks)
      moved += applyPedalReference(midiTrack, index, intervals);
  }
  return { production: serialise(render.file), reference: serialise(reference.midi), moved };
}

function toRender(doc: MhdDocument): alphaTab.model.Score {
  const result = toAlphaTab(doc);
  if (!result.ok) throw new Error('no Render Score');
  return result.score;
}

const pedalVariants: [string, () => MhdDocument][] = [
  [
    'two staves, pedal across bars, a second keyboard and a guitar on other channels',
    () =>
      pedalDocument(
        [
          {
            bars: [
              [60, 60, 64, 60],
              [62, 62, 62, 62],
              [60, 64, 67, 72],
            ],
            pedal: {
              0: [
                [0, 1, 'down'],
                [1, 2, 'up'],
              ],
              1: [[1, 4, 'down']],
              2: [[3, 4, 'up']],
            },
          },
          {
            bars: [
              [48, 48, 48, 48],
              [43, 47, 50, 47],
              [48, 52, 55, 60],
            ],
            pedal: {
              1: [
                [0, 1, 'down'],
                [1, 2, 'up'],
              ],
            },
          },
        ],
        {
          keyboard: [
            {
              bars: [
                [60, 60, 60, 60],
                [60, 62, 60, 62],
                [64, 64, 64, 64],
              ],
              pedal: { 0: [[0, 1, 'down']] },
            },
          ],
          guitar: [
            [40, 45, 50, 55],
            [40, 45, 50, 55],
            [40, 45, 50, 55],
          ],
        },
      ),
  ],
  [
    'a pedal still down at the end',
    () =>
      pedalDocument([
        {
          bars: [
            [60, 62, 64, 65],
            [67, 67, 67, 67],
          ],
          pedal: { 0: [[1, 4, 'down']] },
        },
      ]),
  ],
];

const corpus: [string, () => MhdDocument][] = [
  ...RENDER_INPUTS.map((input) => [input.name, input.load] as [string, () => MhdDocument]),
  ...[
    ...s5Corpus(),
    ...s5OrderScenarios(),
    ...s5SurfaceScenarios(),
    ...s5CombinationScenarios(),
  ].map((scenario) => [`S5: ${scenario.name}`, () => scenario.doc] as [string, () => MhdDocument]),
  ...Object.entries(PLAYBACK_SYNTHETIC),
  ...pedalVariants,
  ['rhythm 100 × 4', () => rhythmicDocument(100)],
  ...[8, 25, 50, 100].map(
    (bars) =>
      [`performanceDocument(${bars})`, () => performanceDocument(bars)] as [
        string,
        () => MhdDocument,
      ],
  ),
  [
    'performanceDocument(50), repeat count 3 at bar 7',
    () => editRepeatCount(performanceDocument(50), 7),
  ],
];

describe('the midiLoad hook (production) equals the Playback MIDI with the previous pedal', () => {
  it.each(corpus)(
    '%s',
    (_name, make) => {
      const { production, reference } = hookAgainstReference(make());
      expect(production).toEqual(reference);
    },
    120_000,
  );

  it('performanceDocument(300), the S3 reference document (≈ 118 000 events)', () => {
    const { production, reference, moved } = hookAgainstReference(performanceDocument(300));
    expect(moved).toBeGreaterThan(4000);
    expect(production).toEqual(reference);
  }, 120_000);
});
