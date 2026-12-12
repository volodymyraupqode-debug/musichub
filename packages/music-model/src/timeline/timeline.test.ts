// The timeline (ADR-0002 A33, A34, A36–A41): MHD playback order, written and played ticks, tempo
// map, tick ↔ ms and durationMs. Expected orders follow the MHD rules; where alphaTab 1.9.0 plays
// differently the case says so (compared with alphaTab in music-engine's timeline tests).
import { describe, expect, it } from 'vitest';
import type { MasterBar, MhdDocument, Track } from '../schema/document.js';
import {
  bar,
  beat,
  note,
  pitchStaff,
  rest,
  testDocumentId,
  testId,
  track,
} from '../test-support/builders.js';
import { playbackOrder } from './playback-order.js';
import { buildTimeline, msToTick, positionTicks, tickToMs, type Timeline } from './timeline.js';

type BarSpec = Partial<
  Pick<
    MasterBar,
    'repeatStart' | 'direction' | 'tempoChanges' | 'timeSignature' | 'isAnacrusis' | 'fermatas'
  >
> & {
  e?: number;
  a?: number[];
  s?: true;
};

const FIRST = {
  timeSignature: { numerator: 4, denominator: 4 },
  keySignature: { fifths: 0, mode: 'major' },
  tempoChanges: [{ position: [0, 1], bpm: 120 }],
} as const satisfies Partial<MasterBar>;

/** Master bars from a compact spec: `s` repeat start, `e` repeat-end count, `a` endings. */
function masterBars(spec: BarSpec[]): MasterBar[] {
  return spec.map(({ e, a, s, ...rest }, index) => ({
    id: testId(),
    ...(index === 0 ? FIRST : {}),
    ...rest,
    ...(s ? { repeatStart: true as const } : {}),
    ...(e ? { repeatEnd: { count: e } } : {}),
    ...(a ? { alternateEndings: a } : {}),
  }));
}

/** A one-track document with a quarter rest in every bar (incomplete bars are only a warning). */
function documentOf(spec: BarSpec[], tracks?: Track[]): MhdDocument {
  return {
    format: 'musichub',
    schemaVersion: 1,
    id: testDocumentId(),
    meta: { title: 'Timeline' },
    masterBars: masterBars(spec),
    tracks: tracks ?? [track('piano', [pitchStaff(spec.map(() => bar([rest(4)])))])],
  };
}

function order(spec: BarSpec[]): string {
  const result = playbackOrder(masterBars(spec));
  if (!result.ok) throw new Error(result.detail);
  return result.bars.map((entry) => entry.bar).join(' ');
}

