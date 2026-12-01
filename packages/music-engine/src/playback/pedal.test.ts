// Playback-only sustain pedal (ADR-0002 A18, A28 P5; whole-keyboard-track rule). Event-level:
// expected ticks are worked out by hand (120 bpm, 4/4, quarter = 960 ticks, bar = 3840, no tick
// shift), never with the functions under test. The offline-synthesizer check renders the MIDI
// with alphaTab's own AlphaSynth in Node; it is NOT a listening check.
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { createBuilder } from '../test-support/mhd-builder.js';
import {
  energy,
  loadPlayback,
  notes,
  renderOffline,
  type PlayedNote,
} from '../test-support/playback-midi.js';
import { pedalDocument } from '../test-support/playback-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { pedalIntervals } from './pedal.js';

const Q = 960;
const BAR = 4 * Q;

/** (key, on, off) of the Playback MIDI notes of Score track `track`. */
function played(doc: MhdDocument, track = 0) {
  const loaded = loadPlayback(doc);
  const after = notes(loaded.file).filter((n) => n.track === track);
  const before = loaded.before.filter((n) => n.track === track);
  return { loaded, after, before, triples: after.map((n) => [n.key, n.on, n.off]) };
}

const quarters = (keys: number[], barStart = 0) => keys.map((key, k) => [key, barStart + k * Q]);
const withOff = (list: number[][], off: (on: number) => number) =>
  list.map(([key = 0, on = 0]) => [key, on, off(on)]);
const sortTriples = (list: number[][]) =>
  [...list].sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0) || (a[0] ?? 0) - (b[0] ?? 0));

