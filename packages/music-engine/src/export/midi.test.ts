// MIDI export (MUSIC_ENGINE.md §4.5; ADR-0002 A50–A55): the projection's events against values
// worked out by hand from the source documents, the public result, failures and determinism. The
// bytes themselves are checked in `smf.test.ts` and, by an independent reader, in
// fixtures/export/midi/README.md.
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import * as engine from '../index.js';
import { generatePlaybackMidi } from '../playback/midi.js';
import { buildNoteEvents } from '../playback/note-events.js';
import { toPlaybackScore } from '../playback/to-playback-score.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import {
  midiFeatureDocument,
  midiGuitarDocument,
  midiManyTracksDocument,
} from '../test-support/midi-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { finishedDocument } from '../test-support/render-synthetic.js';
import { exportMidi } from './midi.js';
import {
  panValue,
  projectMidi,
  signatureOfLength,
  tempoValue,
  volumeValue,
} from './midi-projection.js';
import type { SmfEvent, SmfFile } from './smf.js';

function project(doc: MhdDocument) {
  const result = projectMidi(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

const of = <T extends SmfEvent['type']>(events: readonly SmfEvent[], type: T) =>
  events.filter((e): e is Extract<SmfEvent, { type: T }> => e.type === type);

/** [start, key, length, velocity] of every note of a track (note-on paired with its note-off). */
function notes(file: SmfFile, track: number): [number, number, number, number][] {
  const events = file.tracks[track]?.events ?? [];
  const offs = of(events, 'noteOff');
  const used = new Set<number>();
  return of(events, 'noteOn')
    .map((on) => {
      const index = offs.findIndex(
        (off, i) => !used.has(i) && off.key === on.key && off.tick > on.tick,
      );
      used.add(index);
      return [on.tick, on.key, (offs[index]?.tick ?? NaN) - on.tick, on.velocity] as [
        number,
        number,
        number,
        number,
      ];
    })
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

describe('value mappings', () => {
  it('volume 0–1 → controller 7, pan −1…1 → controller 10, bpm → µs per quarter', () => {
    expect([0, 0.5, 0.75, 0.8, 1].map(volumeValue)).toEqual([0, 64, 95, 102, 127]);
    expect([-1, -0.5, 0, 0.5, 1].map(panValue)).toEqual([0, 32, 64, 95, 127]);
    expect([120, 90, 150, 20, 400, 61.5].map(tempoValue)).toEqual([
      500_000, 666_667, 400_000, 3_000_000, 150_000, 975_610,
    ]);
  });

  it('a first bar of irregular length gets an exact time signature, or none', () => {
    expect(signatureOfLength(960, 4)).toEqual({ numerator: 1, denominator: 4 });
    expect(signatureOfLength(1440, 8)).toEqual({ numerator: 3, denominator: 8 });
    expect(signatureOfLength(3960, 4)).toEqual({ numerator: 33, denominator: 32 });
    expect(signatureOfLength(60, 4)).toEqual({ numerator: 1, denominator: 64 });
    expect(signatureOfLength(959, 4)).toBeUndefined(); // not a multiple of a 64th
  });
});

describe('the MIDI feature document (values worked out by hand)', () => {
  const { file, diagnostics } = project(midiFeatureDocument());
  const conductor = file.tracks[0]?.events ?? [];

  it('format 1, division 960, a conductor track and one track per MHD track', () => {
    expect(file.format).toBe(1);
    expect(file.division).toBe(960);
    expect(file.tracks.map((t) => of(t.events, 'trackName')[0]?.text)).toEqual([
      'MIDI features',
      'Piano',
      'Guitar',
      'Drums',
    ]);
    expect(of(conductor, 'copyright')).toEqual([
      { tick: 0, type: 'copyright', text: '© MusicHub test fixture' },
    ]);
    // Every track ends at the end of the last played bar: 17280 ticks.
    expect(file.tracks.map((t) => t.endTick)).toEqual([17280, 17280, 17280, 17280]);
  });

  it('tempo map in played order, without drift: the second pass keeps 90 bpm', () => {
    expect(of(conductor, 'tempo').map((e) => [e.tick, e.microsecondsPerQuarter])).toEqual([
      [0, 500_000],
      [2880, 666_667], // bar 1 (960) + half of 4/4 (1920)
      [9600, 666_667], // bar 1's second pass (7680) + 1920
      [14400, 400_000],
    ]);
  });

  it('time and key signatures where they change in played order; the pickup as 1/4', () => {
    expect(of(conductor, 'timeSignature').map((e) => [e.tick, e.numerator, e.denominator])).toEqual(
      [
        [0, 1, 4],
        [960, 4, 4],
        [4800, 3, 4],
        [7680, 4, 4], // the repeat returns to bar 1
        [11520, 3, 4],
        [14400, 6, 8],
      ],
    );
    expect(of(conductor, 'keySignature').map((e) => [e.tick, e.fifths, e.minor])).toEqual([
      [0, 0, false],
      [4800, -3, true],
      [7680, 0, false],
      [11520, -3, true],
    ]);
  });

  it('channels: piano 0 (pair 0/1), guitar 2 (pair 2/3), drums 9; bank, program, volume, pan', () => {
    const setup = (track: number) =>
      (file.tracks[track]?.events ?? []).flatMap((e) => {
        if (e.tick !== 0) return [];
        if (e.type === 'programChange') return [`${e.channel}:program ${e.program}`];
        if (e.type === 'controlChange') return [`${e.channel}:cc${e.controller}=${e.value}`];
        return [];
      });
    expect(setup(1)).toEqual(['0:cc0=0', '0:cc32=0', '0:program 0', '0:cc7=102', '0:cc10=32']);
    expect(setup(2)).toEqual(['2:cc0=0', '2:cc32=0', '2:program 27', '2:cc7=127', '2:cc10=127']);
    expect(setup(3)).toEqual(['9:cc0=0', '9:cc32=0', '9:program 0', '9:cc7=114', '9:cc10=64']);
    for (const track of file.tracks.slice(1)) {
      const channels = new Set(track.events.flatMap((e) => ('channel' in e ? [e.channel] : [])));
      expect(channels.size).toBe(1);
    }
  });

  it('piano notes: explicit velocity, tie, a key struck again ends the sounding one, dynamics', () => {
    const piano = notes(file, 1);
    expect(piano.slice(0, 7)).toEqual([
      [0, 60, 960, 95], // the pickup, default dynamic f (alphaTab 15 + 16 × 5)
      [960, 48, 3840, 95], // lower staff whole note
      [960, 62, 960, 95], // second voice's half note, ended where the key is struck again
      [960, 64, 960, 95], // Note.velocity 100 is not played, so not written (A52)
      [1920, 62, 960, 95],
      [2880, 67, 1920, 95], // a tied pair: one note
      [4800, 43, 2880, 95],
    ]);
    // Dynamics p (47) in bar 2 and ff (111) in bar 3.
    expect(piano.filter(([, key]) => key >= 72).map(([tick, , , v]) => [tick, v])).toEqual([
      [4800, 47],
      [5760, 47],
      [6720, 47],
      [11520, 47],
      [12480, 47],
      [13440, 47],
      [14400, 111],
      [15840, 111],
    ]);
    // The repeat: bar 1 again from 7680 (= 960 + 6720).
    expect(piano.filter(([tick]) => tick >= 7680 && tick < 11520).map(([t, k]) => [t, k])).toEqual([
      [7680, 48],
      [7680, 62],
      [7680, 64],
      [8640, 62],
      [9600, 67],
    ]);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ code: 'approximated', feature: 'note.duration' }),
    );
    // The one note with its own velocity is reported once, with its id.
    const explicit = diagnostics.filter((d) => d.feature === 'note.velocity');
    expect(explicit).toEqual([
      expect.objectContaining({ code: 'playback-ignored', severity: 'warning', aspect: 'export' }),
    ]);
    expect(explicit[0]?.mhdIds).toHaveLength(1);
  });

  it('sustain pedal: controller 64, both staves combined (down 960 … up 3840), each pass', () => {
    const pedal = (file.tracks[1]?.events ?? []).filter(
      (e) => e.type === 'controlChange' && e.controller === 64,
    );
    expect(pedal.map((e) => (e.type === 'controlChange' ? [e.tick, e.value] : []))).toEqual([
      [960, 127],
      [3840, 0],
      [7680, 127],
      [10560, 0],
    ]);
    expect(of(file.tracks[2]?.events ?? [], 'controlChange').some((e) => e.controller === 64)).toBe(
      false,
    );
  });

  it('guitar: sounding pitches (capo 2, octave transposition not applied), harmonic, dead note', () => {
    expect(notes(file, 2).slice(0, 4)).toEqual([
      [960, 42, 960, 95], // low E open + capo 2 = 42 (MHD tuning is sounding)
      [1920, 78, 960, 95], // natural harmonic at fret 12 on high E with capo 2: 64 + 2 + 12
      [2880, 62, 45, 95], // dead note: alphaTab's short length
      [3840, 62, 960, 95],
    ]);
  });

  it('drums on channel 9 with the GM keys; mute and solo reported, not applied', () => {
    expect(notes(file, 3).slice(0, 3)).toEqual([
      [0, 42, 960, 95],
      [960, 36, 960, 95],
      [960, 42, 960, 95],
    ]);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ code: 'playback-ignored', feature: 'track.mixer' }),
    );
  });
});

