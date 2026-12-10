// The end of the score (MUSIC_ENGINE.md §3.5 *End of the score*): the timeline, the MIDI the
// player loads (the `midiLoad` hook's Playback MIDI, sustain pedal applied) and the MIDI export end
// together. Positions are fractions of the nominal bar (A33), so in a pickup played last a tempo
// change or pedal marking can lie after the score's end; alphaTab 1.9.0 wrote such a tempo change
// and its MIDI ended there (a silent tail). Exact ticks at PPQ 960; ms from alphaTab's synthesizer.
import * as alphaTab from '@coderline/alphatab';
import { buildTimeline, type MasterBar, type MhdDocument, type Track } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { projectMidi } from '../export/midi-projection.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { notes, renderMidi, steppedSynth } from '../test-support/playback-midi.js';
import {
  s5CombinationScenarios,
  s5Corpus,
  s5OrderScenarios,
  s5SurfaceScenarios,
} from '../test-support/s5-corpus.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { rewriteMidiFile } from './hook.js';
import { silenceMidiFile } from './midi.js';
import { buildNoteEvents } from './note-events.js';
import { toPlaybackScore } from './to-playback-score.js';

type Builder = ReturnType<typeof createBuilder>;
type Bars = ReturnType<Builder['bar']>[];

const quiet = () => {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return settings;
};

/** The MIDI file the player loads: alphaTab's Render MIDI rewritten by the `midiLoad` hook. */
function playedMidi(doc: MhdDocument): alphaTab.midi.MidiFile {
  const render = toAlphaTab(doc);
  const build = toPlaybackScore(doc);
  if (!render.ok || !build.ok) throw new Error('setup');
  const { file } = renderMidi(render.score);
  rewriteMidiFile(file, build, quiet());
  return file;
}

/** alphaTab's synthesizer end of a MIDI file: { ms, tick }. */
function synthEnd(file: alphaTab.midi.MidiFile): { ms: number; tick: number } {
  const { synth, destroy } = steppedSynth();
  let end = { ms: Number.NaN, tick: Number.NaN };
  synth.midiLoaded.on((e) => {
    end = { ms: e.endTime, tick: e.endTick };
  });
  synth.loadMidiFile(file);
  destroy();
  return end;
}

function timelineOf(doc: MhdDocument) {
  const t = buildTimeline(doc);
  if (!t.ok) throw new Error('setup');
  return t.timeline;
}

/** One document: master-bar fields per bar, one or more tracks built from `tracks`. */
function documentOf(master: Partial<MasterBar>[], tracks: (b: Builder) => Track[]): MhdDocument {
  const b = createBuilder('SE');
  const masterBars = master.map((fields, index) =>
    index === 0 ? b.firstBar(fields) : b.masterBar(fields),
  );
  return b.document(masterBars, tracks(b));
}

const piano = (b: Builder, staves: Bars[], name = 'Piano') =>
  b.track(
    name,
    staves.map((bars) => b.staff(bars)),
  );
const pickupTempo = (bpm: number, position: [number, number] = [1, 2]) => ({
  isAnacrusis: true as const,
  tempoChanges: [
    { position: [0, 1] as [number, number], bpm: 120 },
    { position, bpm },
  ],
});

const tempoTicks = (file: alphaTab.midi.MidiFile) =>
  file.events
    .filter((e): e is alphaTab.midi.TempoChangeEvent => e instanceof alphaTab.midi.TempoChangeEvent)
    .map((e) => e.tick);

