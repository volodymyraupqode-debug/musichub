// NoteEvents (ADR-0002 A42–A43). Expected values come from alphaTab 1.9.0 itself wherever the
// contract says "as alphaTab plays it": the events are compared with an independent run of
// alphaTab's MIDI generator through its own `AlphaSynthMidiFileHandler`, and with the Playback
// Score's MIDI. Hand-written expectations only for what the contract defines itself (identity,
// hands, percussion key, ties, timing on the canonical timeline). Node only: no audio, no browser.
import * as alphaTab from '@coderline/alphatab';
import {
  buildTimeline,
  tickToMs,
  type Beat,
  type MhdDocument,
  type NoteEvent,
} from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { createBuilder } from '../test-support/mhd-builder.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { notes, quietSettings } from '../test-support/playback-midi.js';
import { manyTracksDocument, pedalDocument } from '../test-support/playback-synthetic.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { generatePlaybackMidi } from './midi.js';
import { buildNoteEvents } from './note-events.js';
import { applyBrushDefault, toPlaybackScore } from './to-playback-score.js';

const TUNING = [64, 59, 55, 50, 45, 40];

function eventsOf(doc: MhdDocument) {
  const result = buildNoteEvents(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

/** Note-ons of alphaTab's own MIDI for the document's Score with the Playback brush default. */
function alphaTabNotes(doc: MhdDocument) {
  const render = toAlphaTab(doc);
  if (!render.ok) throw new Error('setup');
  applyBrushDefault(doc, (id) => render.idMap.get<alphaTab.model.Beat>(id));
  const file = new alphaTab.midi.MidiFile();
  const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(file);
  const generator = new alphaTab.midi.MidiFileGenerator(render.score, quietSettings(), handler);
  generator.applyTranspositionPitches = false;
  generator.generate();
  return notes(file).map((n) => ({
    track: n.track,
    key: n.key,
    start: n.on - handler.tickShift,
    length: n.off - n.on,
  }));
}

/** The events as alphaTab-comparable tuples, sorted like `notes()`. */
function tuples(doc: MhdDocument, events: readonly NoteEvent[]) {
  const trackIndex = new Map(doc.tracks.map((t, i) => [t.id, i]));
  return events
    .map((e) => ({
      track: trackIndex.get(e.trackId) ?? -1,
      key: e.pitch,
      start: e.startTick,
      length: e.durationTicks,
    }))
    .sort((a, b) => a.start - b.start || a.track - b.track || a.key - b.key);
}

function guitarDocument(
  beats: (b: ReturnType<typeof createBuilder>) => Beat[][],
  masterBars?: (
    b: ReturnType<typeof createBuilder>,
  ) => Parameters<ReturnType<typeof createBuilder>['document']>[0],
) {
  const b = createBuilder('NE');
  const bars = beats(b);
  return b.document(
    masterBars ? masterBars(b) : bars.map((_, i) => (i === 0 ? b.firstBar() : b.masterBar())),
    [
      b.track(
        'Guitar',
        [
          b.staff(
            bars.map((beatList) => b.bar([beatList])),
            {
              display: { standard: true, tab: true, slash: false, numbered: false },
              stringed: { tuning: TUNING, capo: 0, fretCount: 24 },
              transpositionPitch: -12,
            },
          ),
        ],
        { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
      ),
    ],
  );
}

const fret = (
  b: ReturnType<typeof createBuilder>,
  string: number,
  value: number,
  fields: Partial<Omit<Beat, 'id' | 'notes'>> = {},
  effects?: object,
) => b.beat([b.note({ string, fret: value, ...(effects ? { effects } : {}) })], fields);

describe('NoteEvents: identity, timing and alphaTab parity', () => {
  it('ordinary notes: one event each, subIndex 0, timed by the canonical timeline', () => {
    const b = createBuilder('OR');
    const doc = b.document(
      [b.firstBar()],
      [b.track('Piano', [b.staff([b.bar([b.quarters(60)])])])],
    );
    const { events } = eventsOf(doc);
    const timeline = buildTimeline(doc);
    if (!timeline.ok) throw new Error('setup');
    expect(events.map((e) => [e.startTick, e.durationTicks, e.playIndex, e.subIndex])).toEqual([
      [0, 960, 0, 0],
      [960, 960, 0, 0],
      [1920, 960, 0, 0],
      [2880, 960, 0, 0],
    ]);
    for (const e of events) {
      expect(e.startMs).toBe(tickToMs(timeline.timeline, e.startTick));
      expect(e.durationMs).toBe(
        tickToMs(timeline.timeline, e.startTick + e.durationTicks) - e.startMs,
      );
    }
    expect(new Set(events.map((e) => e.noteId)).size).toBe(4);
  });

  it.each<[string, () => MhdDocument]>([
    [
      'staccato, let ring, palm mute, dead note, ghost, accent',
      () =>
        guitarDocument((b) => [
          [
            fret(b, 1, 0, {}, { staccato: true }),
            fret(b, 2, 1, {}, { letRing: true }),
            fret(b, 3, 2, {}, { palmMute: true }),
            fret(b, 4, 3, {}, { deadNote: true }),
          ],
          [
            fret(b, 1, 5, { dynamic: 'pp' }, { ghost: true }),
            fret(b, 1, 5, {}, { accent: 'normal' }),
            fret(b, 1, 5, {}, { accent: 'heavy' }),
            fret(b, 1, 5, {}, { hammerPullOrigin: true }),
          ],
        ]),
    ],
    [
      'ties and a legato slide',
      () =>
        guitarDocument((b) => [
          [
            fret(b, 1, 0, { duration: b.duration(2) }),
            b.beat([b.note({ string: 1, fret: 0, tiedFromPrevious: true })], {
              duration: b.duration(2),
            }),
          ],
          [
            fret(b, 2, 2, { duration: b.duration(2) }, { slideOut: 'legato' }),
            fret(b, 2, 4, { duration: b.duration(2) }),
          ],
        ]),
    ],
    [
      'grace notes, a chord and tuplets',
      () =>
        guitarDocument((b) => [
          [
            fret(b, 1, 0, { grace: 'beforeBeat', duration: b.duration(16) }),
            b.beat(
              [
                b.note({ string: 1, fret: 3 }),
                b.note({ string: 2, fret: 3 }),
                b.note({ string: 3, fret: 0 }),
              ],
              { duration: b.duration(2) },
            ),
            fret(b, 2, 1, { grace: 'onBeat', duration: b.duration(8) }),
            ...[0, 1, 2].map((i) =>
              fret(b, 3, i, { duration: { value: 8, dots: 0, tuplet: { actual: 3, normal: 2 } } }),
            ),
            fret(b, 4, 2),
          ],
        ]),
    ],
    [
      'trill and tremolo picking',
      () =>
        guitarDocument((b) => [
          [
            fret(b, 1, 5, { duration: b.duration(2) }, { trill: { fret: 7, speed: 16 } }),
            fret(b, 2, 5, { duration: b.duration(2), effects: { tremoloPicking: 16 } }),
          ],
        ]),
    ],
    [
      'brush strokes (Playback brush default)',
      () =>
        guitarDocument((b) => [
          [
            b.beat(
              TUNING.map((_, i) => b.note({ string: i + 1, fret: 0 })),
              { duration: b.duration(2), effects: { brush: { direction: 'down' } } },
            ),
            b.beat(
              TUNING.map((_, i) => b.note({ string: i + 1, fret: 2 })),
              {
                duration: b.duration(2),
                effects: { brush: { direction: 'up', duration: b.duration(16) } },
              },
            ),
          ],
        ]),
    ],
  ])('%s: the same note-ons, lengths and keys as alphaTab', (_name, make) => {
    const doc = make();
    const { events } = eventsOf(doc);
    expect(tuples(doc, events)).toEqual(alphaTabNotes(doc));
  });

  it("velocity is alphaTab's (dynamic and accent adjustments), not Note.velocity, which stays reported", () => {
    const doc = guitarDocument((b) => [
      [
        fret(b, 1, 5),
        fret(b, 1, 5, {}, { accent: 'normal' }),
        fret(b, 1, 5, {}, { accent: 'heavy' }),
        b.beat([b.note({ string: 1, fret: 5, velocity: 3 })]),
      ],
    ]);
    const result = eventsOf(doc);
    const [plain, normal, heavy, explicit] = result.events.map((e) => e.velocity);
    // alphaTab's own MIDI for the same Score: its note-on velocities, in order.
    const render = toAlphaTab(doc);
    if (!render.ok) throw new Error('setup');
    const file = new alphaTab.midi.MidiFile();
    new alphaTab.midi.MidiFileGenerator(
      render.score,
      quietSettings(),
      new alphaTab.midi.AlphaSynthMidiFileHandler(file),
    ).generate();
    const played = file.events
      .filter((e): e is alphaTab.midi.NoteOnEvent => e instanceof alphaTab.midi.NoteOnEvent)
      .map((e) => e.noteVelocity);
    expect([plain, normal, heavy, explicit]).toEqual(played);
    expect(plain).toBeLessThan(normal ?? 0);
    expect(normal).toBeLessThan(heavy ?? 0);
    expect(explicit).toBe(plain); // Note.velocity 3 is not used
    // The adapter's existing diagnostic for Note.velocity is kept, unchanged.
    expect(result.diagnostics.find((d) => d.feature === 'note.velocity')).toMatchObject({
      code: 'playback-ignored',
      detail: expect.stringContaining('alphaTab has no per-note velocity'),
    });
  });

  it('a trill alternates the note and trill pitches; tremolo picking repeats; subIndex in note-on order', () => {
    const doc = guitarDocument((b) => [
      [
        fret(b, 1, 5, { duration: b.duration(2) }, { trill: { fret: 7, speed: 16 } }),
        fret(b, 2, 5, { duration: b.duration(2), effects: { tremoloPicking: 16 } }),
      ],
    ]);
    const { events } = eventsOf(doc);
    const trill = events.filter((e) => e.pitch === 69 || e.pitch === 71);
    expect(new Set(trill.map((e) => e.noteId)).size).toBe(1);
    expect(trill.map((e) => [e.subIndex, e.pitch])).toEqual(
      trill.map((_, i) => [i, i % 2 === 0 ? 69 : 71]),
    );
    const tremolo = events.filter((e) => e.pitch === 64 && e.startTick >= 1920);
    expect(tremolo.length).toBeGreaterThan(1);
    expect(tremolo.map((e) => e.subIndex)).toEqual(tremolo.map((_, i) => i));
    for (const list of [trill, tremolo]) {
      for (let i = 1; i < list.length; i++)
        expect(list[i]?.startTick).toBeGreaterThan(list[i - 1]?.startTick ?? 0);
    }
  });

  it('repeated occurrences: distinct playIndex, independent subIndex sequences', () => {
    const doc = guitarDocument(
      (b) => [
        [fret(b, 1, 5, { duration: b.duration(1) }, { trill: { fret: 7, speed: 16 } })],
        [fret(b, 1, 0, { duration: b.duration(1) })],
      ],
      (b) => [b.firstBar({ repeatStart: true }), b.masterBar({ repeatEnd: { count: 2 } })],
    );
    const { events } = eventsOf(doc);
    const trill = events.filter((e) => e.pitch === 69 || e.pitch === 71);
    const byPlay = [0, 2].map((p) => trill.filter((e) => e.playIndex === p).map((e) => e.subIndex));
    expect(byPlay[0]).toEqual(byPlay[1]);
    expect(byPlay[0]?.[0]).toBe(0);
    expect(new Set(trill.map((e) => e.noteId)).size).toBe(1);
    expect(trill.filter((e) => e.playIndex === 2)[0]?.startTick).toBe(2 * 3840);
  });

  it('the brush uses the Playback span: the events equal the Playback Score MIDI, not the Render span 0', () => {
    const doc = guitarDocument((b) => [
      [
        b.beat(
          TUNING.map((_, i) => b.note({ string: i + 1, fret: 0 })),
          { duration: b.duration(1), effects: { brush: { direction: 'down' } } },
        ),
      ],
    ]);
    const { events } = eventsOf(doc);
    const playback = toPlaybackScore(doc);
    if (!playback.ok) throw new Error('setup');
    const midi = generatePlaybackMidi(playback.score, quietSettings());
    expect(tuples(doc, events).map(({ key, start, length }) => ({ key, start, length }))).toEqual(
      notes(midi.midi).map((n) => ({
        key: n.key,
        start: n.on - midi.tickShift,
        length: n.off - n.on,
      })),
    );
    expect(new Set(events.map((e) => e.startTick)).size).toBe(6); // staggered, not all at 0
  });
});

describe('NoteEvents: contract rules', () => {
  it("percussion keeps the MHD GM key (A12): 42 + halfOpen is 42, not alphaTab's 46", () => {
    const b = createBuilder('PC');
    const doc = b.document(
      [b.firstBar()],
      [
        b.track(
          'Drums',
          [
            b.staff([
              b.bar([
                [0, 1, 2, 3].map(() => b.beat([b.note({ pitch: 42, drumTechnique: 'halfOpen' })])),
              ]),
            ]),
          ],
          {
            instrument: { family: 'drums', midiProgram: 0, percussion: true },
          },
        ),
      ],
    );
    const { events } = eventsOf(doc);
    expect(events.map((e) => e.pitch)).toEqual([42, 42, 42, 42]);
    expect(alphaTabNotes(doc).map((n) => n.key)).toEqual([46, 46, 46, 46]);
  });

  it('hands: Note → Staff → two-staff keyboard default → null', () => {
    const b = createBuilder('HD');
    const grand = b.track('Piano', [
      b.staff([b.bar([b.quarters(72)])]),
      b.staff([b.bar([b.quarters(48)])]),
    ]);
    const single = b.track('Synth', [b.staff([b.bar([b.quarters(60)])])], {
      instrument: { family: 'synth', midiProgram: 80, percussion: false },
    });
    const marked = b.track('Piano 2', [
      b.staff(
        [b.bar([[b.beat([b.note({ pitch: 62, hand: 'left' })]), ...b.quarters(64).slice(1)]])],
        { hand: 'right' },
      ),
    ]);
    const guitar = b.track('Guitar', [b.staff([b.bar([b.quarters(55)])])], {
      instrument: { family: 'guitar', midiProgram: 25, percussion: false },
    });
    const doc = b.document([b.firstBar()], [grand, single, marked, guitar]);
    const { events } = eventsOf(doc);
    const handsOf = (trackId: string) => [
      ...new Set(
        events.filter((e) => e.trackId === trackId).map((e) => `${e.pitch}:${String(e.hand)}`),
      ),
    ];
    expect(handsOf(grand.id)).toEqual(['72:right', '48:left']);
    expect(handsOf(single.id)).toEqual(['60:null']);
    expect(handsOf(marked.id)).toEqual(['62:left', '64:right']);
    expect(handsOf(guitar.id)).toEqual(['55:null']);
  });

  it('every track, also one the Playback Score leaves out (A5)', () => {
    const doc = manyTracksDocument();
    const excluded = doc.tracks[18];
    const playback = toPlaybackScore(doc);
    if (!playback.ok || !excluded) throw new Error('setup');
    expect(playback.channels.tracks[18]?.playback).toBeNull();
    const { events } = eventsOf(doc);
    expect(events.filter((e) => e.trackId === excluded.id)).toHaveLength(4);
    expect(new Set(events.map((e) => e.trackId)).size).toBe(19);
  });

  it('a leading before-beat grace has a negative tick and starts at 0 ms', () => {
    const doc = guitarDocument((b) => [
      [
        fret(b, 1, 0, { grace: 'beforeBeat', duration: b.duration(8) }),
        ...[0, 1, 2, 3].map(() => fret(b, 1, 3)),
      ],
    ]);
    const { events } = eventsOf(doc);
    expect(events[0]).toMatchObject({ startTick: -120, startMs: 0, pitch: 64 });
    expect(events[1]).toMatchObject({ startTick: 0, startMs: 62.5 });
  });

  it('the sustain pedal does not lengthen events', () => {
    const staves = (pedal: boolean) =>
      [
        {
          bars: [
            [60, 62, 64, 65],
            [67, 67, 67, 67],
          ],
          ...(pedal ? { pedal: { 0: [[0, 1, 'down']], 1: [[1, 2, 'up']] } } : {}),
        },
      ] as Parameters<typeof pedalDocument>[0];
    const held = eventsOf(pedalDocument(staves(true))).events.map((e) => [
      e.startTick,
      e.durationTicks,
    ]);
    const plain = eventsOf(pedalDocument(staves(false))).events.map((e) => [
      e.startTick,
      e.durationTicks,
    ]);
    expect(held).toEqual(plain);
    expect(held.every(([, length]) => length === 960)).toBe(true);
  });

  it('a tie across a repeat return: written order, reported; the destination is not struck', () => {
    const doc = guitarDocument(
      (b) => [
        [fret(b, 1, 0, { duration: b.duration(1) })],
        [fret(b, 1, 0, { duration: b.duration(2) }), fret(b, 1, 2, { duration: b.duration(2) })],
        [
          b.beat([b.note({ string: 1, fret: 2, tiedFromPrevious: true })], {
            duration: b.duration(1),
          }),
        ],
      ],
      (b) => [
        b.firstBar({ repeatStart: true }),
        b.masterBar({ repeatEnd: { count: 2 } }),
        b.masterBar(),
      ],
    );
    const result = eventsOf(doc);
    const tie = result.diagnostics.find((d) => d.feature === 'note.tiedFromPrevious');
    expect(tie).toMatchObject({ code: 'engine-policy', severity: 'warning', location: { bar: 1 } });
    expect(tie?.mhdIds).toHaveLength(2);
    // The origin (bar 1, second half) lasts into bar 2 on both passes, as alphaTab plays it.
    const origins = result.events.filter((e) => e.pitch === 66);
    expect(origins.map((e) => [e.playIndex, e.durationTicks])).toEqual([
      [1, 1920 + 3840],
      [3, 1920 + 3840],
    ]);
    expect(tuples(doc, result.events)).toEqual(alphaTabNotes(doc));
  });

  it('a tie across a jump (D.S. al Fine) is reported; a tie the played order keeps is not', () => {
    // Played 0 1 2 0 1: on the second pass bar 1 (the tie origin) ends the piece at Fine instead
    // of reaching bar 2 (the destination).
    const jump = guitarDocument(
      (b) => [
        [fret(b, 1, 3, { duration: b.duration(1) })],
        [fret(b, 1, 0, { duration: b.duration(2) }), fret(b, 1, 2, { duration: b.duration(2) })],
        [
          b.beat([b.note({ string: 1, fret: 2, tiedFromPrevious: true })], {
            duration: b.duration(1),
          }),
        ],
      ],
      (b) => [
        b.firstBar({ direction: 'segno' }),
        b.masterBar({ direction: 'fine' }),
        b.masterBar({ direction: 'dalSegnoAlFine' }),
      ],
    );
    const result = eventsOf(jump);
    expect(result.events.filter((e) => e.pitch === 66).map((e) => e.playIndex)).toEqual([1, 4]);
    expect(result.diagnostics.filter((d) => d.feature === 'note.tiedFromPrevious')).toHaveLength(1);
    expect(tuples(jump, result.events).slice(0, 4)).toEqual(alphaTabNotes(jump).slice(0, 4));
    // A tie inside bars always played in order: no report.
    const kept = guitarDocument((b) => [
      [fret(b, 1, 0, { duration: b.duration(1) })],
      [
        b.beat([b.note({ string: 1, fret: 0, tiedFromPrevious: true })], {
          duration: b.duration(1),
        }),
      ],
    ]);
    expect(eventsOf(kept).diagnostics.filter((d) => d.feature === 'note.tiedFromPrevious')).toEqual(
      [],
    );
    expect(eventsOf(kept).events).toHaveLength(1);
  });

  it('an MHD order alphaTab does not play (A29): events follow the MHD order, reported', () => {
    const b = createBuilder('AO');
    const doc = b.document(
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
    const result = eventsOf(doc);
    const order = [...new Set(result.events.map((e) => `${e.playIndex}:${e.pitch}`))].map(
      (k) => Number(k.split(':')[1]) - 60,
    );
    expect(order).toEqual([0, 1, 2, 1, 2, 3, 4, 3, 4, 5]);
    expect(
      result.diagnostics.find(
        (d) => d.code === 'engine-policy' && d.feature === 'masterBar.repeatEnd',
      ),
    ).toBeDefined();
  });

  it('the repeat structure the timeline cannot order is invalid (owner decision M8): no events', () => {
    const b = createBuilder('UN');
    const doc = b.document(
      [
        b.firstBar({ repeatStart: true }),
        b.masterBar({ alternateEndings: [1], repeatEnd: { count: 2 } }),
        b.masterBar({ alternateEndings: [2], repeatStart: true }),
        b.masterBar({ repeatEnd: { count: 2 } }),
        b.masterBar(),
      ],
      [b.track('Piano', [b.staff([0, 1, 2, 3, 4].map(() => b.bar([b.quarters(60)])))])],
    );
    const result = buildNoteEvents(doc);
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.issues.map((issue) => issue.code)).toContain(
      'alternate-ending-opens-repeat',
    );
  });
});

describe('NoteEvents on every Render Score input (S5 evidence, Node only)', () => {
  // Where the MHD played order is alphaTab's (no order diagnostic), every event must be one of
  // alphaTab's own note-ons with the same tick, length and key; percussion keys follow A12 and are
  // compared by onset and length only. Inputs the timeline refuses or alphaTab orders differently
  // are listed, not compared.
  const outcome = RENDER_INPUTS.map((input) => {
    const doc = input.load();
    const result = buildNoteEvents(doc);
    if (!result.ok) return { name: input.name, status: 'refused' as const };
    if (result.diagnostics.some((d) => d.feature === 'masterBar.repeatEnd'))
      return { name: input.name, status: 'different order' as const };
    const percussion = new Set(doc.tracks.flatMap((t, i) => (t.instrument.percussion ? [i] : [])));
    const strip = (list: { track: number; key: number; start: number; length: number }[]) =>
      list
        .map((n) => (percussion.has(n.track) ? { ...n, key: -1 } : n))
        .sort(
          (a, b) => a.start - b.start || a.track - b.track || a.key - b.key || a.length - b.length,
        );
    return {
      name: input.name,
      status: 'compared' as const,
      ours: strip(tuples(doc, result.events)),
      theirs: strip(alphaTabNotes(doc)),
    };
  });

  it.each(outcome.filter((o) => o.status === 'compared').map((o) => [o.name, o] as const))(
    '%s: every note-on equals alphaTab',
    (_name, o) => {
      expect(o.status === 'compared' && o.ours).toEqual(o.status === 'compared' && o.theirs);
    },
  );

  it('lists the inputs that are not compared', () => {
    expect(
      outcome.filter((o) => o.status !== 'compared').map((o) => `${o.name}: ${o.status}`),
    ).toEqual([]); // all 29 inputs are compared (none refused, none in a different order)
  });
});