describe('agreement with NoteEvents (the notes are the established NoteEvent contract)', () => {
  it.each(RENDER_INPUTS.map((input) => [input.name, input] as const))('%s', (_name, input) => {
    const doc = input.load();
    const events = buildNoteEvents(doc);
    const result = projectMidi(doc);
    if (!events.ok || !result.ok) throw new Error('setup');
    const merged = result.diagnostics.some(
      (d) => d.feature === 'note.pitch' && d.code === 'approximated',
    );
    const written = result.file.tracks.reduce((sum, t) => sum + of(t.events, 'noteOn').length, 0);
    const playable = events.events.filter((e) => e.pitch >= 0 && e.pitch <= 127).length;
    if (merged) expect(written).toBeLessThan(playable);
    else expect(written).toBe(playable);
    // Onsets: every note-on is a NoteEvent onset shifted by the file's lead-in.
    const lead = Math.min(
      ...result.file.tracks.flatMap((t) => of(t.events, 'noteOn').map((e) => e.tick)),
    );
    const first = Math.min(...events.events.map((e) => e.startTick), 0);
    const onsets = new Set(events.events.map((e) => Math.round(e.startTick - first + lead)));
    for (const track of result.file.tracks)
      for (const on of of(track.events, 'noteOn')) expect(onsets.has(on.tick)).toBe(true);
  });
});

