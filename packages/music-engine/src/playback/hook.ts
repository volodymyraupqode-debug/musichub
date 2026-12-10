// The `midiLoad` hook (ADR-0002 A7, A8; A28 P6: internal module, no public attach API).
//
// alphaTab 1.9.0 always generates MIDI from the rendered Score (`loadMidiForScore`) and fires
// `midiLoad` synchronously with the `MidiFile` it passes to `player.loadMidiFile` next. The hook
// replaces that file's content with the Playback Score's MIDI on the Render Score's tick shift;
// the Render Score keeps the time line (cursor and beat lookup). Changing the payload is not a
// documented alphaTab feature (A8.1): the hook is tied to alphaTab 1.9.0.
//
// - Fail closed (A8.3): without a Playback Score for the rendered Score the MIDI is emptied; when
//   its MIDI cannot be built on the Render time axis the MIDI is silenced (`silenceMidiFile`: the
//   tempo map and the end stay, every channel event goes). Either way a failure is recorded, the
//   Render Score's MIDI never plays, and the hook never throws into alphaTab's MIDI load.
// - Deferred (ADR-0008, lazy Playback MIDI): while `deferred()` returns true the hook builds no
//   Playback MIDI; it silences the file (the player keeps the time line, nothing sounds) and counts
//   the load in `state.deferred`. The PlaybackController defers every MIDI load except the one it
//   requests itself at the first Play.
// - `applyChannelState()` re-applies the current Playback Score's transposition pitches and channel
//   volumes on demand (alphaTab's `resetChannelStates` clears the pitches), and
//   `afterChannelState` runs after each time the hook applies them itself (the PlaybackController
//   applies its mute, solo and volume settings there).
// - Channel state (A8.5): alphaTab applies the Render Score's transposition pitches after
//   `midiLoad` and the Render tracks' channel volumes on `readyForPlayback`; the hook re-applies
//   the Playback Score's in a microtask after the load and on `playerReady`. Nothing runs after
//   `detach`, also not a microtask queued by a load just before it.
// - Mute, solo and volume (A8.4, P3, P4): through Playback Score tracks resolved by MHD id
//   (`playbackTracks`); an excluded track has none. alphaTab applies them per MIDI channel, so a
//   change applies to every track sharing the channel.
import type * as alphaTab from '@coderline/alphatab';
import { generatePlaybackMidi, silenceMidiFile, type PlaybackMidi } from './midi.js';
import { applyPedal, pedalIntervals } from './pedal.js';
import type { PlaybackBuild } from './types.js';

/** The part of `AlphaTabApi` the hook uses (structural, so tests can drive it). */
export type HookTarget = {
  readonly score: alphaTab.model.Score | null;
  readonly settings: alphaTab.Settings;
  readonly player: Pick<
    alphaTab.synth.IAlphaSynth,
    'applyTranspositionPitches' | 'setChannelVolume'
  > | null;
  readonly midiLoad: alphaTab.IEventEmitterOfT<alphaTab.midi.MidiFile>;
  readonly playerReady: alphaTab.IEventEmitter;
};

export type HookState = {
  midiLoads: number;
  rewritten: number;
  /** Loads silenced because the Playback MIDI was deferred (ADR-0008). */
  deferred: number;
  /** One entry per fail-closed load. */
  failures: string[];
};

/**
 * Replaces the content of the MIDI file alphaTab generated from the Render Score with the Playback
 * Score's MIDI on the same tick shift, with the sustain pedal of keyboard tracks applied (P5). Throws when the Playback Score needs a larger tick shift,
 * which a track subset of the Render Score with the same master bars cannot (A8.2).
 */
export function rewriteMidiFile(
  file: alphaTab.midi.MidiFile,
  build: PlaybackBuild,
  settings: alphaTab.Settings,
): PlaybackMidi {
  const result = generatePlaybackMidi(build.score, settings, file.tickShift);
  if (result.naturalTickShift > file.tickShift) {
    throw new Error(
      `The Playback Score needs tick shift ${result.naturalTickShift}; the Render Score has ${file.tickShift}`,
    );
  }
  // P5: the sustain pedal of every keyboard track, by note-off extension (`pedal.ts`).
  for (const index of build.keyboardTracks) {
    const track = build.score.tracks[index];
    if (!track) continue;
    const intervals = pedalIntervals(track, result.tickLookup, result.tickShift);
    for (const midiTrack of result.midi.tracks) applyPedal(midiTrack, index, intervals);
  }
  file.tracks.splice(0, file.tracks.length, ...result.midi.tracks);
  return result;
}

/** Channel → mix volume as alphaTab's `readyForPlayback` handler sets them (volume / 16). */
export function channelVolumes(tracks: readonly alphaTab.model.Track[]): Map<number, number> {
  const volumes = new Map<number, number>();
  for (const track of tracks) {
    const volume = track.playbackInfo.volume / 16;
    volumes.set(track.playbackInfo.primaryChannel, volume);
    volumes.set(track.playbackInfo.secondaryChannel, volume);
  }
  return volumes;
}

