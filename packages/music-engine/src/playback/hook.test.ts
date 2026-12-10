// The `midiLoad` hook (ADR-0002 A7, A8; A28 P3, P4, P6). Node evidence with a fake AlphaTabApi
// (the hook's structural target) and alphaTab's own MIDI generator and offline synthesizer. Not
// a browser test and not a listening check.
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument, Track } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { createBuilder } from '../test-support/mhd-builder.js';
import {
  build,
  energy,
  fakeApi,
  notes,
  quietSettings,
  renderMidi,
  renderOffline,
} from '../test-support/playback-midi.js';
import { manyTracksDocument, melodicTracksDocument } from '../test-support/playback-synthetic.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { attachPlaybackScore, channelSharers, playbackTracks, rewriteMidiFile } from './hook.js';
import type { PlaybackBuild } from './types.js';

function render(doc: MhdDocument) {
  const result = toAlphaTab(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

/** 16 melodic tracks with distinct programs; the 16th (excluded) starts with a before-beat grace. */
function graceOnExcludedTrack(): MhdDocument {
  const doc = melodicTracksDocument(16);
  const first = doc.tracks[15]?.staves[0]?.bars[0]?.voices[0]?.beats;
  const b = createBuilder('GR');
  first?.unshift(b.pitched(59, { grace: 'beforeBeat', duration: b.duration(16) }));
  return doc;
}

/** The events a silenced MIDI keeps (ADR-0008): tempo, time signature, metronome, End of Track. */
const metaOnly = (events: readonly alphaTab.midi.MidiEvent[]) =>
  events.filter(
    (e) =>
      e instanceof alphaTab.midi.TempoChangeEvent ||
      e instanceof alphaTab.midi.TimeSignatureEvent ||
      e instanceof alphaTab.midi.AlphaTabMetronomeEvent ||
      e instanceof alphaTab.midi.EndOfTrackEvent,
  );

const tempoEvents = (file: alphaTab.midi.MidiFile) =>
  file.events
    .filter((e): e is alphaTab.midi.TempoChangeEvent => e instanceof alphaTab.midi.TempoChangeEvent)
    .map((e) => [e.tick, e.beatsPerMinute]);

describe('the hook replaces the Render MIDI with the Playback MIDI', () => {
  it('rewrites synchronously inside midiLoad: no note of an excluded track, only playback channels', () => {
    const doc = manyTracksDocument();
    const rendered = render(doc);
    const playback = build(doc);
    const { api } = fakeApi(rendered.score);
    const { state } = attachPlaybackScore(api, (score) =>
      score === rendered.score ? playback : undefined,
    );
    const file = renderMidi(rendered.score).file;
    expect(notes(file).some((n) => n.track === 18)).toBe(true);
    api.midiLoad.trigger(file);
    // Synchronous: alphaTab passes this very file to the player right after the event.
    expect(state).toEqual({ midiLoads: 1, rewritten: 1, deferred: 0, failures: [] });
    const played = notes(file);
    expect(played.some((n) => n.track === 18)).toBe(false);
    expect(
      played
        .map((n) => n.track)
        .sort((a, b) => a - b)
        .at(-1),
    ).toBe(17);
    const channels = new Set(
      playback.score.tracks.flatMap((t) => [
        t.playbackInfo.primaryChannel,
        t.playbackInfo.secondaryChannel,
      ]),
    );
    expect(played.every((n) => channels.has(n.channel))).toBe(true);
  });

  it('keeps the Render time axis: tick shift, tempo events, and every note-on resolves to its MHD beat', () => {
    const doc = graceOnExcludedTrack();
    const rendered = render(doc);
    const playback = build(doc);
    const base = renderMidi(rendered.score);
    const tempo = tempoEvents(base.file);
    const result = rewriteMidiFile(base.file, playback, quietSettings());
    expect(base.tickShift).toBeGreaterThan(0);
    expect(result.naturalTickShift).toBe(0);
    expect(result.tickShift).toBe(base.tickShift);
    expect(tempoEvents(base.file)).toEqual(tempo);
    for (const note of notes(base.file)) {
      const found = base.lookup.findBeat(new Set([note.track]), note.on - base.tickShift);
      const playedTrack = playback.score.tracks[note.track];
      const renderBeat = found?.beat;
      expect(renderBeat && rendered.idMap.mhdIdOf(renderBeat.voice.bar.staff.track)).toBe(
        playedTrack && playback.idMap.mhdIdOf(playedTrack),
      );
    }
  });
});

describe('fail closed (A8.3)', () => {
  it('without a Playback Score for the rendered Score the MIDI is emptied', () => {
    const rendered = render(melodicTracksDocument(2));
    const { api, calls } = fakeApi(rendered.score);
    const { state } = attachPlaybackScore(api, () => undefined);
    const file = renderMidi(rendered.score).file;
    api.midiLoad.trigger(file);
    expect(file.events).toEqual([]);
    expect(state.failures).toEqual([
      'No Playback Score for the rendered Score; the MIDI is emptied',
    ]);
    expect(calls).toEqual([]);
  });

  it('when building the Playback MIDI throws, the MIDI is emptied and nothing is thrown into alphaTab', () => {
    const rendered = render(melodicTracksDocument(2));
    const { api } = fakeApi(rendered.score);
    const { state } = attachPlaybackScore(api, () => {
      throw new Error('broken');
    });
    const file = renderMidi(rendered.score).file;
    expect(() => api.midiLoad.trigger(file)).not.toThrow();
    expect(file.events).toEqual([]);
    expect(state.failures).toEqual([
      'The Playback MIDI could not be built (broken); the MIDI is emptied',
    ]);
  });

  it('when the Playback MIDI of a build cannot be made, the MIDI is silenced: time line kept, no channel event (ADR-0008)', () => {
    const doc = melodicTracksDocument(2);
    const rendered = render(doc);
    const { api } = fakeApi(rendered.score);
    const broken = build(doc);
    const { state } = attachPlaybackScore(api, () => ({
      ...broken,
      get keyboardTracks(): ReadonlySet<number> {
        throw new Error('broken');
      },
    }));
    const file = renderMidi(rendered.score).file;
    const timeLine = metaOnly(file.events);
    expect(() => api.midiLoad.trigger(file)).not.toThrow();
    expect(notes(file)).toEqual([]);
    expect(file.events).toEqual(timeLine);
    expect(timeLine.some((e) => e instanceof alphaTab.midi.TempoChangeEvent)).toBe(true);
    expect(timeLine.some((e) => e instanceof alphaTab.midi.EndOfTrackEvent)).toBe(true);
    expect(state).toMatchObject({ rewritten: 0, deferred: 0 });
    expect(state.failures).toEqual([
      'The Playback MIDI could not be built (broken); the MIDI is silenced',
    ]);
  });

  it('a Playback Score that needs a larger tick shift than the Render Score fails closed', () => {
    const withGrace = melodicTracksDocument(1);
    const b = createBuilder('TS');
    withGrace.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats.unshift(
      b.pitched(59, { grace: 'beforeBeat', duration: b.duration(16) }),
    );
    const rendered = render(melodicTracksDocument(1));
    const { api } = fakeApi(rendered.score);
    const { state } = attachPlaybackScore(api, () => build(withGrace));
    const file = renderMidi(rendered.score).file;
    const timeLine = metaOnly(file.events);
    api.midiLoad.trigger(file);
    expect(notes(file)).toEqual([]);
    expect(file.events).toEqual(timeLine); // silenced: the Render time line, no channel event
    expect(state.failures[0]).toMatch(/needs tick shift \d+; the Render Score has 0/);
    expect(state.failures[0]).toMatch(/the MIDI is silenced$/);
  });

  it('a failed load clears the previous Playback Score: playerReady sets no stale volumes', async () => {
    const doc = melodicTracksDocument(2);
    const rendered = render(doc);
    const playback = build(doc);
    const { api, calls } = fakeApi(rendered.score);
    let available: PlaybackBuild | undefined = playback;
    attachPlaybackScore(api, () => available);
    api.midiLoad.trigger(renderMidi(rendered.score).file);
    await Promise.resolve();
    calls.length = 0;
    available = undefined;
    api.midiLoad.trigger(renderMidi(rendered.score).file);
    api.playerReady.trigger();
    await Promise.resolve();
    expect(calls).toEqual([]);
  });
});

describe('channel state after the load (A8.5) and detach', () => {
  it('re-applies the Playback transposition pitches and channel volumes after the load and on playerReady', async () => {
    const doc = manyTracksDocument();
    const rendered = render(doc);
    const playback = build(doc);
    const { api, calls } = fakeApi(rendered.score);
    attachPlaybackScore(api, () => playback);
    const file = renderMidi(rendered.score).file;
    api.midiLoad.trigger(file);
    expect(calls).toEqual([]); // not yet: alphaTab applies the Render Score's values first
    await Promise.resolve();
    const result = rewriteMidiFile(renderMidi(rendered.score).file, playback, quietSettings());
    const volumes = new Map<number, number>();
    for (const track of playback.score.tracks) {
      volumes.set(track.playbackInfo.primaryChannel, track.playbackInfo.volume / 16);
      volumes.set(track.playbackInfo.secondaryChannel, track.playbackInfo.volume / 16);
    }
    const expected = [
      `transpose ${JSON.stringify([...result.transpositionPitches])}`,
      ...[...volumes].map(([channel, volume]) => `volume ${channel} ${volume}`),
    ];
    expect(calls).toEqual(expected);
    calls.length = 0;
    api.playerReady.trigger();
    expect(calls).toEqual(expected.slice(1));
  });

  it('does not touch the player after detach, also not from a microtask queued just before it', async () => {
    const doc = melodicTracksDocument(2);
    const rendered = render(doc);
    const { api, calls } = fakeApi(rendered.score);
    const hook = attachPlaybackScore(api, () => build(doc));
    api.midiLoad.trigger(renderMidi(rendered.score).file);
    hook.detach();
    await Promise.resolve();
    api.playerReady.trigger();
    const file = renderMidi(rendered.score).file;
    const before = file.events.length;
    api.midiLoad.trigger(file);
    expect(calls).toEqual([]);
    expect(hook.state.midiLoads).toBe(1);
    expect(file.events.length).toBe(before);
    expect(api.midiLoad.size).toBe(0);
  });
});

describe('mute, solo and volume through Playback tracks (A8.4, P3, P4; offline synthesizer)', () => {
  /**
   * Tracks that each play one bar of a two-bar piece (quarters on C4), resting otherwise. 120 bpm:
   * bar 0 is 0–2 s, bar 1 is 2–4 s.
   */
  function twoBarDocument(
    spec: { program: number; percussion?: boolean; bar: 0 | 1 }[],
  ): MhdDocument {
    const b = createBuilder('MS');
    const tracks: Track[] = spec.map(({ program, percussion, bar }, index) => {
      const playing = () =>
        percussion ? [0, 1, 2, 3].map(() => b.beat([b.note({ pitch: 38 })])) : b.quarters(60);
      return b.track(
        `T${index}`,
        [b.staff([0, 1].map((i) => b.bar([i === bar ? playing() : [b.rest(1)]])))],
        {
          instrument: percussion
            ? { family: 'drums', midiProgram: 0, percussion: true }
            : { family: 'piano', midiProgram: program, percussion: false },
        },
      );
    });
    return b.document([b.firstBar(), b.masterBar()], tracks);
  }
  const loaded = (doc: MhdDocument) => {
    const rendered = render(doc);
    const playback = build(doc);
    const file = renderMidi(rendered.score).file;
    rewriteMidiFile(file, playback, quietSettings());
    return { playback, file };
  };
  const muteTracks = (tracks: alphaTab.model.Track[]) => (synth: alphaTab.synth.AlphaSynth) => {
    for (const t of tracks)
      for (const c of [t.playbackInfo.primaryChannel, t.playbackInfo.secondaryChannel])
        synth.setChannelMute(c, true);
  };
  const soloTracks = (tracks: alphaTab.model.Track[]) => (synth: alphaTab.synth.AlphaSynth) => {
    for (const t of tracks)
      for (const c of [t.playbackInfo.primaryChannel, t.playbackInfo.secondaryChannel])
        synth.setChannelSolo(c, true);
  };
  const first = (r: ReturnType<typeof renderOffline>) => energy(r, 0.05, 1.9);
  const second = (r: ReturnType<typeof renderOffline>) => energy(r, 2.4, 3.9);

  it('separate channels: muting one Playback track silences it only; solo keeps only the other', () => {
    const doc = twoBarDocument([
      { program: 0, bar: 0 },
      { program: 1, bar: 1 },
    ]);
    const { playback, file } = loaded(doc);
    const [a, c] = doc.tracks.map((t) => playbackTracks(playback, t.id));
    const full = renderOffline(file);
    expect(first(full)).toBeGreaterThan(1);
    expect(second(full)).toBeGreaterThan(1);
    const muted = renderOffline(file, muteTracks(a ?? []));
    expect(first(muted)).toBeLessThan(first(full) * 0.01);
    expect(second(muted)).toBeGreaterThan(second(full) * 0.5);
    const solo = renderOffline(file, soloTracks(c ?? []));
    expect(first(solo)).toBeLessThan(first(full) * 0.01);
    expect(second(solo)).toBeGreaterThan(second(full) * 0.5);
  });

  it('P4: two melodic tracks sharing a channel are muted together; the sharers are reported', () => {
    // 15 tracks fill the melodic channels; the 16th has track 0's program and shares its channel.
    const doc = twoBarDocument([
      { program: 0, bar: 0 },
      ...Array.from({ length: 14 }, (_, i) => ({ program: i + 1, bar: 0 as const })),
      { program: 0, bar: 1 },
    ]);
    // Only the two sharing tracks play; the others rest.
    const rests = createBuilder('RS');
    for (const track of doc.tracks.slice(1, 15)) {
      for (const bar of track.staves[0]?.bars ?? []) {
        const voice = bar.voices[0];
        if (voice) voice.beats = [rests.rest(1)];
      }
    }
    const { playback, file } = loaded(doc);
    const [owner, sharer] = [doc.tracks[0]?.id ?? '', doc.tracks[15]?.id ?? ''];
    expect(channelSharers(playback, owner)).toEqual([owner, sharer]);
    expect(channelSharers(playback, sharer)).toEqual([owner, sharer]);
    const full = renderOffline(file);
    expect(second(full)).toBeGreaterThan(1);
    const muted = renderOffline(file, muteTracks(playbackTracks(playback, owner)));
    expect(first(muted)).toBeLessThan(first(full) * 0.01);
    expect(second(muted)).toBeLessThan(second(full) * 0.01);
  });

  it('P3: percussion tracks share channel 9, so muting one mutes all', () => {
    const doc = twoBarDocument([
      { program: 0, percussion: true, bar: 0 },
      { program: 0, percussion: true, bar: 1 },
    ]);
    const { playback, file } = loaded(doc);
    const [one, two] = doc.tracks.map((t) => t.id);
    expect(channelSharers(playback, one ?? '')).toEqual([one, two]);
    const full = renderOffline(file);
    const muted = renderOffline(file, muteTracks(playbackTracks(playback, one ?? '')));
    expect(first(full)).toBeGreaterThan(1);
    expect(second(muted)).toBeLessThan(second(full) * 0.01);
  });

  it('an excluded track has no Playback track and reaches no channel', () => {
    const doc = melodicTracksDocument(16);
    const playback = build(doc);
    const excluded = doc.tracks[15]?.id ?? '';
    expect(playbackTracks(playback, excluded)).toEqual([]);
    expect(channelSharers(playback, excluded)).toEqual([]);
    expect(playbackTracks(playback, doc.tracks[0]?.id ?? '')).toHaveLength(1);
  });
});

/** Final channel volumes and the last transposition map the (fake) player received. */
function playerState(calls: readonly string[]) {
  const volumes = new Map<number, number>();
  let transpose: string | undefined;
  for (const call of calls) {
    const [kind, first, second] = call.split(' ');
    if (kind === 'volume') volumes.set(Number(first), Number(second));
    if (kind === 'transpose') transpose = call.slice('transpose '.length);
  }
  return { volumes, transpose };
}

const playbackVolumes = (playback: PlaybackBuild) => {
  const volumes = new Map<number, number>();
  for (const track of playback.score.tracks) {
    volumes.set(track.playbackInfo.primaryChannel, track.playbackInfo.volume / 16);
    volumes.set(track.playbackInfo.secondaryChannel, track.playbackInfo.volume / 16);
  }
  return volumes;
};

const playbackTranspose = (playback: PlaybackBuild, rendered: alphaTab.model.Score) =>
  JSON.stringify([
    ...rewriteMidiFile(renderMidi(rendered).file, playback, quietSettings()).transpositionPitches,
  ]);

describe('readyForPlayback: the Playback volumes win over alphaTab’s Render volume handler', () => {
  it('alphaTab’s handler (registered first) sets Render placeholder volumes; the hook restores Playback volumes', async () => {
    // Two tracks with different volumes: in the Render Score both use placeholder channel 0/0,
    // so alphaTab's handler leaves channel 0 at the last track's volume (16/16).
    const doc = melodicTracksDocument(2);
    const [first, second] = doc.tracks;
    if (!first || !second) throw new Error('tracks missing');
    first.mixer.volume = 0.25;
    second.mixer.volume = 1;
    const rendered = render(doc);
    const playback = build(doc);
    const { api, calls } = fakeApi(rendered.score);
    // alphaTab 1.9.0 `_setupPlayerWrapper`: registered when the API is created, before any hook.
    api.playerReady.on(() => {
      for (const track of rendered.score.tracks) {
        const volume = track.playbackInfo.volume / 16;
        api.player.setChannelVolume(track.playbackInfo.primaryChannel, volume);
        api.player.setChannelVolume(track.playbackInfo.secondaryChannel, volume);
      }
    });
    attachPlaybackScore(api, () => playback);
    api.midiLoad.trigger(renderMidi(rendered.score).file);
    await Promise.resolve();
    calls.length = 0;
    api.playerReady.trigger();
    // alphaTab's handler ran first and put the Render volume (1) on channel 0 …
    expect(calls.slice(0, 4)).toEqual([
      'volume 0 0.25',
      'volume 0 0.25',
      'volume 0 1',
      'volume 0 1',
    ]);
    // … and the Playback volumes are what the player ends with: channel 0/1 at 4/16, 2/3 at 16/16.
    expect(playerState(calls).volumes).toEqual(playbackVolumes(playback));
    expect(playerState(calls).volumes.get(0)).toBe(0.25);
  });
});

describe('hook lifecycle (fake AlphaTabApi; Node only)', () => {
  it('repeated attach/detach cycles: each attachment works while attached and leaves no listener', async () => {
    const doc = melodicTracksDocument(2);
    const rendered = render(doc);
    const playback = build(doc);
    const { api, calls } = fakeApi(rendered.score);
    for (let cycle = 0; cycle < 3; cycle++) {
      calls.length = 0;
      const hook = attachPlaybackScore(api, () => playback);
      const file = renderMidi(rendered.score).file;
      api.midiLoad.trigger(file);
      await Promise.resolve();
      expect(hook.state).toEqual({ midiLoads: 1, rewritten: 1, deferred: 0, failures: [] });
      expect(playerState(calls).volumes).toEqual(playbackVolumes(playback));
      hook.detach();
      expect([api.midiLoad.size, api.playerReady.size]).toEqual([0, 0]);
      calls.length = 0;
      api.playerReady.trigger();
      expect(calls).toEqual([]);
    }
  });

  it('two attachments are independent: detaching one leaves the other working', async () => {
    const doc = melodicTracksDocument(2);
    const rendered = render(doc);
    const playback = build(doc);
    const { api, calls } = fakeApi(rendered.score);
    const one = attachPlaybackScore(api, () => playback);
    const two = attachPlaybackScore(api, () => playback);
    api.midiLoad.trigger(renderMidi(rendered.score).file);
    expect([one.state.rewritten, two.state.rewritten]).toEqual([1, 1]);
    one.detach();
    await Promise.resolve();
    // Only the attachment still attached applies its microtask: one transposition, one volume set.
    expect(calls.filter((c) => c.startsWith('transpose'))).toHaveLength(1);
    calls.length = 0;
    const file = renderMidi(rendered.score).file;
    api.midiLoad.trigger(file);
    expect([one.state.midiLoads, two.state.midiLoads]).toEqual([1, 2]);
    expect(notes(file).every((n) => n.channel <= 3)).toBe(true);
    api.playerReady.trigger();
    await Promise.resolve();
    expect(playerState(calls).volumes).toEqual(playbackVolumes(playback));
    two.detach();
    expect([api.midiLoad.size, api.playerReady.size]).toEqual([0, 0]);
  });

  it('a second load before the first load’s microtask: the player ends with the second load’s state', async () => {
    const small = melodicTracksDocument(1);
    const large = manyTracksDocument();
    const renderedSmall = render(small);
    const renderedLarge = render(large);
    const builds = new Map<alphaTab.model.Score, PlaybackBuild>([
      [renderedSmall.score, build(small)],
      [renderedLarge.score, build(large)],
    ]);
    const { api, calls } = fakeApi(renderedSmall.score);
    const hook = attachPlaybackScore(api, (score) => builds.get(score));
    api.midiLoad.trigger(renderMidi(renderedSmall.score).file);
    // alphaTab replaced the Score and reloaded before the first microtask ran.
    Object.assign(api, { score: renderedLarge.score });
    api.midiLoad.trigger(renderMidi(renderedLarge.score).file);
    await Promise.resolve();
    const largeBuild = builds.get(renderedLarge.score);
    if (!largeBuild) throw new Error('build missing');
    const state = playerState(calls);
    expect(state.transpose).toBe(playbackTranspose(largeBuild, renderedLarge.score));
    expect(state.volumes).toEqual(playbackVolumes(largeBuild));
    expect(hook.state.rewritten).toBe(2);
  });

  it('detach before the queued microtask, then attach again: only the new attachment acts', async () => {
    const doc = melodicTracksDocument(2);
    const rendered = render(doc);
    const playback = build(doc);
    const { api, calls } = fakeApi(rendered.score);
    const old = attachPlaybackScore(api, () => playback);
    api.midiLoad.trigger(renderMidi(rendered.score).file);
    old.detach();
    const fresh = attachPlaybackScore(api, () => playback);
    await Promise.resolve();
    // The detached attachment's queued microtask did nothing; the new one has seen no load yet.
    expect(calls).toEqual([]);
    api.playerReady.trigger();
    expect(calls).toEqual([]);
    const file = renderMidi(rendered.score).file;
    api.midiLoad.trigger(file);
    await Promise.resolve();
    expect([old.state.midiLoads, fresh.state.rewritten]).toEqual([1, 1]);
    expect(playerState(calls).volumes).toEqual(playbackVolumes(playback));
  });

  it('attaching after a MIDI load: the loaded Render MIDI stays until the next load (attach-before-first-load contract)', async () => {
    const doc = manyTracksDocument();
    const rendered = render(doc);
    const playback = build(doc);
    const { api, calls } = fakeApi(rendered.score);
    // alphaTab loaded the Render MIDI before any hook was attached (the event was not observed).
    const loaded = renderMidi(rendered.score).file;
    const before = notes(loaded);
    api.midiLoad.trigger(loaded);
    const hook = attachPlaybackScore(api, () => playback);
    api.playerReady.trigger();
    await Promise.resolve();
    // No automatic reload: the player keeps the Render MIDI (excluded track 18 included), and the
    // hook sets no Playback state for a load it did not rewrite.
    expect(notes(loaded)).toEqual(before);
    expect(before.some((n) => n.track === 18)).toBe(true);
    expect(calls).toEqual([]);
    expect(hook.state).toEqual({ midiLoads: 0, rewritten: 0, deferred: 0, failures: [] });
    // The next MIDI load is rewritten.
    const next = renderMidi(rendered.score).file;
    api.midiLoad.trigger(next);
    expect(notes(next).some((n) => n.track === 18)).toBe(false);
    expect(hook.state.rewritten).toBe(1);
  });
});