describe('velocity follows playback (A52, owner decision 2026-12-09)', () => {
  /** Velocities of every note-on of the Playback Score's MIDI, as MusicHub playback plays it. */
  function playbackVelocities(doc: MhdDocument): number[] {
    const playback = toPlaybackScore(doc);
    if (!playback.ok) throw new Error('no Playback Score');
    const settings = new alphaTab.Settings();
    settings.core.logLevel = alphaTab.LogLevel.None;
    const { midi } = generatePlaybackMidi(playback.score, settings);
    return midi.events
      .filter((e): e is alphaTab.midi.NoteOnEvent => e instanceof alphaTab.midi.NoteOnEvent)
      .map((e) => e.noteVelocity)
      .sort((a, b) => a - b);
  }
  const exportedVelocities = (doc: MhdDocument) =>
    project(doc)
      .file.tracks.flatMap((t) => of(t.events, 'noteOn').map((e) => e.velocity))
      .sort((a, b) => a - b);

  // Inputs whose MHD order equals alphaTab's (A29) and in which no two notes merge: the Playback
  // MIDI plays exactly the exported note-ons, so their velocities must be the same multiset.
  const comparable = RENDER_INPUTS.filter((input) => {
    const result = projectMidi(input.load());
    return (
      result.ok &&
      !result.diagnostics.some(
        (d) =>
          d.feature === 'masterBar.repeatEnd' ||
          (d.feature === 'note.pitch' && d.code === 'approximated'),
      )
    );
  });

  it('most Render Score inputs are comparable', () => {
    expect(comparable.length).toBeGreaterThanOrEqual(25);
  });

  it.each(comparable.map((input) => [input.name, input] as const))(
    '%s: the exported velocities are the Playback MIDI velocities',
    (_name, input) => {
      const doc = input.load();
      expect(exportedVelocities(doc)).toEqual(playbackVelocities(doc));
    },
  );

  it('the feature document: dynamics, accents and an explicit Note.velocity as playback plays them', () => {
    const doc = midiFeatureDocument();
    expect(exportedVelocities(doc)).toEqual(playbackVelocities(doc));
    expect(exportedVelocities(doc)).not.toContain(100); // the explicit Note.velocity
  });

  it('accents and a ghost note change the velocity as in playback', () => {
    const b = createBuilder('VE');
    const piano = b.track('Piano', [
      b.staff([
        b.bar([
          [
            b.beat([b.note({ pitch: 60 })], { dynamic: 'mf' }),
            b.beat([b.note({ pitch: 62, effects: { accent: 'normal' } })]),
            b.beat([b.note({ pitch: 64, effects: { accent: 'heavy' } })]),
            b.beat([b.note({ pitch: 65, effects: { ghost: true }, velocity: 127 })]),
          ],
        ]),
      ]),
    ]);
    const doc = b.document([b.firstBar()], [piano]);
    const velocities = notes(project(doc).file, 1).map(([, , , v]) => v);
    expect(velocities).toEqual(
      buildNoteEvents(doc).ok
        ? (buildNoteEvents(doc) as { events: { velocity: number }[] }).events.map((e) => e.velocity)
        : [],
    );
    expect([...velocities].sort((x, y) => x - y)).toEqual(playbackVelocities(doc));
    expect(velocities[0]).toBe(79); // mf: 15 + 16 × 4
    expect(new Set(velocities).size).toBeGreaterThan(1);
  });
});