/**
 * Playback Score tracks to pass to alphaTab's `changeTrackMute`, `changeTrackSolo` and
 * `changeTrackVolume` for one MHD track: none for an excluded track (A8.4; never its Render track,
 * whose placeholder channel belongs to another track). alphaTab applies the change to the track's
 * channels, so every track sharing them is affected too (`channelSharers`).
 */
export function playbackTracks(build: PlaybackBuild, mhdTrackId: string): alphaTab.model.Track[] {
  const track = build.idMap.get<alphaTab.model.Track>(mhdTrackId);
  return track && build.score.tracks.includes(track) ? [track] : [];
}

/** MHD ids of every Playback Score track a mute, solo or volume change of `mhdTrackId` reaches. */
export function channelSharers(build: PlaybackBuild, mhdTrackId: string): string[] {
  const entry = build.channels.tracks.find((candidate) => candidate.trackId === mhdTrackId);
  const own = entry?.playback;
  if (!own) return [];
  const channels = new Set([own.primary, own.secondary]);
  return build.channels.tracks
    .filter(
      (candidate) =>
        candidate.playback !== null &&
        (channels.has(candidate.playback.primary) || channels.has(candidate.playback.secondary)),
    )
    .map((candidate) => candidate.trackId);
}

/**
 * Installs the hook. `playbackFor` returns the Playback build of the rendered Score (the caller
 * keeps that association; a build is valid for its own Render Score only).
 */
export type PlaybackHook = {
  state: HookState;
  /** Re-applies the current Playback Score's transposition pitches and channel volumes. */
  applyChannelState: () => void;
  detach: () => void;
};

export function attachPlaybackScore(
  api: HookTarget,
  playbackFor: (render: alphaTab.model.Score) => PlaybackBuild | undefined,
  options: {
    afterChannelState?: () => void;
    /** Asked once per MIDI load with a Playback build: true defers its Playback MIDI (ADR-0008). */
    deferred?: () => boolean;
  } = {},
): PlaybackHook {
  const state: HookState = { midiLoads: 0, rewritten: 0, deferred: 0, failures: [] };
  let current: PlaybackBuild | undefined;
  let pitches: Map<number, number> | undefined;
  let attached = true;
  const applyVolumes = () => {
    const player = api.player;
    if (!attached || !player || !current) return;
    for (const [channel, volume] of channelVolumes(current.score.tracks)) {
      player.setChannelVolume(channel, volume);
    }
  };
  const applyChannelState = () => {
    if (!attached || !current) return;
    if (pitches) api.player?.applyTranspositionPitches(pitches);
    applyVolumes();
  };
  const afterChannelState = () => {
    if (attached && current) options.afterChannelState?.();
  };
  const offLoad = api.midiLoad.on((file) => {
    state.midiLoads++;
    const failClosed = (reason: string, silence: boolean) => {
      state.failures.push(reason);
      // Silenced by the caller (the time line stays), or emptied.
      if (!silence) file.tracks.splice(0, file.tracks.length);
      current = undefined;
      pitches = undefined;
    };
    let build: PlaybackBuild | undefined;
    let result: PlaybackMidi;
    try {
      build = api.score ? playbackFor(api.score) : undefined;
      if (!build) {
        failClosed('No Playback Score for the rendered Score; the MIDI is emptied', false);
        return;
      }
      if (options.deferred?.()) {
        silenceMidiFile(file);
        state.deferred++;
        current = undefined;
        pitches = undefined;
        return;
      }
      result = rewriteMidiFile(file, build, api.settings);
    } catch (error) {
      // A throw here would abort alphaTab's MIDI load before `player.loadMidiFile`, and the player
      // would keep the previous Score's MIDI. The file may be partly rewritten: it is silenced, so
      // the player keeps the Render time line and sounds nothing.
      const reason = `The Playback MIDI could not be built (${error instanceof Error ? error.message : 'unknown error'})`;
      let silenced = build !== undefined;
      if (silenced) {
        try {
          silenceMidiFile(file);
        } catch {
          silenced = false;
        }
      }
      failClosed(`${reason}; the MIDI is ${silenced ? 'silenced' : 'emptied'}`, silenced);
      return;
    }
    state.rewritten++;
    current = build;
    pitches = result.transpositionPitches;
    // A microtask: after the synchronous rest of alphaTab's `loadMidiForScore`, which applies the
    // Render Score's transposition pitches. (Plain ES: the library is built without DOM types.)
    void Promise.resolve().then(() => {
      if (!attached) return;
      api.player?.applyTranspositionPitches(result.transpositionPitches);
      applyVolumes();
      afterChannelState();
    });
  });
  const offReady = api.playerReady.on(() => {
    applyVolumes();
    afterChannelState();
  });
  return {
    state,
    applyChannelState,
    detach: () => {
      attached = false;
      offLoad();
      offReady();
    },
  };
}