function timelineOf(doc: MhdDocument): Timeline {
  const result = buildTimeline(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.timeline;
}

describe('A36: passes of a repeat whose ending group holds several repeat ends', () => {
  it.each<[string, BarSpec[], string]>([
    [
      'the A19 example',
      [{}, { s: true }, { a: [1], e: 3 }, { a: [2], e: 3 }, { a: [3] }, {}],
      '0 1 2 1 3 1 4 5',
    ],
    [
      'endings out of order',
      [{ s: true }, { a: [1, 3], e: 4 }, { a: [2], e: 4 }, { a: [4] }, {}],
      '0 1 0 2 0 1 0 3 4',
    ],
    [
      'a two-pass bracket with a repeat end',
      [{ s: true }, { a: [1], e: 3 }, { a: [2, 3], e: 3 }, {}],
      '0 1 0 2 0 2 3',
    ],
    [
      'a repeat end on the final-pass bracket',
      [{ s: true }, { a: [1], e: 2 }, { a: [2], e: 2 }, {}],
      '0 1 0 2 3',
    ],
    [
      'the final bracket written first',
      [{ s: true }, { a: [3] }, { a: [1], e: 3 }, { a: [2], e: 3 }, {}],
      '0 2 0 3 0 1 4',
    ],
    ['no repeat start (from bar 0)', [{}, { a: [1], e: 2 }, { a: [2], e: 2 }, {}], '0 1 0 2 3'],
    ['a one-bar repeat with endings', [{ s: true, a: [1], e: 2 }, { a: [2] }, {}], '0 1 2'],
    [
      'a group, then a new repeat',
      [{ s: true }, { a: [1], e: 2 }, { a: [2] }, { s: true }, { a: [1], e: 2 }, { a: [2] }],
      '0 1 0 2 3 4 3 5',
    ],
  ])('%s', (_name, spec, expected) => {
    expect(order(spec)).toBe(expected);
  });

  it('records the pass and occurrence of every played bar', () => {
    const result = playbackOrder(
      masterBars([{}, { s: true }, { a: [1], e: 3 }, { a: [2], e: 3 }, { a: [3] }, {}]),
    );
    expect(
      result.ok && result.bars.map((b) => `${b.bar}/${b.pass}/${b.occurrence}`).join(' '),
    ).toBe('0/1/0 1/1/0 2/1/0 1/2/1 3/2/0 1/3/2 4/3/0 5/1/0');
  });
});

describe('A38: ending bars after a repeat end play only in their passes', () => {
  it('skips the rest of a first-ending bracket on the final pass (alphaTab: 0 1 0 2 3 4)', () => {
    expect(order([{ s: true }, { a: [1], e: 2 }, { a: [1] }, { a: [2] }, {}])).toBe('0 1 0 3 4');
  });
});

describe('A39: a repeat end without its own start after an ending group', () => {
  it('repeats from the bar after the ending group (alphaTab ignores it: 0 1 0 2 3 4 5)', () => {
    expect(order([{ s: true }, { a: [1], e: 2 }, { a: [2] }, {}, { e: 2 }, {}])).toBe(
      '0 1 0 2 3 4 3 4 5',
    );
  });

  it('a repeat end right after the group repeats only itself', () => {
    expect(order([{ s: true }, { a: [1], e: 2 }, { a: [2] }, { e: 2 }, {}])).toBe('0 1 0 2 3 3 4');
  });

  it('inserts no repeat start into the document', () => {
    const bars = masterBars([{ s: true }, { a: [1], e: 2 }, { a: [2] }, {}, { e: 2 }, {}]);
    const copy = JSON.stringify(bars);
    playbackOrder(bars);
    expect(JSON.stringify(bars)).toBe(copy);
  });
});

describe('A37: MHD invariant 7 is authoritative (A10 deferred)', () => {
  it.each<[string, BarSpec[], string, string]>([
    [
      '|: 1 2 :| 3 4 :|',
      [{}, { s: true }, { e: 2 }, {}, { e: 2 }, {}],
      '0 1 2 1 2 3 4 3 4 5',
      '0 1 2 1 2 3 4 1 2 1 2 3 4 5',
    ],
    ['0 :| 1 :|', [{ e: 2 }, { e: 2 }, {}], '0 0 1 1 2', '0 0 1 0 0 1 2'],
    [
      'three repeat ends, one start',
      [{ s: true }, { e: 2 }, { e: 2 }, { e: 2 }, {}],
      '0 1 0 1 2 2 3 3 4',
      '23 bars',
    ],
    [
      'counts 3, then 2',
      [{ s: true }, { e: 3 }, {}, { e: 2 }],
      '0 1 0 1 0 1 2 3 2 3',
      '0 1 0 1 0 1 2 3 0 1 0 1 0 1 2 3',
    ],
    [
      'explicit starts (both agree)',
      [{ s: true }, { e: 2 }, { s: true }, { e: 2 }, {}],
      '0 1 0 1 2 3 2 3 4',
      '0 1 0 1 2 3 2 3 4',
    ],
  ])('%s: MHD order (alphaTab plays %#)', (_name, spec, mhd) => {
    expect(order(spec)).toBe(mhd);
  });
});

describe('navigation ([CONV] 1–3, invariant 15)', () => {
  it.each<[string, BarSpec[], string]>([
    ['D.C. al Fine', [{}, { direction: 'fine' }, {}, { direction: 'daCapoAlFine' }], '0 1 2 3 0 1'],
    [
      'D.S. al Coda (To Coda ignored before the jump)',
      [
        {},
        { direction: 'segno' },
        { direction: 'toCoda' },
        {},
        { direction: 'dalSegnoAlCoda' },
        { direction: 'coda' },
        {},
      ],
      '0 1 2 3 4 1 2 5 6',
    ],
    [
      'a jump on a repeat end is taken on the final pass; repeats then play once',
      [{ s: true }, { e: 2, direction: 'daCapo' }, {}],
      '0 1 0 1 0 1 2',
    ],
    [
      'D.C. after the A10 pattern (MHD order)',
      [{ s: true }, { e: 2 }, {}, { e: 2 }, { direction: 'daCapo' }],
      '0 1 0 1 2 3 2 3 4 0 1 2 3 4',
    ],
    [
      'segnoSegno and doubleCoda are markers',
      [{ direction: 'segnoSegno' }, { direction: 'doubleCoda' }, {}],
      '0 1 2',
    ],
  ])('%s', (_name, spec, expected) => {
    expect(order(spec)).toBe(expected);
  });
});

describe('structures without a decided order', () => {
  it('an ending bar that opens the next repeat is refused, not guessed', () => {
    const spec: BarSpec[] = [{ s: true }, { a: [1], e: 2 }, { a: [2], s: true }, { e: 2 }, {}];
    // The playback order keeps its own guard …
    expect(playbackOrder(masterBars(spec))).toMatchObject({
      ok: false,
      reason: 'unsupported-structure',
      masterBar: 2,
    });
    // … and since owner decision M8 validation rejects the document before the timeline runs.
    const result = buildTimeline(documentOf(spec));
    expect(result).toMatchObject({ ok: false, reason: 'invalid-document' });
    const errors = !result.ok ? result.issues.filter((issue) => issue.severity === 'error') : [];
    expect(errors.map((issue) => issue.code)).toEqual(['alternate-ending-opens-repeat']);
  });

  it('an invalid document is refused with its issues', () => {
    const doc = documentOf([{}]);
    const first = doc.masterBars[0];
    if (first) delete first.tempoChanges;
    expect(buildTimeline(doc)).toMatchObject({ ok: false, reason: 'invalid-document' });
  });
});

describe('written and played ticks', () => {
  it('written bar starts follow time signatures; played bars follow the order', () => {
    const t = timelineOf(
      documentOf([{ s: true }, { e: 2, timeSignature: { numerator: 3, denominator: 4 } }, {}]),
    );
    expect(t.written).toEqual({
      barStartTicks: [0, 3840, 6720],
      barLengthTicks: [3840, 2880, 2880],
    });
    expect(t.played.map((b) => [b.bar, b.startTick])).toEqual([
      [0, 0],
      [1, 3840],
      [0, 6720],
      [1, 10560],
      [2, 13440],
    ]);
    expect(t.totalTicks).toBe(16320);
  });

  it('A33: a pickup bar lasts its longest voice; later bars are unaffected', () => {
    const piano = track('piano', [
      pitchStaff([bar([beat(4, [note({ pitch: 60 })])]), bar([rest(1)])]),
    ]);
    const bass = track('bass', [
      pitchStaff([
        bar([beat(4, [note({ pitch: 40 })]), beat(4, [note({ pitch: 40 })])]),
        bar([rest(1)]),
      ]),
    ]);
    const t = timelineOf(documentOf([{ isAnacrusis: true }, {}], [piano, bass]));
    expect(t.written).toEqual({ barStartTicks: [0, 1920], barLengthTicks: [1920, 3840] });
    expect(t.durationMs).toBe(1000 + 2000);
  });

  it('A40: a pickup of seven 7:4 sixteenths sums per-beat truncated lengths (959), as alphaTab', () => {
    const septuplet = { value: 16 as const, dots: 0 as const, tuplet: { actual: 7, normal: 4 } };
    const pickup = bar(
      Array.from({ length: 7 }, () => beat(16, [note({ pitch: 60 })], { duration: septuplet })),
    );
    const doc = documentOf(
      [{ isAnacrusis: true }, {}],
      [track('piano', [pitchStaff([pickup, bar([rest(1)])])])],
    );
    const t = timelineOf(doc);
    expect(t.written.barLengthTicks[0]).toBe(959); // 7 × trunc(240 × 4 / 7) = 7 × 137
    expect(t.written.barStartTicks).toEqual([0, 959]); // later origins are whole sums, no drift
  });

  it('A40: pickup graces: a leading before-beat grace adds its length, an on-beat grace does not', () => {
    const before = bar([
      beat(8, [note({ pitch: 59 })], { grace: 'beforeBeat' }),
      beat(4, [note({ pitch: 60 })]),
    ]);
    const onBeat = bar([
      beat(8, [note({ pitch: 59 })], { grace: 'onBeat' }),
      beat(4, [note({ pitch: 60 })]),
    ]);
    const pickupOf = (first: ReturnType<typeof bar>) =>
      timelineOf(
        documentOf(
          [{ isAnacrusis: true }, {}],
          [track('piano', [pitchStaff([first, bar([rest(1)])])])],
        ),
      ).written.barLengthTicks[0];
    expect(pickupOf(before)).toBe(960 + 120); // the grace starts at −120 (alphaTab Voice.finish)
    expect(pickupOf(onBeat)).toBe(960); // taken from its main beat
  });

  it('A40: a double-dotted value truncates per step like alphaTab', () => {
    const dotted = bar([beat(16, [note({ pitch: 60 })], { duration: { value: 16, dots: 2 } })]);
    const doc = documentOf(
      [{ isAnacrusis: true }, {}],
      [track('piano', [pitchStaff([dotted, bar([rest(1)])])])],
    );
    expect(timelineOf(doc).written.barLengthTicks[0]).toBe(240 + 60 * 3); // 240 + trunc(240/4) × 3
  });

  it('A40: positions keep the fraction alphaTab keeps, from integer bar origins', () => {
    expect(positionTicks([1, 7], 3840)).toBe(3840 * (1 / 7));
    expect(positionTicks([2, 3], 3840)).toBe(2560);
    const t = timelineOf(documentOf([{}, {}, { tempoChanges: [{ position: [1, 7], bpm: 60 }] }]));
    expect(t.tempo.map((p) => p.tick)).toEqual([0, 2 * 3840 + 3840 * (1 / 7)]);
  });
});

describe('tempo map, tick ↔ ms and durationMs', () => {
  it('A34: the last tempo played continues across a repeat', () => {
    const t = timelineOf(
      documentOf([{}, { s: true }, { e: 2, tempoChanges: [{ position: [1, 2], bpm: 60 }] }, {}]),
    );
    // Order 0 1 2 1 2 3. Bar 0 and bar 1 at 120 (2000 + 2000); bar 2: half at 120, half at 60
    // (1000 + 2000); bar 1 again stays at 60 (4000); bar 2 again at 60 (4000); bar 3 at 60 (4000).
    expect(t.tempo.map((p) => [p.tick, p.bpm])).toEqual([
      [0, 120],
      [9600, 60],
      [17280, 60],
    ]);
    expect(t.durationMs).toBe(2000 + 2000 + 3000 + 4000 + 4000 + 4000);
  });

  it("A34: every occurrence re-applies its bar's changes, bar 0's starting tempo too", () => {
    const t = timelineOf(
      documentOf([{ s: true }, { e: 2, tempoChanges: [{ position: [1, 2], bpm: 60 }] }, {}]),
    );
    expect(t.tempo.map((p) => [p.tick, p.bpm])).toEqual([
      [0, 120],
      [5760, 60],
      [7680, 120],
      [13440, 60],
    ]);
    expect(t.durationMs).toBe(2000 + 3000 + 2000 + 3000 + 4000);
  });

  it('A33: tempo positions in a pickup bar use the nominal length; points are ordered by tick', () => {
    const pickup = bar([beat(4, [note({ pitch: 60 })])]);
    const doc = documentOf(
      [
        {
          isAnacrusis: true,
          tempoChanges: [
            { position: [0, 1], bpm: 120 },
            { position: [1, 2], bpm: 90 },
          ],
        },
        { tempoChanges: [{ position: [0, 1], bpm: 60 }] },
      ],
      [track('piano', [pitchStaff([pickup, bar([rest(1)])])])],
    );
    // Pickup 960 ticks; its change at 1/2 of 3840 lies at 1920, after bar 1's change at 960.
    expect(timelineOf(doc).tempo.map((p) => [p.tick, p.bpm])).toEqual([
      [0, 120],
      [960, 60],
      [1920, 90],
    ]);
  });

  it('A41: fermatas add no time', () => {
    const plain = timelineOf(documentOf([{}, {}]));
    const held = timelineOf(documentOf([{ fermatas: [{ position: [0, 1] }] }, {}]));
    expect(held.durationMs).toBe(plain.durationMs);
    expect(plain.durationMs).toBe(4000);
  });

  it('converts ticks and ms both ways, clamped to the timeline', () => {
    const t = timelineOf(documentOf([{}, { tempoChanges: [{ position: [0, 1], bpm: 60 }] }]));
    expect(t.durationMs).toBe(2000 + 4000);
    expect(tickToMs(t, 1920)).toBe(1000);
    expect(tickToMs(t, 3840 + 960)).toBe(3000);
    expect(msToTick(t, 3000)).toBe(4800);
    for (const tick of [0, 100, 3839, 3840, 5000, 7680])
      expect(msToTick(t, tickToMs(t, tick))).toBeCloseTo(tick, 9);
    expect(tickToMs(t, -5)).toBe(0);
    expect(tickToMs(t, 1e9)).toBe(6000);
    expect(msToTick(t, 1e9)).toBe(7680);
  });

  it('the D.C. al Fine timeline ends at the Fine bar', () => {
    const t = timelineOf(
      documentOf([{}, { direction: 'fine' }, {}, { direction: 'daCapoAlFine' }]),
    );
    expect(t.played.map((b) => b.bar)).toEqual([0, 1, 2, 3, 0, 1]);
    expect(t.durationMs).toBe(6 * 2000);
  });

  it('is pure: the document is not changed', () => {
    const doc = documentOf([{ s: true }, { a: [1], e: 2 }, { a: [2] }, {}, { e: 2 }]);
    const copy = JSON.stringify(doc);
    buildTimeline(doc);
    expect(JSON.stringify(doc)).toBe(copy);
  });
});

describe('lead-in: a before-beat grace at the very start (alphaTab tick shift)', () => {
  const grace = () => beat(8, [note({ pitch: 59 })], { grace: 'beforeBeat' });

  it('a regular first bar: the grace lies before score tick 0; 0 ms is its start', () => {
    const first = bar([
      grace(),
      beat(4, [note({ pitch: 60 })]),
      beat(4, [note({ pitch: 60 })]),
      beat(2, [note({ pitch: 60 })]),
    ]);
    const t = timelineOf(
      documentOf([{}, {}], [track('piano', [pitchStaff([first, bar([rest(1)])])])]),
    );
    expect(t.leadInTicks).toBe(120);
    expect(t.written.barStartTicks).toEqual([0, 3840]); // score positions are not shifted
    expect(t.played.map((b) => b.startTick)).toEqual([0, 3840]);
    expect(t.tempo[0]).toEqual({ tick: -120, bpm: 120, ms: 0 });
    expect(tickToMs(t, -120)).toBe(0);
    expect(tickToMs(t, 0)).toBe(62.5); // score tick 0 after the lead-in
    expect(t.durationMs).toBe(62.5 + 4000);
  });

  it('a pickup: the grace is in the pickup length and in the lead-in (counted twice, as alphaTab)', () => {
    const pickup = bar([grace(), beat(4, [note({ pitch: 60 })])]);
    const t = timelineOf(
      documentOf(
        [{ isAnacrusis: true }, {}],
        [track('piano', [pitchStaff([pickup, bar([rest(1)])])])],
      ),
    );
    expect(t.leadInTicks).toBe(120);
    expect(t.written.barLengthTicks[0]).toBe(1080);
    expect(t.totalTicks).toBe(1080 + 3840);
    expect(t.durationMs).toBe(((120 + 1080 + 3840) * 60_000) / (120 * 960));
  });

  it('tickToMs and msToTick share the audio-time origin around the lead-in and tick 0', () => {
    const first = bar([grace(), beat(1, [note({ pitch: 60 })])]);
    const t = timelineOf(documentOf([{}], [track('piano', [pitchStaff([first])])]));
    for (const tick of [-120, -60, -1, 0, 1, 960, 3840])
      expect(msToTick(t, tickToMs(t, tick))).toBeCloseTo(tick, 9);
    expect(msToTick(t, 0)).toBe(-120);
    expect(msToTick(t, 62.5)).toBeCloseTo(0, 9);
    expect(tickToMs(t, -500)).toBe(0); // clamped to the origin
    expect(msToTick(t, -5)).toBe(-120);
    expect(tickToMs(t, 1e9)).toBe(t.durationMs);
  });

  it("bar 0's own tempo changes stay unshifted in alphaTab, so they lie lead-in ticks earlier", () => {
    const first = bar([grace(), beat(1, [note({ pitch: 60 })])]);
    const t = timelineOf(
      documentOf(
        [
          {
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 60 },
            ],
          },
          {},
        ],
        [track('piano', [pitchStaff([first, bar([rest(1)])])])],
      ),
    );
    expect(t.tempo.map((p) => [p.tick, p.bpm])).toEqual([
      [-120, 120],
      [1920 - 120, 60],
    ]);
  });

  it('an on-beat grace at the start, or a grace later in the bar, adds no lead-in', () => {
    const onBeat = bar([
      beat(8, [note({ pitch: 59 })], { grace: 'onBeat' }),
      beat(1, [note({ pitch: 60 })]),
    ]);
    expect(timelineOf(documentOf([{}], [track('piano', [pitchStaff([onBeat])])])).leadInTicks).toBe(
      0,
    );
    const later = bar([beat(2, [note({ pitch: 57 })]), grace(), beat(2, [note({ pitch: 60 })])]);
    expect(timelineOf(documentOf([{}], [track('piano', [pitchStaff([later])])])).leadInTicks).toBe(
      0,
    );
  });
});