describe('lead-in and pickups', () => {
  it('a leading before-beat grace: the file starts at the grace, the first bar is 33/32', () => {
    const { file, diagnostics } = project(finishedDocument());
    expect(notes(file, 1)[0]?.[0]).toBe(0); // the grace (score tick −120)
    expect(notes(file, 1)[1]?.[0]).toBe(120); // the first main beat (score tick 0)
    expect(
      of(file.tracks[0]?.events ?? [], 'timeSignature').map((e) => [
        e.tick,
        e.numerator,
        e.denominator,
      ]),
    ).toEqual([
      [0, 33, 32],
      [3960, 4, 4],
    ]);
    // The timeline's lead-in is the grace's 120 ticks (group of one: a 32nd's playback length), so
    // the file needs no correction of its own and reports none.
    expect(diagnostics.filter((d) => d.feature === 'beat.grace')).toEqual([]);
  });

  it('note-ons are where the Playback MIDI plays them: one origin, no export-only shift', () => {
    for (const doc of [finishedDocument(), midiFeatureDocument(), midiGuitarDocument()]) {
      const playback = toPlaybackScore(doc);
      if (!playback.ok) throw new Error('setup');
      const settings = new alphaTab.Settings();
      settings.core.logLevel = alphaTab.LogLevel.None;
      const { midi } = generatePlaybackMidi(playback.score, settings);
      const played = midi.events
        .filter((e): e is alphaTab.midi.NoteOnEvent => e instanceof alphaTab.midi.NoteOnEvent)
        .map((e) => e.tick)
        .sort((a, b) => a - b);
      const { file } = project(doc);
      const written = file.tracks
        .flatMap((t) => of(t.events, 'noteOn').map((e) => e.tick))
        .sort((a, b) => a - b);
      expect(written).toEqual(played);
    }
  });

  it("pickup convention (A51): the first bar's real length in the file, the MHD signature unchanged", () => {
    const doc = midiFeatureDocument();
    const before = structuredClone(doc.masterBars[0]?.timeSignature);
    const { file } = project(doc);
    expect(doc.masterBars[0]?.timeSignature).toEqual(before); // 4/4 stays 4/4 in MHD
    expect(
      of(file.tracks[0]?.events ?? [], 'timeSignature')
        .slice(0, 2)
        .map((e) => [e.tick, e.numerator, e.denominator]),
    ).toEqual([
      [0, 1, 4], // the pickup lasts one quarter (960 ticks)
      [960, 4, 4], // the nominal signature from the second played bar
    ]);
    // Bar lines: the second bar starts at 960 and the first note of bar 2 is there.
    expect(notes(file, 1).find(([tick]) => tick === 960)).toBeDefined();
  });

  it('a whole first bar has the nominal signature only', () => {
    const { file } = project(midiGuitarDocument());
    expect(of(file.tracks[0]?.events ?? [], 'timeSignature')).toEqual([
      { tick: 0, type: 'timeSignature', numerator: 4, denominator: 4 },
    ]);
    expect(notes(file, 1)).toEqual([
      [0, 64, 960, 95],
      [960, 67, 960, 95],
      [1920, 71, 960, 95],
      [2880, 76, 960, 95],
      [3840, 76, 3840, 95],
    ]);
  });
});

