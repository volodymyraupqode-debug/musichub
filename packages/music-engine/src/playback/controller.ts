// The PlaybackController (MUSIC_ENGINE.md §5; ADR-0002 A30–A32). It coordinates loading and
// playback over the existing pieces and adds none of its own: `renderScoreOf` and `playbackScoreOf`
// build the two Scores from one validation per load (`render/validated.ts`, S3 audit O2), an injected `ScoreRenderer` renders the Render Score, the `midiLoad` hook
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
// Audio start (MUSIC_ENGINE.md §5 *Audio start*): the transport state is the clock's; `audio`
// says whether the latest Play produces audio. alphaTab 1.9.0's public API exposes neither its
// AudioContext nor the result of its `resume()` (a rejection is only logged, a promise that never
// settles is not noticed), so the evidence is its audio positions, which arrive only while samples
// are played. Each accepted Play is an attempt with a number; a timer or event of an older attempt
// changes nothing. No retry is made on the user's behalf.
//
// Channel settings (owner decision 2): alphaTab keeps channel mute and solo across MIDI loads and
// `resetChannelStates` also clears transposition pitches. After every MIDI load, and on every mix
// change, the controller resets the channel states, lets the hook re-apply the Playback pitches and
// volumes, then sets mute, solo and volume of every channel in use.
import * as alphaTab from '@coderline/alphatab';
import type {
  MhdDocument,
  PlaybackClock,
  PlaybackClockReading,
  Unsubscribe,
} from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { invalidRenderResult, renderScoreOf } from '../render/to-alphatab.js';
import { validateForConversion } from '../render/validated.js';
import { AudioAnchoredClock, type TimeSource } from './clock.js';
import { driveClock, type ClockDriver, type ClockDriverTarget } from './clock-driver.js';
import type {
  PlaybackAudioState,
  PlaybackAudioStatus,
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
import { playbackScoreOf } from './to-playback-score.js';
import type { PlaybackBuild } from './types.js';

/**
 * No audio within this long after Play: `stalled` with `audio-not-started` (MUSIC_ENGINE.md §5
 * *Audio start*). Seen in Playwright: first positions after 0.4–1.6 s (Chromium, WebKit, Firefox
 * with a PulseAudio null sink); a browser without an audio output never sends one.
 */
export const AUDIO_START_TIMEOUT_MS = 5000;
/** While running, no audio position for this long: `stalled` with `audio-interrupted`. */
export const AUDIO_STALL_MS = 2000;
/** How often a running attempt checks for positions (page time). */
export const AUDIO_CHECK_INTERVAL_MS = 500;

/** Runs `callback` after `ms` once; returns a function that cancels it (idempotent). */
export type Schedule = (callback: () => void, ms: number) => () => void;

const defaultSchedule: Schedule = (callback, ms) => {
  const handle = setTimeout(callback, ms);
  return () => clearTimeout(handle);
};

/** Playback speed range of the controller (MUSIC_ENGINE.md §5). */
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 2;

type ChannelPlayer = NonNullable<HookTarget['player']> &
  Pick<
    alphaTab.synth.IAlphaSynth,
    | 'setChannelMute'
    | 'setChannelSolo'
    | 'resetChannelStates'
    | 'soundFontLoadFailed'
    | 'midiLoadFailed'
  >;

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
  /** Timers of the audio-start checks (tests inject a deterministic one). */
  schedule?: Schedule;
}): PlaybackController {
  const { api, renderer, time } = options;
  const schedule = options.schedule ?? defaultSchedule;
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
  let offAudioPosition: Unsubscribe = () => {};
  const loadIsCurrent = () => received === requested;
  const replaceClock = (drive: boolean) => {
    driver?.detach();
    driver = undefined;
    offAudioPosition();
    offAudioPosition = () => {};
    clockOff();
    clock = new AudioAnchoredClock({ time });
    clockOff = clock.onSeek(emitSeek);
    if (drive) {
      driver = driveClock(api, clock, { accept: loadIsCurrent });
      // After the driver, so the clock has taken the position when the check reads it.
      offAudioPosition = api.playerPositionChanged.on(onAudioPosition);
    }
  };

  // Audio start (see the header). `awaitingPlay`: the attempt has seen neither alphaTab's Playing
  // state nor an audio position yet, so a Pause or Stop state still on its way from before this
  // Play does not end it.
  let audio: PlaybackAudioStatus = { state: 'idle', attempt: 0, diagnostic: null };
  const audioListeners = new Set<(status: PlaybackAudioStatus) => void>();
  let cancelAudioTimer: (() => void) | undefined;
  let lastAudioAt = 0;
  let awaitingPlay = false;
  const setAudio = (
    state: PlaybackAudioState,
    diagnostic: Diagnostic | null = null,
    attempt = audio.attempt,
  ) => {
    if (
      state === audio.state &&
      attempt === audio.attempt &&
      diagnostic?.code === audio.diagnostic?.code
    ) {
      return;
    }
    audio = { state, attempt, diagnostic };
    for (const listener of [...audioListeners]) listener(audio);
  };
  const clearAudioTimer = () => {
    cancelAudioTimer?.();
    cancelAudioTimer = undefined;
  };
  const playbackDiagnostic = (
    code: 'audio-not-started' | 'audio-interrupted' | 'player-failed',
    feature: string,
    detail: string,
  ): Diagnostic => ({ code, severity: 'error', aspect: 'playback', feature, mhdIds: [], detail });
  const NOT_STARTED = () =>
    playbackDiagnostic(
      'audio-not-started',
      'player.audio',
      `No audio was rendered within ${AUDIO_START_TIMEOUT_MS / 1000} s after Play. The browser may not be allowed to play sound on this page, or it has no usable audio output; the two cannot be told apart.`,
    );
  const INTERRUPTED = () =>
    playbackDiagnostic(
      'audio-interrupted',
      'player.audio',
      `Audio stopped being rendered during playback (no audio for ${AUDIO_STALL_MS / 1000} s).`,
    );
  const endAttempt = () => {
    clearAudioTimer();
    awaitingPlay = false;
    setAudio('idle');
  };
  const watchProgress = (attempt: number) => {
    clearAudioTimer();
    const check = () => {
      cancelAudioTimer = undefined;
      if (disposed || audio.attempt !== attempt || audio.state !== 'running') return;
      if (time() - lastAudioAt >= AUDIO_STALL_MS) {
        setAudio('stalled', INTERRUPTED(), attempt);
        return;
      }
      cancelAudioTimer = schedule(check, AUDIO_CHECK_INTERVAL_MS);
    };
    cancelAudioTimer = schedule(check, AUDIO_CHECK_INTERVAL_MS);
  };
  const startAttempt = (): number => {
    clearAudioTimer();
    const attempt = audio.attempt + 1;
    awaitingPlay = true;
    setAudio('starting', null, attempt);
    cancelAudioTimer = schedule(() => {
      cancelAudioTimer = undefined;
      if (disposed || audio.attempt !== attempt || audio.state !== 'starting') return;
      setAudio('stalled', NOT_STARTED(), attempt);
    }, AUDIO_START_TIMEOUT_MS);
    return attempt;
  };
  function onAudioPosition() {
    if (disposed || !loadIsCurrent()) return;
    if (audio.state !== 'starting' && audio.state !== 'running' && audio.state !== 'stalled')
      return;
    if (clock.now().state !== 'playing') return; // a seek, or not yet the first audio position
    lastAudioAt = time();
    awaitingPlay = false;
    if (audio.state !== 'running') {
      setAudio('running', null);
      watchProgress(audio.attempt);
    }
  }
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

  const fail = (
    reason: 'render-failed' | 'playback-failed' | 'player-failed',
    detail: string,
    failure: Diagnostic[] = [],
  ) => {
    failed = true;
    pending?.finish({ ok: false, reason, detail, diagnostics: failure, issues: [] });
  };
  // alphaTab cannot prepare the player: its SoundFont (loaded once, when the API is created) or the
  // MIDI of this load. A SoundFont failure lasts for the life of the API: every later load fails
  // at once with the same diagnostic.
  let playerFailure: Diagnostic | null = null;
  const playerFailed = (what: 'soundFont' | 'midi') => {
    const failure = playbackDiagnostic(
      'player-failed',
      `player.${what}`,
      what === 'soundFont'
        ? "The player's sound bank (SoundFont) could not be loaded; playback is not possible until the page is reloaded."
        : 'The player could not load the MIDI of this score.',
    );
    if (what === 'soundFont') playerFailure = failure;
    if (pending) fail('player-failed', failure.detail, [failure]);
  };
  const offSoundFontFailed = api.player?.soundFontLoadFailed.on(() => playerFailed('soundFont'));
  // alphaTab answers a MIDI load with `midiLoaded` or, when it fails, with `midiLoadFailed`
  // instead: both count as the answer, or every later load would wait for it. (An exception after
  // `midiLoaded` sends both; the answer is never counted past the requests.)
  const offMidiFailed = api.player?.midiLoadFailed.on(() => {
    if (received < requested) received++;
    playerFailed('midi');
  });
  // The transport: alphaTab's Playing confirms the attempt; a later Pause or Stop (also the end of
  // the score) ends it.
  const offTransport = api.playerStateChanged.on((e) => {
    if (disposed || !loadIsCurrent() || audio.state === 'idle') return;
    if (e.state === alphaTab.synth.PlayerState.Playing) {
      awaitingPlay = false;
      return;
    }
    if (!awaitingPlay) endAttempt();
  });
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
    endAttempt(); // alphaTab stops the player for every MIDI load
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
    get audio() {
      return audio;
    },
    onAudioChange(listener) {
      const entry = (status: PlaybackAudioStatus) => listener(status);
      audioListeners.add(entry);
      return () => {
        audioListeners.delete(entry);
      };
    },
    load(document) {
      if (disposed) {
        return Promise.resolve({ ok: false, reason: 'disposed', diagnostics: [], issues: [] });
      }
      // One validation per load (S3 audit O2): both Scores are built from the same validated copy,
      // owned by this call only. A later load validates its input again.
      const checked = validateForConversion(document);
      const render = checked.ok
        ? renderScoreOf(checked.validated)
        : invalidRenderResult(checked.issues);
      if (!render.ok || !checked.ok) {
        return Promise.resolve({
          ok: false,
          reason: 'invalid-document',
          diagnostics: render.diagnostics,
          issues: render.issues,
        });
      }
      const playback = playbackScoreOf(checked.validated);
      if (!playback.ok) {
        return Promise.resolve({
          ok: false,
          reason: 'invalid-document',
          diagnostics: playback.diagnostics,
          issues: playback.issues,
        });
      }
      if (playerFailure) {
        return Promise.resolve({
          ok: false,
          reason: 'player-failed',
          detail: playerFailure.detail,
          diagnostics: [playerFailure],
          issues: [],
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
      // No second attempt while audio starts or runs; a stalled attempt is started again (alphaTab
      // then asks its AudioContext to resume once more).
      if (audio.state === 'starting' || audio.state === 'running') return true;
      const attempt = startAttempt();
      if (api.play() === true) return true;
      clearAudioTimer();
      awaitingPlay = false;
      setAudio(
        'failed',
        playbackDiagnostic('player-failed', 'player.play', 'The player refused to start.'),
        attempt,
      );
      return false;
    },
    pause() {
      if (disposed) return;
      endAttempt();
      api.pause();
    },
    stop() {
      if (disposed) return;
      endAttempt();
      api.stop();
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
      endAttempt();
      audioListeners.clear();
      disposed = true;
      hook.detach();
      offMidiLoad();
      offMidiLoaded();
      offReady();
      offTransport();
      offSoundFontFailed?.();
      offMidiFailed?.();
      replaceClock(false); // a stopped clock at 0; nothing drives it
      seekListeners.clear();
      builds = new WeakMap();
      current = undefined;
      mix = undefined;
    },
  };
}
