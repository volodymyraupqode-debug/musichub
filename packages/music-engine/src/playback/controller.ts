// The PlaybackController (MUSIC_ENGINE.md §5; ADR-0002 A30–A32). It coordinates loading and
// playback over the existing pieces and adds none of its own: `toAlphaTab` and `toPlaybackScore`
// build the two Scores, an injected `ScoreRenderer` renders the Render Score, the `midiLoad` hook
// replaces alphaTab's MIDI with the Playback MIDI, the clock driver feeds an `AudioAnchoredClock`,
// and `resolveMix` turns the document mix and session overrides into channel settings.
//
// alphaTab 1.9.0 event order per MIDI load (verified in its source): `renderScore` → `midiLoad`
// (synchronous; the hook rewrites the MIDI) → `player.loadMidiFile`, which stops the player
// (state and seek events) → `midiLoaded` → `readyForPlayback` when the soundfont is loaded too
// (alphaTab sets Render volumes, then the hook restores the Playback ones) → the Render Score's
// transposition pitches → the hook's microtask restores the Playback pitches and volumes. In a
// browser the player events come later, from the worker or audio worklet, in that order.
//
// Load accounting: every `midiLoad` is answered by one `midiLoaded`. Player events that arrive
// while a later load's `midiLoaded` is still outstanding belong to an earlier MIDI or to the stop
// of the new load: the clock driver of the new load refuses them, and each load gets a fresh
// clock (a load is a seek to 0), so no state of an old score reaches the new one.
//
// Channel settings (owner decision 2): alphaTab keeps channel mute and solo across MIDI loads and
// `resetChannelStates` also clears transposition pitches. After every MIDI load, and on every mix
// change, the controller resets the channel states, lets the hook re-apply the Playback pitches and
// volumes, then sets mute, solo and volume of every channel in use.
import type * as alphaTab from '@coderline/alphatab';
import type {
  MhdDocument,
  PlaybackClock,
  PlaybackClockReading,
  Unsubscribe,
} from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { AudioAnchoredClock, type TimeSource } from './clock.js';
import { driveClock, type ClockDriver, type ClockDriverTarget } from './clock-driver.js';
import type {
  PlaybackController,
  PlaybackLoadResult,
  PlaybackLoadStatus,
  ScoreRenderer,
  TrackMixResult,
  TrackMixState,
} from './controller-types.js';
import { attachPlaybackScore, channelSharers, type HookTarget } from './hook.js';
import { resolveMix, type ResolvedMix, type TrackMixOverride } from './mix.js';
import { renderScoreHandle } from './renderer.js';
import { toPlaybackScore } from './to-playback-score.js';
import type { PlaybackBuild } from './types.js';

/** Playback speed range of the controller (MUSIC_ENGINE.md §5). */
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 2;

type ChannelPlayer = NonNullable<HookTarget['player']> &
  Pick<alphaTab.synth.IAlphaSynth, 'setChannelMute' | 'setChannelSolo' | 'resetChannelStates'>;

/** The part of `AlphaTabApi` the controller uses (structural, so tests can drive it). */
export type ControllerTarget = Omit<HookTarget, 'player'> &
  ClockDriverTarget & {
    readonly player: ChannelPlayer | null;
    readonly isReadyForPlayback: boolean;
    tickPosition: number;
    playbackSpeed: number;
    play(): boolean | undefined;
    pause(): void;
    stop(): void;
  };

type LoadEntry = { doc: MhdDocument; score: alphaTab.model.Score; playback: PlaybackBuild };
type Pending = { entry: LoadEntry; finish: (result: PlaybackLoadResult) => void };