describe('channels (A5 plan, primary channel)', () => {
  it('from the 16th melodic track: shared with an earlier track of the same program and bank', () => {
    const { file, diagnostics } = project(midiManyTracksDocument(17, [0, 1]));
    expect(file.tracks).toHaveLength(19);
    const channelOf = (track: number) =>
      (file.tracks[track]?.events ?? []).flatMap((e) => ('channel' in e ? [e.channel] : []))[0];
    expect(channelOf(1)).toBe(9); // drums
    const melodic = Array.from({ length: 17 }, (_, i) => channelOf(i + 2));
    expect(melodic.slice(0, 15)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]);
    expect(melodic.slice(15)).toEqual([1, 0]); // Synth 16 (program 1) → Synth 2, 17 → Synth 1
    expect(melodic).not.toContain(9);
    // A sharing track sets up nothing: the earlier track's program applies.
    expect(of(file.tracks[17]?.events ?? [], 'programChange')).toEqual([]);
    expect(diagnostics.filter((d) => d.feature === 'track.mixer')).toHaveLength(2);
  });

  it('a 16th and 17th melodic track with programs no earlier track has: the export fails, no file (A53)', () => {
    const programs = Array.from({ length: 17 }, (_, i) => i);
    const result = exportMidi(midiManyTracksDocument(17, programs));
    expect(result.ok).toBe(false);
    expect('bytes' in result).toBe(false);
    expect(result.diagnostics.map((d) => [d.code, d.severity, d.feature])).toEqual([
      ['limit-exceeded', 'error', 'track.instrument'],
      ['limit-exceeded', 'error', 'track.instrument'],
    ]);
    expect(result.diagnostics.map((d) => d.detail)).toEqual([
      expect.stringContaining('Track "Synth 16" cannot have a MIDI channel'),
      expect.stringContaining('Track "Synth 17" cannot have a MIDI channel'),
    ]);
    expect(result.diagnostics.map((d) => d.location?.track)).toEqual([16, 17]);
  });

  it('15 melodic tracks of 15 programs fit exactly; one more of the same program as an earlier one is shared', () => {
    const fifteen = Array.from({ length: 15 }, (_, i) => i);
    expect(exportMidi(midiManyTracksDocument(15, fifteen)).ok).toBe(true);
    const result = exportMidi(midiManyTracksDocument(16, [...fifteen, 3]));
    if (!result.ok) throw new Error('setup');
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'engine-policy', severity: 'info', feature: 'track.mixer' }),
    );
  });

  it('two drum kits with different programs cannot share channel 10: the export fails', () => {
    const b = createBuilder('KI');
    const kit = (name: string, program: number) =>
      b.track(name, [b.staff([b.bar([b.quarters(36)])])], {
        instrument: { family: 'drums', midiProgram: program, percussion: true },
      });
    const result = exportMidi(b.document([b.firstBar()], [kit('Standard', 0), kit('Brush', 40)]));
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'limit-exceeded',
        severity: 'error',
        feature: 'track.instrument',
        detail: expect.stringContaining('Track "Brush"'),
      }),
    ]);
  });

  it('two drum tracks share channel 9; different mixer values are a warning', () => {
    const b = createBuilder('DR');
    const kit = (name: string, volume: number, pitches: number[]) =>
      b.track(name, [b.staff([b.bar([pitches.map((p) => b.pitched(p))])])], {
        instrument: { family: 'drums', midiProgram: 0, percussion: true },
        mixer: { volume, pan: 0, mute: false, solo: false },
      });
    const doc = b.document(
      [b.firstBar()],
      [kit('Kit A', 0.75, [36, 38, 36, 38]), kit('Kit B', 0.5, [42, 42, 38, 42])],
    );
    const { file, diagnostics } = project(doc);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ feature: 'track.mixer', severity: 'warning' }),
    );
    // Kit A's snare (960–1920) ends where Kit B strikes the snare again: one tick earlier, so the
    // order of the two tracks' events at 1920 cannot cut the new note.
    const a = notes(file, 1);
    expect(a.find(([tick, key]) => tick === 960 && key === 38)).toEqual([960, 38, 959, 95]);
  });
});