describe('whole keyboard track: one pedal for all staves', () => {
  const upper = [72, 74, 76, 77];
  const lower = [48, 50, 52, 53];
  /** Pedal [960, 2880): notes starting at 960 and 1920 are held to 2880 (rules 1, 2, 4). */
  const held = (on: number) => (on === Q || on === 2 * Q ? 3 * Q : on + Q);

  it('a marking only on the lower staff sustains the notes of both staves', () => {
    const doc = pedalDocument([
      { bars: [upper] },
      {
        bars: [lower],
        pedal: {
          0: [
            [1, 4, 'down'],
            [3, 4, 'up'],
          ],
        },
      },
    ]);
    const { triples } = played(doc);
    expect(triples).toEqual(
      sortTriples([...withOff(quarters(upper), held), ...withOff(quarters(lower), held)]),
    );
  });

  it('a marking only on the upper staff sustains the notes of both staves', () => {
    const doc = pedalDocument([
      {
        bars: [upper],
        pedal: {
          0: [
            [1, 4, 'down'],
            [3, 4, 'up'],
          ],
        },
      },
      { bars: [lower] },
    ]);
    expect(played(doc).triples).toEqual(
      sortTriples([...withOff(quarters(upper), held), ...withOff(quarters(lower), held)]),
    );
  });

  it('two staves pedalling at different times combine with OR: down [0, 1920) ∪ [960, 2880)', () => {
    const doc = pedalDocument([
      {
        bars: [upper],
        pedal: {
          0: [
            [0, 1, 'down'],
            [1, 2, 'up'],
          ],
        },
      },
      {
        bars: [lower],
        pedal: {
          0: [
            [1, 4, 'down'],
            [3, 4, 'up'],
          ],
        },
      },
    ]);
    const { loaded, triples } = played(doc);
    const track = loaded.playback.score.tracks[0];
    if (!track) throw new Error('track missing');
    expect(pedalIntervals(track, loaded.rewritten.tickLookup, 0)).toEqual([{ down: 0, up: 3 * Q }]);
    const off = (on: number) => (on < 3 * Q ? 3 * Q : on + Q);
    expect(triples).toEqual(
      sortTriples([...withOff(quarters(upper), off), ...withOff(quarters(lower), off)]),
    );
  });

  it('overlapping intervals across staves and bars: released only when both are up', () => {
    const doc = pedalDocument([
      { bars: [upper, upper], pedal: { 0: [[3, 4, 'down']], 1: [[1, 4, 'up']] } },
      {
        bars: [lower, lower],
        pedal: {
          1: [
            [0, 1, 'down'],
            [1, 2, 'up'],
          ],
        },
      },
    ]);
    const { loaded } = played(doc);
    const track = loaded.playback.score.tracks[0];
    if (!track) throw new Error('track missing');
    // Upper down at 2880 … up at 4800; lower down at 3840 … up at 5760: one interval [2880, 5760).
    expect(pedalIntervals(track, loaded.rewritten.tickLookup, 0)).toEqual([
      { down: 3 * Q, up: BAR + 2 * Q },
    ]);
  });

  it('simultaneous conflicting transitions (upper up and lower down at one tick) keep the pedal down', () => {
    const doc = pedalDocument([
      {
        bars: [upper],
        pedal: {
          0: [
            [0, 1, 'down'],
            [1, 2, 'up'],
          ],
        },
      },
      {
        bars: [lower],
        pedal: {
          0: [
            [1, 2, 'down'],
            [3, 4, 'up'],
          ],
        },
      },
    ]);
    const { loaded, triples } = played(doc);
    const track = loaded.playback.score.tracks[0];
    if (!track) throw new Error('track missing');
    expect(pedalIntervals(track, loaded.rewritten.tickLookup, 0)).toEqual([{ down: 0, up: 3 * Q }]);
    // The same result with the staves swapped: the order of simultaneous transitions does not matter.
    const swapped = pedalDocument([
      {
        bars: [upper],
        pedal: {
          0: [
            [1, 2, 'down'],
            [3, 4, 'up'],
          ],
        },
      },
      {
        bars: [lower],
        pedal: {
          0: [
            [0, 1, 'down'],
            [1, 2, 'up'],
          ],
        },
      },
    ]);
    expect(played(swapped).triples).toEqual(triples);
  });

  it('two keyboard tracks have independent pedals', () => {
    const doc = pedalDocument(
      [
        {
          bars: [upper],
          pedal: {
            0: [
              [1, 4, 'down'],
              [3, 4, 'up'],
            ],
          },
        },
      ],
      {
        keyboard: [{ bars: [lower] }],
      },
    );
    const first = played(doc, 0);
    const second = played(doc, 1);
    expect(first.triples).toEqual(withOff(quarters(upper), held));
    expect(second.triples).toEqual(second.before.map((n) => [n.key, n.on, n.off]));
  });

  it('a non-keyboard track is not affected by a keyboard pedal', () => {
    const doc = pedalDocument([{ bars: [upper], pedal: { 0: [[0, 1, 'down']] } }], {
      guitar: [[60, 62, 64, 65]],
    });
    const piano = played(doc, 0);
    const guitar = played(doc, 1);
    // A pedal never released is released at the end of the last played bar (3840).
    expect(piano.triples).toEqual(withOff(quarters(upper), () => BAR));
    expect(guitar.triples).toEqual(guitar.before.map((n) => [n.key, n.on, n.off]));
    expect(guitar.after).toHaveLength(4);
  });

  it('a pedal marking on a non-keyboard track is rejected by validation (invariant 10)', () => {
    const doc = pedalDocument([{ bars: [upper] }], { guitar: [[60, 62, 64, 65]] });
    const guitarBar = doc.tracks[1]?.staves[0]?.bars[0];
    if (guitarBar) guitarBar.sustainPedal = [{ position: [0, 1], type: 'down' }];
    expect(() => loadPlayback(doc)).toThrow(/invalid-document/);
  });
});