export function createPlaybackController(options: {
  api: ControllerTarget;
  renderer: ScoreRenderer;
  time: TimeSource;
}): PlaybackController {
  const { api, renderer, time } = options;
  let disposed = false;
  let failed = false;
  let builds = new WeakMap<alphaTab.model.Score, LoadEntry>();
  let current: LoadEntry | undefined;
  let pending: Pending | undefined;
  let midiOk = false;
  let requested = 0;
  let received = 0;
  let lastRewritten = 0;
  let documentId: string | undefined;
  let speed = 1;
  const overrides = new Map<string, TrackMixOverride>();
  let mix: ResolvedMix | undefined;

  // The clock: a fresh AudioAnchoredClock per MIDI load behind one stable PlaybackClock.
  const seekListeners = new Set<(ms: number) => void>();
  const emitSeek = (ms: number) => {
    for (const listener of [...seekListeners]) listener(ms);
  };
  let clock = new AudioAnchoredClock({ time });
  let clockOff: Unsubscribe = clock.onSeek(emitSeek);
  let driver: ClockDriver | undefined;
  const loadIsCurrent = () => received === requested;
  const replaceClock = (drive: boolean) => {
    driver?.detach();
    driver = undefined;
    clockOff();
    clock = new AudioAnchoredClock({ time });
    clockOff = clock.onSeek(emitSeek);
    if (drive) driver = driveClock(api, clock, { accept: loadIsCurrent });
  };
  const publicClock: PlaybackClock = {
    now: (): PlaybackClockReading => clock.now(),
    onSeek: (listener) => {
      const entry = (ms: number) => listener(ms);
      seekListeners.add(entry);
      return () => {
        seekListeners.delete(entry);
      };
    },
  };

  const recomputeMix = () => {
    if (!current) {
      mix = undefined;
      return;
    }
    const build = current.playback;
    mix = resolveMix(current.doc, build.channels, overrides, (trackId) => {
      const track = build.idMap.get<alphaTab.model.Track>(trackId);
      return track ? track.playbackInfo.volume / 16 : 0;
    });
  };
  const applyChannels = () => {
    const player = api.player;
    if (disposed || !player) return;
    player.resetChannelStates();
    if (!current || !midiOk || !mix) return;
    hook.applyChannelState(); // pitches (cleared by the reset) and Playback volumes
    for (const channel of mix.channels) {
      player.setChannelMute(channel.channel, channel.mute);
      player.setChannelSolo(channel.channel, channel.solo);
      player.setChannelVolume(channel.channel, channel.volume);
    }
  };

  const hook = attachPlaybackScore(api, (score) => builds.get(score)?.playback, {
    afterChannelState: applyChannels,
  });
  const ready = () =>
    !disposed &&
    !failed &&
    current !== undefined &&
    midiOk &&
    loadIsCurrent() &&
    api.isReadyForPlayback;

  const fail = (reason: 'render-failed' | 'playback-failed', detail: string) => {
    failed = true;
    pending?.finish({ ok: false, reason, detail, diagnostics: [], issues: [] });
  };
  const finishIfReady = () => {
    if (!pending || !loadIsCurrent() || current !== pending.entry) return;
    if (!midiOk) {
      fail('playback-failed', hook.state.failures.at(-1) ?? 'The Playback MIDI could not be built');
      return;
    }
    if (!api.isReadyForPlayback) return;
    failed = false;
    pending.finish({ ok: true, documentId: current.doc.id, diagnostics: [...diagnostics()] });
  };

  // Registered after the hook's listeners (the hook rewrites first) and before any clock driver.
  const offMidiLoad = api.midiLoad.on(() => {
    requested++;
    midiOk = hook.state.rewritten > lastRewritten;
    lastRewritten = hook.state.rewritten;
    const entry = api.score ? builds.get(api.score) : undefined;
    replaceClock(true);
    emitSeek(0);
    if (!entry) {
      // MIDI of a Score the controller did not build: the hook emptied it (fail closed).
      current = undefined;
      midiOk = false;
      mix = undefined;
      if (pending)
        fail('playback-failed', 'alphaTab loaded MIDI for a Score this load did not build');
      return;
    }
    // Owner decision 2: settings follow the MHD document id.
    if (entry.doc.id !== documentId) {
      overrides.clear();
      speed = 1;
    } else {
      const ids = new Set(entry.doc.tracks.map((track) => track.id));
      for (const id of [...overrides.keys()]) if (!ids.has(id)) overrides.delete(id);
    }
    documentId = entry.doc.id;
    current = entry;
    recomputeMix();
  });
  const offMidiLoaded = api.midiLoaded.on(() => {
    received++;
    if (!loadIsCurrent()) return;
    if (current && api.playbackSpeed !== speed) api.playbackSpeed = speed;
    applyChannels();
    finishIfReady();
  });
  // After the hook's `playerReady` listener, which already re-applied the channels.
  const offReady = api.playerReady.on(finishIfReady);

  function diagnostics(): Diagnostic[] {
    return current ? [...current.playback.diagnostics, ...(mix?.diagnostics ?? [])] : [];
  }

  const scopeOf = (trackId: string): TrackMixResult & { ids: string[] } => {
    if (disposed || !current || !current.doc.tracks.some((track) => track.id === trackId)) {
      return { status: 'unknown', affectedTrackIds: [], ids: [] };
    }
    const sharers = channelSharers(current.playback, trackId);
    return sharers.length === 0
      ? { status: 'excluded', affectedTrackIds: [], ids: [trackId] }
      : { status: 'applied', affectedTrackIds: sharers, ids: sharers };
  };
  const publicResult = (scope: TrackMixResult & { ids: string[] }): TrackMixResult =>
    scope.status === 'applied'
      ? { status: 'applied', affectedTrackIds: scope.affectedTrackIds }
      : { status: scope.status, affectedTrackIds: [] };

  return {
    clock: publicClock,
    get status(): PlaybackLoadStatus {
      if (disposed) return 'disposed';
      if (pending) return 'loading';
      if (failed) return 'failed';
      if (!current) return 'empty';
      if (!midiOk) return 'failed';
      return loadIsCurrent() && api.isReadyForPlayback ? 'ready' : 'loading';
    },
    get diagnostics() {
      return diagnostics();
    },
    get speed() {
      return speed;
    },
    load(document) {
      if (disposed) {
        return Promise.resolve({ ok: false, reason: 'disposed', diagnostics: [], issues: [] });
      }
      const render = toAlphaTab(document);
      if (!render.ok) {
        return Promise.resolve({
          ok: false,
          reason: 'invalid-document',
          diagnostics: render.diagnostics,
          issues: render.issues,
        });
      }
      const playback = toPlaybackScore(document);
      if (!playback.ok) {
        return Promise.resolve({
          ok: false,
          reason: 'invalid-document',
          diagnostics: playback.diagnostics,
          issues: playback.issues,
        });
      }
      pending?.finish({ ok: false, reason: 'superseded', diagnostics: [], issues: [] });
      const entry: LoadEntry = { doc: document, score: render.score, playback };
      // Only the loaded and the newest Render Score have a build; older ones fail closed.
      builds = new WeakMap(current ? [[current.score, current]] : []);
      builds.set(render.score, entry);
      return new Promise<PlaybackLoadResult>((resolve) => {
        const self: Pending = {
          entry,
          finish: (result) => {
            if (pending === self) pending = undefined;
            resolve(result);
          },
        };
        pending = self;
        const renderFailed = (error: unknown) => {
          if (pending !== self) return;
          fail(
            'render-failed',
            `The renderer failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        };
        try {
          const rendering: unknown = renderer.render({
            documentId: document.id,
            document,
            score: renderScoreHandle(render.score),
          });
          if (rendering instanceof Promise) rendering.catch(renderFailed);
        } catch (error) {
          renderFailed(error);
        }
      });
    },
    play() {
      if (!ready()) return false;
      return api.play() === true;
    },
    pause() {
      if (!disposed) api.pause();
    },
    stop() {
      if (!disposed) api.stop();
    },
    seek(tick) {
      if (!ready() || !Number.isFinite(tick) || tick < 0) return false;
      api.tickPosition = tick;
      return true;
    },
    setSpeed(value) {
      if (!Number.isFinite(value) || value < MIN_SPEED || value > MAX_SPEED) {
        throw new RangeError(`Playback speed ${value} is outside ${MIN_SPEED}–${MAX_SPEED}`);
      }
      if (disposed) return;
      speed = value;
      if (current) api.playbackSpeed = value;
    },
    setTrackMix(trackId, change) {
      if (change.volume !== undefined && !(change.volume >= 0 && change.volume <= 1)) {
        throw new RangeError(`Track volume ${change.volume} is outside 0–1`);
      }
      const scope = scopeOf(trackId);
      if (scope.status === 'unknown') return publicResult(scope);
      for (const id of scope.ids) overrides.set(id, { ...overrides.get(id), ...change });
      recomputeMix();
      if (scope.status === 'applied') applyChannels();
      return publicResult(scope);
    },
    clearTrackMix(trackId) {
      const scope = scopeOf(trackId);
      if (scope.status === 'unknown') return publicResult(scope);
      for (const id of scope.ids) overrides.delete(id);
      recomputeMix();
      if (scope.status === 'applied') applyChannels();
      return publicResult(scope);
    },
    trackMix(trackId): TrackMixState | undefined {
      const effective = mix?.tracks.get(trackId);
      if (!effective || !current) return undefined;
      return {
        trackId,
        mute: effective.mute,
        solo: effective.solo,
        volume: effective.volume,
        playable: effective.channels !== null,
        channelSharers: channelSharers(current.playback, trackId),
      };
    },
    dispose() {
      if (disposed) return;
      pending?.finish({ ok: false, reason: 'disposed', diagnostics: [], issues: [] });
      disposed = true;
      hook.detach();
      offMidiLoad();
      offMidiLoaded();
      offReady();
      replaceClock(false); // a stopped clock at 0; nothing drives it
      seekListeners.clear();
      builds = new WeakMap();
      current = undefined;
      mix = undefined;
    },
  };
}