describe('channel exhaustion and sharing (review)', () => {
  /** Drums plus `count` keyboard tracks, all program 0; `last` changes the final track. */
  function keyboards(
    count: number,
    last: (
      track: ReturnType<ReturnType<typeof createBuilder>['track']>,
      b: ReturnType<typeof createBuilder>,
    ) => void,
  ) {
    const b = createBuilder('KB');
    const tracks = Array.from({ length: count }, (_, index) =>
      b.track(`Keys ${index + 1}`, [b.staff([b.bar([b.quarters(48 + index)])])], {
        instrument: { family: 'piano', midiProgram: 0, percussion: false },
      }),
    );
    const final = tracks[count - 1];
    if (final) last(final, b);
    const drums = b.track('Drums', [b.staff([b.bar([b.quarters(38)])])], {
      instrument: { family: 'drums', midiProgram: 0, percussion: true },
    });
    return b.document([b.firstBar()], [drums, ...tracks]);
  }

  it('15 melodic tracks and two drum kits: every melodic track has its own channel, both kits channel 10', () => {
    const b = createBuilder('PA');
    const melodic = Array.from({ length: 15 }, (_, i) =>
      b.track(`M${i + 1}`, [b.staff([b.bar([b.quarters(60)])])], {
        instrument: { family: 'synth', midiProgram: i, percussion: false },
      }),
    );
    const kit = (name: string, key: number) =>
      b.track(name, [b.staff([b.bar([b.quarters(key)])])], {
        instrument: { family: 'drums', midiProgram: 0, percussion: true },
      });
    const { file, diagnostics } = project(
      b.document([b.firstBar()], [kit('Kit 1', 36), ...melodic, kit('Kit 2', 38)]),
    );
    const channels = file.tracks
      .slice(1)
      .map((t) => t.events.flatMap((e) => ('channel' in e ? [e.channel] : []))[0]);
    expect(channels[0]).toBe(9);
    expect(channels[16]).toBe(9);
    expect(new Set(channels.slice(1, 16)).size).toBe(15);
    expect(channels.slice(1, 16)).not.toContain(9);
    expect(diagnostics.filter((d) => d.feature === 'track.instrument')).toEqual([]);
    // Kit 2 shares channel 10 with Kit 1 (same program, volume, pan): reported as info.
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ feature: 'track.mixer', severity: 'info' }),
    );
  });

  it('a 16th melodic track sharing a channel with a different volume: warning, the first track sets the channel', () => {
    const doc = keyboards(16, (track) => {
      track.mixer = { ...track.mixer, volume: 0.25 };
    });
    const { file, diagnostics } = project(doc);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        feature: 'track.mixer',
        severity: 'warning',
        detail: expect.stringContaining('whose program, bank, volume and pan apply to both'),
      }),
    );
    // Keys 16 (file track 17) writes no set-up: no second program or volume on channel 1.
    const setup = (file.tracks[17]?.events ?? []).filter(
      (e) => e.type === 'programChange' || e.type === 'controlChange',
    );
    expect(setup).toEqual([]);
  });

  it('a sustain pedal on a shared channel is reported: controller 64 also holds the other track', () => {
    const doc = keyboards(16, (track) => {
      const bar = track.staves[0]?.bars[0];
      if (bar) {
        bar.sustainPedal = [
          { position: [0, 1], type: 'down' },
          { position: [1, 2], type: 'up' },
        ];
      }
    });
    const { file, diagnostics } = project(doc);
    const pedal = diagnostics.filter((d) => d.feature === 'bar.sustainPedal');
    expect(pedal).toHaveLength(1);
    expect(pedal[0]).toMatchObject({ code: 'engine-policy', severity: 'warning' });
    expect(pedal[0]?.mhdIds).toHaveLength(2);
    expect(
      (file.tracks[17]?.events ?? []).filter(
        (e) => e.type === 'controlChange' && e.controller === 64,
      ),
    ).toHaveLength(2);
  });

  it('a pedal on a channel of its own is not reported', () => {
    const doc = keyboards(3, (track) => {
      const bar = track.staves[0]?.bars[0];
      if (bar) bar.sustainPedal = [{ position: [0, 1], type: 'down' }];
    });
    expect(project(doc).diagnostics.filter((d) => d.feature === 'bar.sustainPedal')).toEqual([]);
  });
});