describe('note rules 1–4', () => {
  /** One piano staff of staccato quarters (shorter note-offs make the rules visible). */
  function staccato(keys: number[][], pedal: Record<number, [number, number, 'down' | 'up'][]>) {
    const b = createBuilder('NR');
    return b.document(
      keys.map((_, index) => (index === 0 ? b.firstBar() : b.masterBar())),
      [
        b.track('Piano', [
          b.staff(
            keys.map((bar, index) => {
              const marks = pedal[index];
              return b.bar(
                [bar.map((key) => b.beat([b.note({ pitch: key, effects: { staccato: true } })]))],
                marks
                  ? {
                      sustainPedal: marks.map(([n, d, type]) => ({
                        position: [n, d] as [number, number],
                        type,
                      })),
                    }
                  : {},
              );
            }),
          ),
        ]),
      ],
    );
  }
  const offs = (list: PlayedNote[]) => list.map((n) => n.off);

  it('rule 1 and 2: a note sounding at pedal-down and a note started under the pedal end at pedal-up', () => {
    const { after, before } = played(
      staccato([[60, 62, 64, 65]], {
        0: [
          [1, 8, 'down'],
          [7, 8, 'up'],
        ],
      }),
    );
    // Pedal [480, 3360). Staccato note 0 (on 0) still sounds at 480 only if its off is later.
    const up = 3360;
    const expected = before.map((n) => (n.off > 480 && n.on < up ? Math.max(n.off, up) : n.off));
    expect(offs(after)).toEqual(expected);
    expect(offs(after).slice(1, 4)).toEqual([up, up, up]);
  });

  it('rule 4 and boundaries: a note ending at pedal-down or starting at pedal-up keeps its note-off', () => {
    const doc = pedalDocument([
      {
        bars: [[60, 62, 64, 65]],
        pedal: {
          0: [
            [1, 4, 'down'],
            [1, 2, 'up'],
          ],
        },
      },
    ]);
    // Pedal [960, 1920): note 0 ends at 960 (= down), note 2 starts at 1920 (= up): unchanged.
    expect(played(doc).triples).toEqual([
      [60, 0, Q],
      [62, Q, 2 * Q],
      [64, 2 * Q, 3 * Q],
      [65, 3 * Q, BAR],
    ]);
  });

  it('several intervals in one bar are applied separately', () => {
    const { after, before } = played(
      staccato([[60, 62, 64, 65]], {
        0: [
          [0, 1, 'down'],
          [1, 4, 'up'],
          [1, 2, 'down'],
          [3, 4, 'up'],
        ],
      }),
    );
    const intervals = [
      [0, Q],
      [2 * Q, 3 * Q],
    ];
    const expected = before.map((n) => {
      let off = n.off;
      for (const [down = 0, up = 0] of intervals)
        if (n.off > down && n.on < up) off = Math.max(off, up);
      return off;
    });
    expect(offs(after)).toEqual(expected);
    expect(offs(after)).toEqual([Q, before[1]?.off, 3 * Q, before[3]?.off]);
  });

  it('rule 3: a repeated key under the pedal ends the held note at the new note-on, ordered before it', () => {
    const doc = staccato([[60, 60, 62, 60]], {
      0: [
        [0, 1, 'down'],
        [7, 8, 'up'],
      ],
    });
    const { loaded, after } = played(doc);
    // Pedal [0, 3360): the first 60 is held until the second 60 starts (960); the second until the
    // third 60 (2880); 62 until pedal-up; the last 60 until pedal-up.
    expect(after.map((n) => [n.key, n.on, n.off])).toEqual([
      [60, 0, Q],
      [60, Q, 3 * Q],
      [62, 2 * Q, 3360],
      [60, 3 * Q, 3360],
    ]);
    // Event order at 960 and 2880: the note-off of the held 60 comes before the new note-on.
    const events = loaded.file.events.filter(
      (e): e is alphaTab.midi.NoteOnEvent | alphaTab.midi.NoteOffEvent =>
        (e instanceof alphaTab.midi.NoteOnEvent || e instanceof alphaTab.midi.NoteOffEvent) &&
        e.noteKey === 60,
    );
    const kinds = events.map(
      (e) => `${e instanceof alphaTab.midi.NoteOnEvent ? 'on' : 'off'}@${e.tick}`,
    );
    expect(kinds).toEqual([
      'on@0',
      `off@${Q}`,
      `on@${Q}`,
      `off@${3 * Q}`,
      `on@${3 * Q}`,
      'off@3360',
    ]);
  });

  it('is applied per playback pass when bars repeat', () => {
    const b = createBuilder('PR');
    const doc = b.document(
      [b.firstBar({ repeatStart: true }), b.masterBar({ repeatEnd: { count: 2 } })],
      [
        b.track('Piano', [
          b.staff([
            b.bar([b.quarters(60)], { sustainPedal: [{ position: [1, 2], type: 'down' }] }),
            b.bar([b.quarters(62)], { sustainPedal: [{ position: [0, 1], type: 'up' }] }),
          ]),
        ]),
      ],
    );
    const { loaded } = played(doc);
    const track = loaded.playback.score.tracks[0];
    if (!track) throw new Error('track missing');
    expect(pedalIntervals(track, loaded.rewritten.tickLookup, 0)).toEqual([
      { down: 2 * Q, up: BAR },
      { down: 2 * BAR + 2 * Q, up: 3 * BAR },
    ]);
  });
});