describe('grace lengths: alphaTab 1.9.0 sets them from the group size, not the written value (A40)', () => {
  // alphaTab `Voice.finish` groups consecutive grace beats; `Beat.finish` replaces each grace's
  // duration by the group size (1 → eighth, 2 → 16th, 3+ → 32nd) before `updateDurations` turns
  // it into a playback length (eighth → 32nd = 120 ticks, 16th → 64th = 60, 32nd → 128th = 30).
  const grace = (value: 4 | 8 | 16 | 32, kind: 'beforeBeat' | 'onBeat' = 'beforeBeat') =>
    beat(value, [note({ pitch: 59 })], { grace: kind });
  const main = () => beat(1, [note({ pitch: 60 })]);
  const leadOf = (...beats: ReturnType<typeof beat>[]) =>
    timelineOf(documentOf([{}], [track('piano', [pitchStaff([bar(beats)])])]));

  it.each([
    ['one 16th', [16], 120],
    ['one 32nd', [32], 120],
    ['one quarter', [4], 120],
    ['two 8ths', [8, 8], 120],
    ['two 32nds', [32, 32], 120],
    ['three 8ths', [8, 8, 8], 90],
    ['three 16ths', [16, 16, 16], 90],
    ['five 16ths', [16, 16, 16, 16, 16], 150],
  ] as const)('a leading group of %s', (_name, values, lead) => {
    const t = leadOf(...values.map((value) => grace(value)), main());
    expect(t.leadInTicks).toBe(lead);
    expect(t.tempo[0]).toEqual({ tick: -lead, bpm: 120, ms: 0 });
    expect(tickToMs(t, 0)).toBe((lead * 60_000) / (120 * 960));
    expect(t.played.map((b) => b.startTick)).toEqual([0]); // score positions are not shifted
    expect(t.durationMs).toBe(((lead + 3840) * 60_000) / (120 * 960));
  });

  it('regression: one leading 16th grace (synthetic-finished) is 120 ticks, not 60', () => {
    const t = leadOf(grace(16), beat(4, [note({ pitch: 59 })]), beat(2, [note({ pitch: 60 })]));
    expect(t.leadInTicks).toBe(120);
    expect(tickToMs(t, -120)).toBe(0);
    expect(tickToMs(t, 0)).toBe(62.5);
  });

  it('a pickup: the group-size length is in the pickup and in the lead-in', () => {
    const pickupOf = (...beats: ReturnType<typeof beat>[]) =>
      timelineOf(
        documentOf(
          [{ isAnacrusis: true }, {}],
          [track('piano', [pitchStaff([bar(beats), bar([rest(1)])])])],
        ),
      );
    const one = pickupOf(grace(16), beat(4, [note({ pitch: 60 })]));
    expect([one.written.barLengthTicks[0], one.leadInTicks]).toEqual([960 + 120, 120]);
    const three = pickupOf(grace(8), grace(8), grace(8), beat(4, [note({ pitch: 60 })]));
    expect([three.written.barLengthTicks[0], three.leadInTicks]).toEqual([960 + 90, 90]);
    // On-beat graces take their time from the main beat: no pickup growth, no lead-in.
    const onBeat = pickupOf(
      grace(16, 'onBeat'),
      grace(16, 'onBeat'),
      beat(4, [note({ pitch: 60 })]),
    );
    expect([onBeat.written.barLengthTicks[0], onBeat.leadInTicks]).toEqual([960, 0]);
  });

  it('several voices and staves: the earliest group decides the lead-in', () => {
    const upper = bar([grace(16), grace(16), grace(16), main()]); // 90
    const lower = bar([grace(32), main()]); // 120
    const t = timelineOf(
      documentOf([{}], [track('piano', [pitchStaff([upper]), pitchStaff([lower])])]),
    );
    expect(t.leadInTicks).toBe(120);
  });

  it('graces later in the bar, on-beat graces at the start and scores without graces: no lead-in', () => {
    expect(
      leadOf(beat(2, [note({ pitch: 57 })]), grace(16), beat(2, [note({ pitch: 60 })])).leadInTicks,
    ).toBe(0);
    expect(leadOf(grace(16, 'onBeat'), main()).leadInTicks).toBe(0);
    const plain = leadOf(main());
    expect([plain.leadInTicks, plain.totalTicks, plain.durationMs]).toEqual([0, 3840, 2000]);
  });
});