describe('long timelines (review)', () => {
  it('a timeline past 0x0FFFFFFF ticks is written: absolute ticks are not limited', () => {
    // 23 bars of 32/1 (122 880 ticks each) repeated 99 times: 279 797 760 ticks, past the
    // 268 435 455 a single delta can hold. Every gap between two events stays small.
    const b = createBuilder('LT');
    const masterBars = Array.from({ length: 23 }, (_, i) =>
      i === 0
        ? b.firstBar({ timeSignature: { numerator: 32, denominator: 1 }, repeatStart: true })
        : i === 22
          ? b.masterBar({ repeatEnd: { count: 99 } })
          : b.masterBar(),
    );
    const doc = b.document(masterBars, [
      b.track('Piano', [
        b.staff(masterBars.map(() => b.bar([[b.pitched(60, { duration: b.duration(1) })]]))),
      ]),
    ]);
    const { file } = project(doc);
    expect(file.tracks.map((t) => t.endTick)).toEqual([279_797_760, 279_797_760]);
    expect(notes(file, 1)).toHaveLength(23 * 99);
    expect(notes(file, 1).at(-1)).toEqual([279_797_760 - 122_880, 60, 3840, 95]);
    const result = exportMidi(doc);
    expect(result.ok).toBe(true);
  });
});

describe('notes on one channel', () => {
  it('two strikes of one key at one tick become one note (longer, louder)', () => {
    const b = createBuilder('UN');
    const piano = b.track('Piano', [
      b.staff([
        b.bar([
          [b.beat([b.note({ pitch: 60 })], { duration: b.duration(1), dynamic: 'pp' })],
          [b.beat([b.note({ pitch: 60 })], { duration: b.duration(2), dynamic: 'ff' }), b.rest(2)],
        ]),
      ]),
    ]);
    const { file, diagnostics } = project(b.document([b.firstBar()], [piano]));
    expect(notes(file, 1)).toEqual([[0, 60, 3840, 111]]); // the whole note's length, ff's velocity
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ code: 'approximated', feature: 'note.pitch', severity: 'info' }),
    );
  });
});