const SCENARIOS: [string, MhdDocument][] = [
  [
    'a complete final bar (no pickup), tempo change at 1/2',
    documentOf(
      [
        {
          tempoChanges: [
            { position: [0, 1], bpm: 120 },
            { position: [1, 2], bpm: 60 },
          ],
        },
      ],
      (b) => [piano(b, [[b.bar([b.quarters(60)])]])],
    ),
  ],
  [
    'regression: a one-bar pickup of one quarter, tempo change at 1/2 of 4/4',
    documentOf([pickupTempo(90)], (b) => [piano(b, [[b.bar([[b.pitched(60)]])]])]),
  ],
  [
    'a one-bar pickup: note then a rest, change at 3/4',
    documentOf([pickupTempo(90, [3, 4])], (b) => [
      piano(b, [[b.bar([[b.pitched(60, { duration: b.duration(8) }), b.rest(4)]])]]),
    ]),
  ],
  [
    'a one-bar pickup in 3/8 at 75 bpm, two voices of different lengths, change at 2/3',
    documentOf(
      [
        {
          isAnacrusis: true,
          timeSignature: { numerator: 3, denominator: 8 },
          tempoChanges: [
            { position: [0, 1], bpm: 75 },
            { position: [2, 3], bpm: 150 },
          ],
        },
      ],
      (b) => [
        piano(b, [
          [
            b.bar([
              [b.pitched(72, { duration: b.duration(8) })],
              [b.pitched(48, { duration: b.duration(16) })],
            ]),
          ],
        ]),
      ],
    ),
  ],
  [
    'a one-bar pickup with grace notes and a sustained note, two tracks, one empty voice',
    documentOf([pickupTempo(60, [3, 4])], (b) => [
      piano(b, [
        [
          b.bar([
            [
              b.pitched(59, { grace: 'beforeBeat', duration: b.duration(16) }),
              b.pitched(57, { grace: 'beforeBeat', duration: b.duration(16) }),
              b.pitched(60, { duration: b.duration(4, 1) }),
            ],
            [],
          ]),
        ],
      ]),
      b.track('Bass', [b.staff([b.bar([[b.pitched(36, { duration: b.duration(8) })]])])], {
        instrument: { family: 'bass', midiProgram: 33, percussion: false },
      }),
    ]),
  ],
  [
    'a one-bar pickup with a let-ring note, change at 1/2',
    documentOf([pickupTempo(90)], (b) => [
      b.track(
        'Guitar',
        [
          b.staff(
            [
              b.bar([
                [
                  b.beat([b.note({ string: 1, fret: 0, effects: { letRing: true } })], {
                    duration: b.duration(8),
                  }),
                  b.beat([b.note({ string: 2, fret: 1 })], { duration: b.duration(8) }),
                ],
              ]),
            ],
            {
              display: { standard: true, tab: true, slash: false, numbered: false },
              stringed: { tuning: [64, 59, 55, 50, 45, 40], capo: 0, fretCount: 24 },
            },
          ),
        ],
        { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
      ),
    ]),
  ],
  [
    'a pickup at the start and a complete final bar',
    documentOf([pickupTempo(60), {}], (b) => [
      piano(b, [[b.bar([[b.pitched(60)]]), b.bar([b.quarters(62)])]]),
    ]),
  ],
  [
    'an under-full final bar (not a pickup): its rest is notated silence',
    documentOf([{}, {}], (b) => [piano(b, [[b.bar([b.quarters(60)]), b.bar([[b.pitched(62)]])]])]),
  ],
  [
    'D.C. al Fine ending in the pickup, change at 1/2',
    documentOf(
      [{ ...pickupTempo(60), direction: 'fine' }, {}, { direction: 'daCapoAlFine' }],
      (b) => [
        piano(b, [[b.bar([[b.pitched(60)]]), b.bar([b.quarters(62)]), b.bar([b.quarters(64)])]]),
      ],
    ),
  ],
  [
    'a repeat with alternate endings before a complete final bar',
    documentOf(
      [
        { repeatStart: true },
        { alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
        {},
      ],
      (b) => [
        piano(b, [
          [
            b.bar([b.quarters(60)]),
            b.bar([b.quarters(62)]),
            b.bar([b.quarters(64)]),
            b.bar([[b.pitched(65, { duration: b.duration(1) })]]),
          ],
        ]),
      ],
    ),
  ],
];

describe('the player ends where the timeline ends (MIDI loaded by the hook, alphaTab synthesizer)', () => {
  it.each(SCENARIOS)('%s', (_name, doc) => {
    const t = timelineOf(doc);
    const file = playedMidi(doc);
    const end = synthEnd(file);
    expect(end.ms).toBeCloseTo(t.durationMs, 6);
    expect(end.tick).toBe(t.totalTicks + t.leadInTicks);
    // No tempo event at or after the end (it would only lengthen the file).
    for (const tick of tempoTicks(file)) expect(tick).toBeLessThan(end.tick);
    // NoteEvents end no later than the score (nothing sounds after its end).
    const events = buildNoteEvents(doc);
    if (!events.ok) throw new Error('setup');
    for (const e of events.events)
      expect(e.startTick + e.durationTicks).toBeLessThanOrEqual(t.totalTicks);
  });
});

describe('the MIDI export ends where the timeline ends', () => {
  it.each(SCENARIOS)('%s', (_name, doc) => {
    const t = timelineOf(doc);
    const projection = projectMidi(doc);
    if (!projection.ok) throw new Error('setup');
    const end = t.totalTicks + t.leadInTicks;
    for (const track of projection.file.tracks) {
      expect(track.endTick).toBe(end);
      expect(Math.max(...track.events.map((e) => e.tick))).toBeLessThanOrEqual(end);
    }
  });
});

describe('exact values', () => {
  it('regression: the one-quarter pickup ends at 960 ticks / 500 ms (was 1920 / 1000 ms in the player and the export)', () => {
    const doc = SCENARIOS[1]?.[1] as MhdDocument;
    const file = playedMidi(doc);
    expect(synthEnd(file)).toEqual({ ms: expect.closeTo(500, 6), tick: 960 });
    expect(tempoTicks(file)).toEqual([0]);
    const projection = projectMidi(doc);
    if (!projection.ok) throw new Error('setup');
    expect(
      projection.file.tracks[0]?.events.filter((e) => e.type === 'tempo').map((e) => e.tick),
    ).toEqual([0]);
    expect(projection.file.tracks.map((tr) => tr.endTick)).toEqual([960, 960]);
  });

  it('the 3/8 pickup at 75 bpm: two voices, the longer (an eighth) decides: 480 ticks / 400 ms', () => {
    const doc = SCENARIOS[3]?.[1] as MhdDocument;
    const t = timelineOf(doc);
    expect([t.totalTicks, t.durationMs]).toEqual([480, 400]);
    expect(synthEnd(playedMidi(doc)).ms).toBeCloseTo(400, 6);
  });

  it('the pickup with graces and a dotted quarter: lead-in 120, pickup 120 + 1440 ticks (the group counts in it, A33)', () => {
    const doc = SCENARIOS[4]?.[1] as MhdDocument;
    const t = timelineOf(doc);
    expect([t.leadInTicks, t.totalTicks]).toEqual([120, 1560]);
    expect(t.durationMs).toBe(((120 + 1560) * 60_000) / (120 * 960));
    expect(synthEnd(playedMidi(doc))).toEqual({ ms: expect.closeTo(875, 6), tick: 1680 });
  });

  it('D.C. al Fine into the pickup: the first pass keeps its change at 1920, the last pass none', () => {
    const doc = SCENARIOS[8]?.[1] as MhdDocument;
    const t = timelineOf(doc);
    expect(t.totalTicks).toBe(960 + 3840 + 3840 + 960);
    expect(tempoTicks(playedMidi(doc))).toEqual([0, 1920, 8640]);
  });

  it('unchanged: a complete final bar keeps its change at 1/2 (1920) and ends at 3840 / 1000 + 2000 ms', () => {
    const doc = SCENARIOS[0]?.[1] as MhdDocument;
    const file = playedMidi(doc);
    expect(tempoTicks(file)).toEqual([0, 1920]);
    expect(synthEnd(file)).toEqual({ ms: expect.closeTo(3000, 6), tick: 3840 });
  });

  it('unchanged: an under-full final bar lasts its nominal 3840 ticks', () => {
    const doc = SCENARIOS[7]?.[1] as MhdDocument;
    expect(synthEnd(playedMidi(doc))).toEqual({ ms: expect.closeTo(4000, 6), tick: 7680 });
  });
});

describe('sustain pedal markings after the end (P5: a pedal still down at the end is released there)', () => {
  const pedalled = (marks: { position: [number, number]; type: 'down' | 'up' }[]) =>
    documentOf([{ isAnacrusis: true }], (b) => [
      piano(b, [[b.bar([[b.pitched(60)]], { sustainPedal: marks })]]),
    ]);
  const noteOffs = (file: alphaTab.midi.MidiFile) =>
    file.events.filter((e) => e instanceof alphaTab.midi.NoteOffEvent).map((e) => e.tick);

  it('a release positioned after the end of a final pickup: released at the end (960), no tail', () => {
    const doc = pedalled([
      { position: [0, 1], type: 'down' },
      { position: [3, 4], type: 'up' },
    ]);
    const file = playedMidi(doc);
    expect(noteOffs(file)).toEqual([960]);
    expect(synthEnd(file)).toEqual({ ms: expect.closeTo(500, 6), tick: 960 });
    const projection = projectMidi(doc);
    if (!projection.ok) throw new Error('setup');
    const pedal = projection.file.tracks[1]?.events.filter(
      (e) => e.type === 'controlChange' && e.controller === 64,
    );
    expect(pedal?.map((e) => [e.tick, e.type === 'controlChange' ? e.value : -1])).toEqual([
      [0, 127],
      [960, 0],
    ]);
  });

  it('a pedal pressed only after the end: no pedal at all', () => {
    const doc = pedalled([{ position: [1, 2], type: 'down' }]);
    expect(noteOffs(playedMidi(doc))).toEqual([960]);
    const projection = projectMidi(doc);
    if (!projection.ok) throw new Error('setup');
    expect(
      projection.file.tracks[1]?.events.filter(
        (e) => e.type === 'controlChange' && e.controller === 64,
      ),
    ).toEqual([]);
  });
});

// ADR-0008 (lazy Playback MIDI): until the first Play the player holds the Render MIDI silenced
// (`silenceMidiFile`: tempo map, time signatures, metronome, End of Track; no channel event). The
// clock driver takes the score end from every `midiLoaded`, so the silenced file must end exactly
// where the Playback MIDI ends: the same tick, and the same milliseconds up to the order in which
// alphaTab's sequencer sums the per-event times (it adds every event's delta; the Playback MIDI has
// more events, so the floating-point sum can differ in the last bits).
const SUM_ORDER_MS = 1e-9;

/** The silenced Render MIDI the player holds after a load (ADR-0008). */
function silencedMidi(doc: MhdDocument): alphaTab.midi.MidiFile {
  const render = toAlphaTab(doc);
  if (!render.ok) throw new Error('setup');
  const { file } = renderMidi(render.score);
  silenceMidiFile(file);
  return file;
}

const ALL_S5 = () => [
  ...s5Corpus(),
  ...s5OrderScenarios(),
  ...s5SurfaceScenarios(),
  ...s5CombinationScenarios(),
];

describe('before the first Play: the silenced MIDI ends where the Playback MIDI ends (ADR-0008)', () => {
  it.each(SCENARIOS)('%s', (_name, doc) => {
    const silenced = silencedMidi(doc);
    const played = synthEnd(playedMidi(doc));
    const before = synthEnd(silenced);
    expect(before.tick).toBe(played.tick);
    expect(Math.abs(before.ms - played.ms)).toBeLessThanOrEqual(SUM_ORDER_MS);
    // Silent: no channel event at all, and no tempo change at or after the end.
    expect(notes(silenced)).toEqual([]);
    expect(
      silenced.events.every(
        (e) =>
          e instanceof alphaTab.midi.TempoChangeEvent ||
          e instanceof alphaTab.midi.TimeSignatureEvent ||
          e instanceof alphaTab.midi.AlphaTabMetronomeEvent ||
          e instanceof alphaTab.midi.EndOfTrackEvent,
      ),
    ).toBe(true);
    for (const tick of tempoTicks(silenced)) expect(tick).toBeLessThan(before.tick);
  });

  it('every S5 scenario (repeats, endings, jumps, fermatas, graces, lead-in, percussion)', () => {
    let exact = 0;
    const scenarios = ALL_S5();
    for (const scenario of scenarios) {
      const played = synthEnd(playedMidi(scenario.doc));
      const before = synthEnd(silencedMidi(scenario.doc));
      expect(before.tick, scenario.name).toBe(played.tick);
      expect(Math.abs(before.ms - played.ms), scenario.name).toBeLessThanOrEqual(SUM_ORDER_MS);
      if (before.ms === played.ms) exact++;
    }
    // Recorded, not a tolerance: most scenarios agree to the last bit.
    expect(scenarios.length).toBeGreaterThanOrEqual(45);
    expect(exact).toBeGreaterThanOrEqual(scenarios.length - 3);
  }, 60_000); // ≈ 4 s locally on 45 scenarios: past the 5 s default on a slower CI runner

  it('the timeline is not the player end when alphaTab plays another repeat order (A10 deferred, D1)', () => {
    // Why the clock keeps the player's end instead of the timeline's: for a D1 document alphaTab
    // plays its own repeat order (A29 warning), and the player ends where that order ends.
    const d1 = ALL_S5().find((s) => s.name.startsWith('a repeat end without its own start'));
    if (!d1) throw new Error('no D1 scenario');
    const t = timelineOf(d1.doc);
    const before = synthEnd(silencedMidi(d1.doc));
    expect(before.tick).toBe(synthEnd(playedMidi(d1.doc)).tick);
    expect(before.tick).not.toBe(t.totalTicks + t.leadInTicks);
  });
});
