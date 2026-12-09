// Grace-note timing across the layers (MUSIC_ENGINE.md §3.5 *Grace notes*; ADR-0002 A40, A42):
// music-model's timeline, NoteEvents and the MIDI alphaTab 1.9.0 plays must agree. alphaTab is the
// reference for playback (the PlaybackController plays its MIDI); the timeline reproduces its tick
// calculations, NoteEvents place alphaTab's note-ons on the timeline. Exact ticks at PPQ 960.
import * as alphaTab from '@coderline/alphatab';
import { buildTimeline, type Beat, type MasterBar, type MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { createBuilder } from '../test-support/mhd-builder.js';
import { renderMidi, steppedSynth } from '../test-support/playback-midi.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { finishedDocument } from '../test-support/render-synthetic.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { generatePlaybackMidi } from './midi.js';
import { buildNoteEvents } from './note-events.js';
import { toPlaybackScore } from './to-playback-score.js';

const quiet = () => {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return settings;
};

type BeatsOf = (b: ReturnType<typeof createBuilder>) => Beat[][];

/** One piano track; `bars` gives each bar's beats; `masterBars` the master-bar fields. */
function pianoDocument(bars: BeatsOf, masterBars: Partial<MasterBar>[] = []): MhdDocument {
  const b = createBuilder('GT');
  const beats = bars(b);
  const master = beats.map((_, index) =>
    index === 0 ? b.firstBar(masterBars[0] ?? {}) : b.masterBar(masterBars[index] ?? {}),
  );
  return b.document(master, [b.track('Piano', [b.staff(beats.map((bar) => b.bar([bar])))])]);
}

const grace = (b: ReturnType<typeof createBuilder>, value: 4 | 8 | 16 | 32, pitch = 59) =>
  b.pitched(pitch, { grace: 'beforeBeat', duration: b.duration(value) });
const onBeat = (b: ReturnType<typeof createBuilder>, value: 8 | 16 | 32, pitch = 59) =>
  b.pitched(pitch, { grace: 'onBeat', duration: b.duration(value) });

function layers(doc: MhdDocument) {
  const timeline = buildTimeline(doc);
  const render = toAlphaTab(doc);
  const playback = toPlaybackScore(doc);
  const events = buildNoteEvents(doc);
  if (!timeline.ok || !render.ok || !playback.ok || !events.ok) throw new Error('setup');
  const renderMidiFile = renderMidi(render.score);
  const playbackMidi = generatePlaybackMidi(playback.score, quiet());
  const playedOn = playbackMidi.midi.events
    .filter((e): e is alphaTab.midi.NoteOnEvent => e instanceof alphaTab.midi.NoteOnEvent)
    .map((e) => e.tick)
    .sort((a, c) => a - c);
  return {
    timeline: timeline.timeline,
    renderTickShift: renderMidiFile.tickShift,
    playbackTickShift: playbackMidi.tickShift,
    playbackMidi,
    playedOn,
    events: events.events,
  };
}

/** alphaTab's synthesizer end time of the Render MIDI (ms from its start). */
function alphaTabEndMs(doc: MhdDocument): number {
  const render = toAlphaTab(doc);
  if (!render.ok) throw new Error('setup');
  const { synth, destroy } = steppedSynth();
  let end = Number.NaN;
  synth.midiLoaded.on((e) => {
    end = e.endTime;
  });
  synth.loadMidiFile(renderMidi(render.score).file);
  destroy();
  return end;
}

const SCENARIOS: [string, MhdDocument][] = [
  ['no grace', pianoDocument((b) => [b.quarters(60), b.quarters(62)])],
  [
    'one leading 16th (the original discrepancy)',
    pianoDocument((b) => [[grace(b, 16), ...b.quarters(60)], b.quarters(62)]),
  ],
  [
    'one leading 32nd before a half note',
    pianoDocument((b) => [
      [
        grace(b, 32),
        b.pitched(60, { duration: b.duration(2) }),
        b.pitched(62, { duration: b.duration(2) }),
      ],
    ]),
  ],
  ['two leading 8ths', pianoDocument((b) => [[grace(b, 8), grace(b, 8, 57), ...b.quarters(60)]])],
  [
    'three leading 16ths before a whole note',
    pianoDocument((b) => [
      [
        grace(b, 16),
        grace(b, 16, 57),
        grace(b, 16, 55),
        b.pitched(60, { duration: b.duration(1) }),
      ],
    ]),
  ],
  [
    'a 16th grace at the start of bar 2 (takes its time from bar 1)',
    pianoDocument((b) => [b.quarters(60), [grace(b, 16), ...b.quarters(62)]]),
  ],
  [
    'graces later in a bar before notes of different lengths',
    pianoDocument((b) => [
      [
        b.pitched(60, { duration: b.duration(2) }),
        grace(b, 16),
        grace(b, 16, 57),
        b.pitched(62, { duration: b.duration(8) }),
        b.pitched(64, { duration: b.duration(8) }),
        grace(b, 32),
        b.pitched(65),
      ],
    ]),
  ],
  [
    'on-beat graces at the start',
    pianoDocument((b) => [[onBeat(b, 16), onBeat(b, 16, 57), ...b.quarters(60)]]),
  ],
  [
    'a pickup with a leading 16th grace',
    pianoDocument((b) => [[grace(b, 16), b.pitched(60)], b.quarters(62)], [{ isAnacrusis: true }]),
  ],
  [
    'a leading grace inside a repeat',
    pianoDocument(
      (b) => [[grace(b, 16), ...b.quarters(60)], b.quarters(62)],
      [{ repeatStart: true }, { repeatEnd: { count: 2 } }],
    ),
  ],
  [
    'a grace at the start of the second alternate ending',
    pianoDocument(
      (b) => [b.quarters(60), b.quarters(62), [grace(b, 16), ...b.quarters(64)]],
      [
        { repeatStart: true },
        { alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
      ],
    ),
  ],
  [
    'a leading grace and a tempo change',
    pianoDocument(
      (b) => [[grace(b, 16), ...b.quarters(60)], b.quarters(62)],
      [{}, { tempoChanges: [{ position: [1, 2], bpm: 90 }] }],
    ),
  ],
  // Review (2026-12-09): group sizes above three, mixed and unusual written values, trailing graces.
  ...([4, 6, 10] as const).map((size): [string, MhdDocument] => [
    `a leading group of ${size} graces (30 ticks each)`,
    pianoDocument((b) => [
      [
        ...Array.from({ length: size }, (_, i) => grace(b, i % 2 ? 8 : 32, 55 + i)),
        b.pitched(60, { duration: b.duration(1) }),
      ],
    ]),
  ]),
  [
    'a run of a before-beat then an on-beat grace (one group of two, before-beat)',
    pianoDocument((b) => [
      [grace(b, 16), onBeat(b, 16, 57), b.pitched(60, { duration: b.duration(1) })],
    ]),
  ],
  [
    'a run of an on-beat then a before-beat grace (one group of two, on-beat)',
    pianoDocument((b) => [
      [onBeat(b, 16), grace(b, 16, 57), b.pitched(60, { duration: b.duration(1) })],
    ]),
  ],
  [
    'dotted and triplet written grace values are ignored',
    pianoDocument((b) => [
      [
        b.pitched(59, { grace: 'beforeBeat', duration: { value: 16, dots: 1 } }),
        b.pitched(57, {
          grace: 'beforeBeat',
          duration: { value: 8, dots: 0, tuplet: { actual: 3, normal: 2 } },
        }),
        b.pitched(60, { duration: b.duration(1) }),
      ],
    ]),
  ],
  [
    'a pickup ending in three graces (no main beat after them)',
    pianoDocument(
      (b) => [[b.pitched(60), grace(b, 16), grace(b, 16, 57), grace(b, 16, 55)], b.quarters(62)],
      [{ isAnacrusis: true }],
    ),
  ],
  [
    'a group of four 8th graces at the start of bar 2',
    pianoDocument((b) => [
      b.quarters(60),
      [grace(b, 8), grace(b, 8, 57), grace(b, 8, 55), grace(b, 8, 53), ...b.quarters(62)],
    ]),
  ],
];

describe('one lead-in: the timeline, the Render MIDI and the Playback MIDI agree', () => {
  const inputs: [string, MhdDocument][] = [
    ...SCENARIOS,
    ...RENDER_INPUTS.map((input) => [input.name, input.load()] as [string, MhdDocument]),
  ];
  it.each(inputs)('%s', (_name, doc) => {
    const l = layers(doc);
    expect(l.timeline.leadInTicks).toBe(l.renderTickShift);
    expect(l.timeline.leadInTicks).toBe(l.playbackTickShift);
    // No NoteEvent starts before the audio-time origin; a leading grace starts exactly at it.
    const earliest = Math.min(...l.events.map((e) => e.startTick));
    expect(earliest).toBeGreaterThanOrEqual(-l.timeline.leadInTicks);
    if (l.timeline.leadInTicks > 0) expect(earliest).toBe(-l.timeline.leadInTicks);
    expect(Math.min(...l.events.map((e) => e.startMs))).toBeGreaterThanOrEqual(0);
  });

  it.each(SCENARIOS)('%s: the timeline lasts as long as alphaTab plays', (_name, doc) => {
    const t = buildTimeline(doc);
    if (!t.ok) throw new Error('setup');
    expect(t.timeline.durationMs).toBeCloseTo(alphaTabEndMs(doc), 6);
  });
});

describe('NoteEvents are where the Playback MIDI plays them (same order, one shift)', () => {
  it.each(SCENARIOS.filter(([name]) => !name.includes('repeat') && !name.includes('ending')))(
    '%s',
    (_name, doc) => {
      const l = layers(doc);
      const shifted = l.events
        .map((e) => e.startTick + l.timeline.leadInTicks)
        .sort((a, b) => a - b);
      expect(shifted).toEqual(l.playedOn);
    },
  );
});

describe('exact positions (ticks and ms at 120 bpm)', () => {
  const events = (doc: MhdDocument) => {
    const result = buildNoteEvents(doc);
    if (!result.ok) throw new Error('setup');
    return result.events.map((e) => [e.pitch, e.startTick, e.durationTicks, e.startMs]);
  };

  it('regression: synthetic-finished, one leading 16th grace: −120 ticks at 0 ms, tick 0 at 62.5 ms', () => {
    const doc = finishedDocument();
    const t = buildTimeline(doc);
    if (!t.ok) throw new Error('setup');
    expect(t.timeline.leadInTicks).toBe(120); // was 60: the written 16th instead of the group size
    expect(t.timeline.durationMs).toBe(((120 + 7680) * 60_000) / (120 * 960));
    expect(events(doc).slice(0, 2)).toEqual([
      [57, -120, 120, 0],
      [59, 0, 840, 62.5],
    ]);
  });

  it('one leading 16th: the grace before tick 0, the bar unchanged', () => {
    expect(events(SCENARIOS[1]?.[1] as MhdDocument).slice(0, 3)).toEqual([
      [59, -120, 120, 0],
      [60, 0, 960, 62.5],
      [60, 960, 960, 562.5],
    ]);
  });

  it('three leading 16ths: 30 ticks each from −90', () => {
    expect(events(SCENARIOS[4]?.[1] as MhdDocument)).toEqual([
      [59, -90, 30, 0],
      [57, -60, 30, 15.625],
      [55, -30, 30, 31.25],
      [60, 0, 3840, 46.875],
    ]);
  });

  it('a 16th grace at the start of bar 2: it ends bar 1 120 ticks early, bar 2 starts on time', () => {
    const e = events(SCENARIOS[5]?.[1] as MhdDocument);
    expect(e.slice(3, 6)).toEqual([
      [60, 2880, 840, 1500],
      [59, 3720, 120, 1937.5],
      [62, 3840, 960, 2000],
    ]);
  });

  it('two 16th graces later in the bar take 60 ticks each from the half note', () => {
    expect(events(SCENARIOS[6]?.[1] as MhdDocument).slice(0, 4)).toEqual([
      [60, 0, 1800, 0],
      [59, 1800, 60, 937.5],
      [57, 1860, 60, 968.75],
      [62, 1920, 480, 1000],
    ]);
  });

  it('on-beat graces take their time from their main note: no lead-in', () => {
    expect(events(SCENARIOS[7]?.[1] as MhdDocument).slice(0, 3)).toEqual([
      [59, 0, 60, 0],
      [57, 60, 60, 31.25],
      [60, 120, 840, 62.5],
    ]);
  });

  it('a pickup with a leading 16th grace: pickup 1080 ticks, lead-in 120', () => {
    const doc = SCENARIOS[8]?.[1] as MhdDocument;
    const t = buildTimeline(doc);
    if (!t.ok) throw new Error('setup');
    expect([t.timeline.leadInTicks, t.timeline.written.barLengthTicks[0]]).toEqual([120, 1080]);
    expect(events(doc).slice(0, 3)).toEqual([
      [59, -120, 120, 0],
      [60, 0, 960, 62.5],
      [62, 1080, 960, 625],
    ]);
  });

  it('a leading grace inside a repeat: once before tick 0, then before the second pass', () => {
    const e = events(SCENARIOS[9]?.[1] as MhdDocument).filter(([pitch]) => pitch === 59);
    expect(e).toEqual([
      [59, -120, 120, 0],
      [59, 7680 - 120, 120, 4000],
    ]);
  });

  it('a grace at the start of the second ending sounds 120 ticks before its played bar', () => {
    const doc = SCENARIOS[10]?.[1] as MhdDocument;
    const t = buildTimeline(doc);
    if (!t.ok) throw new Error('setup');
    const ending = t.timeline.played.find((p) => p.bar === 2);
    expect(ending?.startTick).toBe(3 * 3840);
    expect(events(doc).filter(([pitch]) => pitch === 59)).toEqual([
      [59, 3 * 3840 - 120, 120, 5937.5],
    ]);
  });

  it('groups above three: 30 ticks each, so the lead-in grows with the group (alphaTab 1.9.0)', () => {
    const lead = (index: number) => {
      const t = buildTimeline(SCENARIOS[index]?.[1] as MhdDocument);
      if (!t.ok) throw new Error('setup');
      return t.timeline.leadInTicks;
    };
    expect([lead(12), lead(13), lead(14)]).toEqual([120, 180, 300]);
    expect(events(SCENARIOS[12]?.[1] as MhdDocument)).toEqual([
      [55, -120, 30, 0],
      [56, -90, 30, 15.625],
      [57, -60, 30, 31.25],
      [58, -30, 30, 46.875],
      [60, 0, 3840, 62.5],
    ]);
  });

  it('a pickup ending in three graces: they extend the pickup by 3 × 30 ticks, no lead-in', () => {
    const doc = SCENARIOS[18]?.[1] as MhdDocument;
    const t = buildTimeline(doc);
    if (!t.ok) throw new Error('setup');
    expect([t.timeline.leadInTicks, t.timeline.written.barLengthTicks[0]]).toEqual([0, 1050]);
    expect(events(doc).slice(0, 5)).toEqual([
      [60, 0, 960, 0],
      [59, 960, 30, 500],
      [57, 990, 30, 515.625],
      [55, 1020, 30, 531.25],
      [62, 1050, 960, 546.875],
    ]);
  });

  it('a leading grace and a later tempo change: the tempo map starts at the grace', () => {
    const t = buildTimeline(SCENARIOS[11]?.[1] as MhdDocument);
    if (!t.ok) throw new Error('setup');
    expect(t.timeline.tempo.map((p) => [p.tick, p.bpm, p.ms])).toEqual([
      [-120, 120, 0],
      [3840 + 1920, 90, 62.5 + 2000 + 1000],
    ]);
  });
});