describe('losses are reported (A54)', () => {
  it('pitch effects (bend, slide, vibrato) are warnings with the affected note ids', () => {
    const input = RENDER_INPUTS.find((entry) => entry.name === 'mhd-guitar-basic');
    const result = exportMidi(input?.load());
    if (!result.ok) throw new Error('setup');
    expect(result.diagnostics.map((d) => [d.code, d.severity, d.feature])).toEqual([
      ['unsupported', 'warning', 'note.effects.bend'],
      ['unsupported', 'warning', 'note.effects.slideOut'],
      ['unsupported', 'warning', 'note.effects.vibrato'],
    ]);
    for (const d of result.diagnostics) expect(d.mhdIds.length).toBeGreaterThan(0);
  });

  it('whammy, fade-in, hairpins and lyrics', () => {
    const b = createBuilder('LS');
    const guitar = b.track('Lead', [
      b.staff([
        b.bar([
          [
            b.pitched(60, {
              effects: {
                whammy: [
                  { offset: 0, value: 0 },
                  { offset: 60, value: -4 },
                ],
              },
            }),
            b.pitched(62, { effects: { fadeIn: true } }),
            b.pitched(64, { effects: { crescendo: 'crescendo' } }),
            b.pitched(65, { lyrics: ['la'] }),
          ],
        ]),
      ]),
    ]);
    const result = exportMidi(b.document([b.firstBar()], [guitar]));
    if (!result.ok) throw new Error('setup');
    expect(result.diagnostics.map((d) => [d.severity, d.feature])).toEqual([
      ['warning', 'beat.effects.whammy'],
      ['warning', 'beat.effects.fadeIn'],
      ['info', 'beat.effects.crescendo'],
      ['info', 'beat.lyrics'],
    ]);
  });
});

describe('exportMidi: result, failures and determinism', () => {
  it('is public, returns a fresh Uint8Array and every diagnostic has aspect export', () => {
    expect(engine.exportMidi).toBe(exportMidi);
    const result = exportMidi(midiFeatureDocument());
    if (!result.ok) throw new Error('setup');
    expect(result.format).toBe('midi');
    expect(result.bytes).toBeInstanceOf(Uint8Array);
    expect(result.bytes.buffer.byteLength).toBe(result.bytes.byteLength);
    expect(String.fromCharCode(...result.bytes.slice(0, 4))).toBe('MThd');
    expect(result.diagnostics.every((d) => d.aspect === 'export')).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('equal input gives equal bytes; the input is never changed', () => {
    const doc = midiFeatureDocument();
    const copy = structuredClone(doc);
    const first = exportMidi(deepFreeze(doc));
    const second = exportMidi(structuredClone(copy));
    if (!first.ok || !second.ok) throw new Error('setup');
    expect(first.bytes).toEqual(second.bytes);
    expect(doc).toEqual(copy);
    expect(first.bytes).not.toBe(second.bytes);
  });

  it('an invalid document fails with invalid-document and its validation issues', () => {
    const result = exportMidi({ format: 'musichub' });
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: 'invalid-document', severity: 'error', aspect: 'export' }),
    ]);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(exportMidi(null).ok).toBe(false);
  });

  it('the repeat structure the timeline cannot order is invalid (owner decision M8): no file', () => {
    const b = createBuilder('UO');
    const masterBars = [
      b.firstBar({ repeatStart: true }),
      b.masterBar({ alternateEndings: [1], repeatEnd: { count: 2 } }),
      b.masterBar({ alternateEndings: [2], repeatStart: true }),
      b.masterBar({ repeatEnd: { count: 2 } }),
      b.masterBar(),
    ];
    const doc = b.document(masterBars, [
      b.track('Piano', [b.staff(masterBars.map(() => b.bar([b.quarters(60)])))]),
    ]);
    const result = exportMidi(doc);
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]).toMatchObject({ code: 'invalid-document', severity: 'error' });
    expect(result.issues.map((issue) => issue.code)).toContain('alternate-ending-opens-repeat');
  });
});