describe('the canonical grand-staff fixture (pedal only on the lower staff)', () => {
  const input = RENDER_INPUTS.find((candidate) => candidate.name === 'mhd-piano-grand-staff');
  if (!input) throw new Error('fixture missing');
  const doc = input.load();
  const { loaded, after, before } = played(doc);
  const track = loaded.playback.score.tracks[0];
  if (!track) throw new Error('track missing');
  const intervals = pedalIntervals(track, loaded.rewritten.tickLookup, loaded.rewritten.tickShift);
  const upperKeys = new Set(
    (doc.tracks[0]?.staves[0]?.bars ?? []).flatMap((bar) =>
      bar.voices.flatMap((voice) =>
        voice.beats.flatMap((beat) => beat.notes.map((note) => note.pitch)),
      ),
    ),
  );

  it('has pedal intervals from the lower staff markings', () => {
    expect(doc.tracks[0]?.staves[0]?.bars.some((bar) => bar.sustainPedal)).toBe(false);
    expect(intervals.length).toBeGreaterThan(0);
  });

  it('sustains notes of both staves: every note sounding in an interval ends at pedal-up or a re-strike', () => {
    let upperHeld = 0;
    after.forEach((note, index) => {
      const original = before[index];
      if (!original) throw new Error('note missing');
      const interval = intervals.find(({ down, up }) => original.off > down && original.on < up);
      if (!interval) {
        expect(note.off).toBe(original.off);
        return;
      }
      const restrike = after.find(
        (n) => n.key === note.key && n.on > note.on && n.on < interval.up,
      );
      expect(note.off).toBe(
        restrike ? Math.max(original.off, restrike.on) : Math.max(original.off, interval.up),
      );
      if (upperKeys.has(note.key) && note.off > original.off) upperHeld++;
    });
    expect(upperHeld).toBeGreaterThan(0);
  });
});

describe('offline synthesizer (alphaTab AlphaSynth in Node; not a listening check)', () => {
  it('a held note keeps sounding after its own note-off; without the pedal it does not', () => {
    const b = createBuilder('OS');
    const make = (pedal: boolean) =>
      b.document(
        [b.firstBar(), b.masterBar()],
        [
          b.track('Piano', [
            b.staff([
              b.bar(
                [[b.pitched(60, { duration: b.duration(8) }), b.rest(8), b.rest(4), b.rest(2)]],
                pedal ? { sustainPedal: [{ position: [0, 1], type: 'down' }] } : {},
              ),
              b.bar(
                [[b.rest(1)]],
                pedal ? { sustainPedal: [{ position: [0, 1], type: 'up' }] } : {},
              ),
            ]),
          ]),
        ],
      );
    const plain = renderOffline(loadPlayback(make(false)).file);
    const held = renderOffline(loadPlayback(make(true)).file);
    // 120 bpm: the eighth note ends at 0.25 s, the pedal is released at 2 s.
    expect(energy(held, 0.05, 0.2)).toBeCloseTo(energy(plain, 0.05, 0.2), 3);
    expect(energy(plain, 1.0, 1.5)).toBeLessThan(1e-3);
    expect(energy(held, 1.0, 1.5)).toBeGreaterThan(100 * Math.max(energy(plain, 1.0, 1.5), 1e-6));
    expect(energy(held, 2.6, 3.0)).toBeLessThan(energy(held, 1.0, 1.5) / 10);
  });
});