describe('the end of the score: nothing positioned at or after it takes effect', () => {
  // The score ends at the end of its last played bar (`totalTicks`). Positions are fractions of
  // the nominal bar (A33), so in a pickup played last, a position past its real length lies after
  // the end. alphaTab 1.9.0 writes such a tempo change anyway and its MIDI then ends there: a
  // silent tail. The tempo map holds no point at or after the end.
  const quarter = () => bar([beat(4, [note({ pitch: 60 })])]);
  const piano = (bars: ReturnType<typeof bar>[]) => [track('piano', [pitchStaff(bars)])];
  const tempoOf = (t: Timeline) => t.tempo.map((p) => [p.tick, p.bpm, p.ms]);

  it('regression: a one-bar pickup with a change at 1/2 of 4/4 ends at 960 ticks / 500 ms, no point at 1920', () => {
    const t = timelineOf(
      documentOf(
        [
          {
            isAnacrusis: true,
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 90 },
            ],
          },
        ],
        piano([quarter()]),
      ),
    );
    expect([t.totalTicks, t.durationMs]).toEqual([960, 500]);
    expect(tempoOf(t)).toEqual([[0, 120, 0]]);
  });

  it('a change exactly at the pickup end is after the last tick: dropped; one inside it stays', () => {
    const at = (position: [number, number]) =>
      timelineOf(
        documentOf(
          [
            {
              isAnacrusis: true,
              tempoChanges: [
                { position: [0, 1], bpm: 120 },
                { position, bpm: 60 },
              ],
            },
          ],
          piano([quarter()]),
        ),
      );
    expect(tempoOf(at([1, 4]))).toEqual([[0, 120, 0]]);
    const inside = at([1, 8]);
    expect(tempoOf(inside)).toEqual([
      [0, 120, 0],
      [480, 60, 250],
    ]);
    expect(inside.durationMs).toBe(250 + 500);
  });

  it('a pickup that is not played last keeps its change: it falls inside the next bar (A33, unchanged)', () => {
    const t = timelineOf(
      documentOf(
        [
          {
            isAnacrusis: true,
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 60 },
            ],
          },
          {},
        ],
        piano([quarter(), bar([rest(1)])]),
      ),
    );
    expect(tempoOf(t)).toEqual([
      [0, 120, 0],
      [1920, 60, 1000],
    ]);
    expect(t.durationMs).toBe(1000 + 3000); // 960 → 1920 at 120 bpm, then 2880 ticks at 60 bpm
  });

  it('D.C. al Fine ending in the pickup: the change counts on the first pass, not after the end', () => {
    const t = timelineOf(
      documentOf(
        [
          {
            isAnacrusis: true,
            direction: 'fine',
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 60 },
            ],
          },
          {},
          { direction: 'daCapoAlFine' },
        ],
        piano([quarter(), bar([rest(1)]), bar([rest(1)])]),
      ),
    );
    expect(t.played.map((b) => [b.bar, b.startTick])).toEqual([
      [0, 0],
      [1, 960],
      [2, 4800],
      [0, 8640],
    ]);
    expect(t.totalTicks).toBe(9600);
    // The first pass's change at 1920; the last pass's at 8640 + 1920 = 10560 is after the end.
    expect(t.tempo.map((p) => [p.tick, p.bpm])).toEqual([
      [0, 120],
      [1920, 60],
      [8640, 120],
    ]);
    expect(t.durationMs).toBe(1000 + 7000 + 500); // 0–1920 at 120, 1920–8640 at 60, 8640–9600 at 120
  });

  it('a leading grace with a terminal pickup: the change (written lead-in ticks earlier) is still after the end', () => {
    const pickup = bar([
      beat(8, [note({ pitch: 59 })], { grace: 'beforeBeat' }),
      beat(4, [note({ pitch: 60 })]),
    ]);
    const t = timelineOf(
      documentOf(
        [
          {
            isAnacrusis: true,
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 90 },
            ],
          },
        ],
        piano([pickup]),
      ),
    );
    expect([t.leadInTicks, t.totalTicks]).toEqual([120, 1080]);
    expect(tempoOf(t)).toEqual([[-120, 120, 0]]);
    expect(t.durationMs).toBe(((120 + 1080) * 60_000) / (120 * 960));
  });

  it('an under-full last bar (not a pickup) lasts its nominal length: the rest is notated silence', () => {
    const t = timelineOf(documentOf([{}, {}], piano([bar([rest(1)]), quarter()])));
    expect([t.totalTicks, t.durationMs]).toEqual([7680, 4000]);
  });
});