describe('regressions from the PR 4c audit (end of score, tick shift, event order)', () => {
  const b = createBuilder('AU');
  const bar = (key: number, fields: Parameters<typeof b.bar>[1] = {}) =>
    b.bar([b.quarters(key)], fields);
  const pianoDoc = (
    masterBars: ReturnType<typeof b.masterBar>[],
    bars: ReturnType<typeof b.bar>[],
  ) => b.document(masterBars, [b.track('Piano', [b.staff(bars)])]);
  const order = (lookup: alphaTab.midi.MidiTickLookup) =>
    lookup.masterBars.map((m) => m.masterBar.index);
  const lastTick = (file: alphaTab.midi.MidiFile) => Math.max(...file.events.map((e) => e.tick));
  const intervalsOf = (loaded: ReturnType<typeof loadPlayback>) => {
    const track = loaded.playback.score.tracks[0];
    if (!track) throw new Error('track missing');
    return pedalIntervals(track, loaded.rewritten.tickLookup, loaded.rewritten.tickShift);
  };
  const balanced = (file: alphaTab.midi.MidiFile) => {
    const ons = file.events.filter((e) => e instanceof alphaTab.midi.NoteOnEvent).length;
    const offs = file.events
      .filter((e) => e instanceof alphaTab.midi.NoteOffEvent)
      .map((e) => e.tick);
    return { ons, offs: offs.length, maxOff: Math.max(...offs) };
  };

  it('alternate endings: an open pedal is released at the end of the last played bar', () => {
    // |: 0 |1. 1 :| |2. 2 — played 0 1 0 2; pedal down in ending 2 at 1/2, never released.
    const doc = pianoDoc(
      [
        b.firstBar({ repeatStart: true }),
        b.masterBar({ alternateEndings: [1], repeatEnd: { count: 2 } }),
        b.masterBar({ alternateEndings: [2] }),
      ],
      [bar(60), bar(62), bar(64, { sustainPedal: [{ position: [1, 2], type: 'down' }] })],
    );
    const loaded = loadPlayback(doc);
    expect(order(loaded.rewritten.tickLookup)).toEqual([0, 1, 0, 2]);
    expect(intervalsOf(loaded)).toEqual([{ down: 3 * BAR + 2 * Q, up: 4 * BAR }]);
    expect(lastTick(loaded.file)).toBe(4 * BAR);
    expect(balanced(loaded.file)).toEqual({ ons: 16, offs: 16, maxOff: 4 * BAR });
  });

  it('alternate endings: a pedal held in ending 1 carries through the repeat to the last played bar', () => {
    const doc = pianoDoc(
      [
        b.firstBar({ repeatStart: true }),
        b.masterBar({ alternateEndings: [1], repeatEnd: { count: 2 } }),
        b.masterBar({ alternateEndings: [2] }),
      ],
      [bar(60), bar(62, { sustainPedal: [{ position: [1, 2], type: 'down' }] }), bar(64)],
    );
    const loaded = loadPlayback(doc);
    expect(intervalsOf(loaded)).toEqual([{ down: BAR + 2 * Q, up: 4 * BAR }]);
    expect(balanced(loaded.file)).toEqual({ ons: 16, offs: 16, maxOff: 4 * BAR });
  });

  it('D.C. al Fine: the pedal is released at the end of the last played bar, not the last written bar', () => {
    // 0 | 1 (Fine) | 2 (D.C. al Fine) — played 0 1 2 0 1; bar 1 sets the pedal down, bar 2 releases
    // it; on the second pass bar 2 is not played, so the pedal is released at the end of bar 1.
    const doc = pianoDoc(
      [
        b.firstBar(),
        b.masterBar({ direction: 'fine' }),
        b.masterBar({ direction: 'daCapoAlFine' }),
      ],
      [
        bar(60),
        bar(62, { sustainPedal: [{ position: [1, 4], type: 'down' }] }),
        bar(64, { sustainPedal: [{ position: [1, 2], type: 'up' }] }),
      ],
    );
    const loaded = loadPlayback(doc);
    expect(order(loaded.rewritten.tickLookup)).toEqual([0, 1, 2, 0, 1]);
    expect(intervalsOf(loaded)).toEqual([
      { down: BAR + Q, up: 2 * BAR + 2 * Q },
      { down: 4 * BAR + Q, up: 5 * BAR },
    ]);
    expect(lastTick(loaded.file)).toBe(5 * BAR);
    expect(balanced(loaded.file)).toEqual({ ons: 20, offs: 20, maxOff: 5 * BAR });
  });

  it('a before-beat grace gives a tick shift; pedal ticks are shifted with the notes', () => {
    const doc = pianoDoc(
      [b.firstBar()],
      [
        b.bar(
          [
            [
              b.pitched(59, { grace: 'beforeBeat', duration: b.duration(16) }),
              ...[60, 62, 64, 65].map((k) => b.pitched(k)),
            ],
          ],
          {
            sustainPedal: [
              { position: [1, 4], type: 'down' },
              { position: [3, 4], type: 'up' },
            ],
          },
        ),
      ],
    );
    const loaded = loadPlayback(doc);
    const shift = loaded.rewritten.tickShift;
    expect(shift).toBe(120);
    expect(intervalsOf(loaded)).toEqual([{ down: Q + shift, up: 3 * Q + shift }]);
    // 62 (starts at pedal-down) and 64 are held to pedal-up; 60 ends at pedal-down and keeps its end.
    expect(notes(loaded.file).map((n) => [n.key, n.on, n.off])).toEqual([
      [59, 0, shift],
      [60, shift, Q + shift],
      [62, Q + shift, 3 * Q + shift],
      [64, 2 * Q + shift, 3 * Q + shift],
      [65, 3 * Q + shift, BAR + shift],
    ]);
  });

  describe('a repeated key under the pedal through alphaTab’s serialization', () => {
    const restrike = (pedal: boolean) => {
      const r = createBuilder('RK');
      const staccato = () => r.beat([r.note({ pitch: 60, effects: { staccato: true } })]);
      return r.document(
        [r.firstBar(), r.masterBar()],
        [
          r.track('Piano', [
            r.staff([
              r.bar(
                [[staccato(), staccato(), r.rest(2)]],
                pedal ? { sustainPedal: [{ position: [0, 1], type: 'down' }] } : {},
              ),
              r.bar(
                [[r.rest(1)]],
                pedal ? { sustainPedal: [{ position: [0, 1], type: 'up' }] } : {},
              ),
            ]),
          ]),
        ],
      );
    };
    const sequence = (file: alphaTab.midi.MidiFile) =>
      file.events
        .filter(
          (e): e is alphaTab.midi.NoteOnEvent | alphaTab.midi.NoteOffEvent =>
            e instanceof alphaTab.midi.NoteOnEvent || e instanceof alphaTab.midi.NoteOffEvent,
        )
        .map(
          (e) => `${e instanceof alphaTab.midi.NoteOnEvent ? 'on' : 'off'}${e.noteKey}@${e.tick}`,
        );
    /**
     * alphaTab hands the player's MIDI to its synthesizer worker through `MidiFileWire`, documented
     * as decoding to the same content as this `JsonConverter` round trip (which is public).
     */
    const roundTrip = (file: alphaTab.midi.MidiFile) =>
      alphaTab.model.JsonConverter.jsObjectToMidiFile(
        alphaTab.model.JsonConverter.midiFileToJsObject(file),
      );
    const expected = ['on60@0', `off60@${Q}`, `on60@${Q}`, `off60@${BAR}`];

    it('keeps note-off before the new note-on at the same tick after the round trip, deterministically', () => {
      const file = loadPlayback(restrike(true)).file;
      expect(sequence(file)).toEqual(expected);
      expect(sequence(roundTrip(file))).toEqual(expected);
      expect(sequence(roundTrip(loadPlayback(restrike(true)).file))).toEqual(expected);
    });

    it('offline synthesizer on the round-tripped MIDI: the new note sounds and is held by the pedal', () => {
      const held = renderOffline(roundTrip(loadPlayback(restrike(true)).file));
      const plain = renderOffline(roundTrip(loadPlayback(restrike(false)).file));
      // 120 bpm: the second note starts at 0.5 s; the pedal is released at 2 s.
      expect(energy(held, 0.55, 0.75)).toBeGreaterThan(energy(plain, 0.55, 0.75) * 0.5);
      expect(energy(plain, 1.2, 1.6)).toBeLessThan(1e-2);
      expect(energy(held, 1.2, 1.6)).toBeGreaterThan(100 * Math.max(energy(plain, 1.2, 1.6), 1e-4));
    });
  });
});
