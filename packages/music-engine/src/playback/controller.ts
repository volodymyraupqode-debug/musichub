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
// Lazy Playback MIDI (ADR-0008, accepted 2026-12-10): a load builds both Scores and renders, but the
// `midiLoad` hook defers the Playback MIDI: the player gets the Render MIDI silenced (the tempo map
// and the end, no channel event), so `ready` means "rendered, the player has this document's time
// line, Play can be accepted"; seeking, the clock's score end and the channel settings work as
// before. The first Play prepares the Playback MIDI through a lazy slot (`lazy-slot.ts`): it yields
// once, calls alphaTab's public `loadMidiForScore()` (the same MIDI load `renderScore` runs, so
// alphaTab's own MIDI path stays the only one), lets the hook build the Playback MIDI in that load,
// waits for the player's answer, restores the position and then starts the player. Concurrent Plays
// share the preparation; a later Play reuses it until the next MIDI load. Every MIDI load the
// controller did not request for Play (a new document, an edit, alphaTab's own reload) invalidates
// it: a preparation then resolves stale and never starts the player. A failed preparation (the
// Playback MIDI cannot be built, or the player cannot load it) fails that Play only (`audio`
// `failed`, `playback-failed` or `player-failed`); the document stays loaded and a later Play tries
// again.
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
import {
  driveClock,
  type ClockDriver,
  type ClockDriverTarget,
  type DriverEvent,
} from './clock-driver.js';
import type {
  LoopResult,
  PlaybackAudioState,
  PlaybackAudioStatus,
  PlaybackController,
  PlaybackLoop,
  PlaybackLoadResult,
  PlaybackLoadStatus,
  ScoreRenderer,
  TrackMixResult,
  TrackMixState,
} from './controller-types.js';
import { attachPlaybackScore, channelSharers, type HookTarget } from './hook.js';
import { createLazySlot } from './lazy-slot.js';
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
    /** Player time in ms at the playback speed (MUSIC_ENGINE.md §2.5). */
    timePosition: number;
    /** alphaTab's player options (MUSIC_ENGINE.md §2.5; Studio view mode). */
    masterVolume: number;
    metronomeVolume: number;
    countInVolume: number;
    isLooping: boolean;
    playbackRange: alphaTab.synth.PlaybackRange | null;
    playbackSpeed: number;
    play(): boolean | undefined;
    pause(): void;
    stop(): void;
    /**
     * alphaTab's public MIDI load for the rendered Score (since 1.6.0; MUSIC_ENGINE.md §2): the
     * same load `renderScore` runs for a new Score (Render MIDI → `midiLoad` → player).
     */
    loadMidiForScore(): void;
  };

type LoadEntry = {
  doc: MhdDocument;
  score: alphaTab.model.Score;
  playback: PlaybackBuild;
  /**
   * The renderer has drawn this Score (render readiness, D-3): set when `render` returned
   * without a promise, or when its promise resolved. The player's readiness is separate.
   */
  rendered: boolean;
};
type Pending = { entry: LoadEntry; finish: (result: PlaybackLoadResult) => void };

/** Why a first-Play preparation did not load the Playback MIDI (ADR-0008). */
class PreparationFailure extends Error {
  constructor(
    readonly kind: 'playback' | 'player' | 'superseded',
    message: string,
  ) {
    super(message);
  }
}

/**
 * A player position to restore after the first Play's MIDI load: a tick the controller asked for
 * (not yet confirmed by the player), or the clock's score time (ms at speed 1). alphaTab reports a
 * tick back through milliseconds (tick → ms → tick can move it by a tick or two), so a confirmed
 * position is restored by time, which round-trips exactly.
 */
type Restore = { tick: number } | { ms: number };

/** The controller's own MIDI load for the first Play of a document (ADR-0008). */
type Preparation = {
  readonly entry: LoadEntry;
  /** The MIDI load (request number) it is answered by; set in `midiLoad`. */
  index?: number;
  /** The hook built the Playback MIDI in that load. */
  generated: boolean;
  /** Where the player continues: the position before the load, or a seek or Stop made meanwhile. */
  restore: Restore;
  /** That position in ticks (the clock's), to decide whether it lies inside an active loop. */
  atTick: number;
  readonly resolve: (index: number) => void;
  readonly reject: (failure: PreparationFailure) => void;
  done: boolean;
};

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
  let lastDeferred = 0;
  let documentId: string | undefined;
  let speed = 1;
  // Session options (Studio view mode): kept across documents; applied to alphaTab at once and after
  // every MIDI load. The loop belongs to the loaded document and ends with it.
  let masterVolume = 1;
  let metronome = false;
  let countIn = false;
  let loop: PlaybackLoop | null = null;
  /** The score's end in API ticks, from the player's latest `midiLoaded` (null before one). */
  let scoreEndTick: number | null = null;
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
  // Lazy Playback MIDI (see the header). `wantPlayback` is true only inside the controller's own
  // `loadMidiForScore()` call: every other MIDI load is deferred by the hook.
  let wantPlayback = false;
  let preparing: Preparation | undefined;
  let cancelBegin: (() => void) | undefined;
  /** alphaTab seeks to 0 right after `midiLoaded`; after a preparation that seek is not the user's. */
  let skipSeek = 0;
  /** A position the controller asked for (seek, Stop) that the player has not confirmed yet. */
  let pendingPosition: Restore | undefined;
  /** Every MIDI load is answered, or the only outstanding one is this document's preparation. */
  const settled = () =>
    loadIsCurrent() ||
    (preparing?.index !== undefined && preparing.index === requested && received === requested - 1);
  const acceptEvent = (event: DriverEvent) => {
    if (!loadIsCurrent()) return false;
    if (event.kind === 'position' && event.isSeek) {
      if (skipSeek > 0) {
        skipSeek--;
        return false;
      }
      pendingPosition = undefined;
    }
    return true;
  };
  const replaceClock = (drive: boolean) => {
    driver?.detach();
    driver = undefined;
    offAudioPosition();
    offAudioPosition = () => {};
    clockOff();
    clock = new AudioAnchoredClock({ time });
    clockOff = clock.onSeek(emitSeek);
    if (drive) {
      driver = driveClock(api, clock, { accept: acceptEvent });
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
    code: 'audio-not-started' | 'audio-interrupted' | 'player-failed' | 'playback-failed',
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
  /** A new attempt, `starting`; the start deadline runs from when the player is asked to play. */
  const beginAttempt = (): number => {
    clearAudioTimer();
    const attempt = audio.attempt + 1;
    awaitingPlay = true;
    setAudio('starting', null, attempt);
    return attempt;
  };
  const armStartDeadline = (attempt: number) => {
    clearAudioTimer();
    // With count-in, alphaTab plays one bar of clicks before the score (and its first audio
    // position): the deadline waits that long too (the longest bar at the slowest tempo).
    const allowance = countIn && current ? countInAllowanceMs(current.doc) / speed : 0;
    cancelAudioTimer = schedule(() => {
      cancelAudioTimer = undefined;
      if (disposed || audio.attempt !== attempt || audio.state !== 'starting') return;
      setAudio('stalled', NOT_STARTED(), attempt);
    }, AUDIO_START_TIMEOUT_MS + allowance);
  };
  /** Asks alphaTab to play for `attempt` (its Playback MIDI is loaded). */
  const startPlayer = (attempt: number): boolean => {
    armStartDeadline(attempt);
    if (api.play() === true) return true;
    clearAudioTimer();
    awaitingPlay = false;
    setAudio(
      'failed',
      playbackDiagnostic('player-failed', 'player.play', 'The player refused to start.'),
      attempt,
    );
    return false;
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
    deferred: () => !wantPlayback,
  });
  // Not while a load is pending: the renderer may not have handed the new Score to alphaTab yet
  // (the browser renderer waits until alphaTab can render, D-3), so the player still has the
  // previous document; Play, seek and the loop must not act on it.
  const ready = () =>
    !disposed &&
    pending === undefined &&
    !failed &&
    current !== undefined &&
    current.rendered &&
    midiOk &&
    settled() &&
    api.isReadyForPlayback;

  /** Master volume, metronome and count-in on alphaTab's player (kept by it across loads too). */
  const applyOptions = () => {
    if (disposed) return;
    api.masterVolume = masterVolume;
    api.metronomeVolume = metronome ? 1 : 0;
    api.countInVolume = countIn ? 1 : 0;
  };
  /**
   * The loop on alphaTab's player: a playback range (API ticks; alphaTab moves the player to its
   * start) with looping on, or neither. A MIDI load replaces the player's range, so it is set again
   * after the first Play's load.
   */
  const applyLoop = () => {
    if (disposed) return;
    if (loop?.enabled) {
      const range = new alphaTab.synth.PlaybackRange();
      range.startTick = loop.startTick;
      range.endTick = loop.endTick;
      api.playbackRange = range;
      api.isLooping = true;
    } else {
      api.isLooping = false;
      if (api.playbackRange) api.playbackRange = null;
    }
  };

  // --- First-Play preparation (ADR-0008) --------------------------------------------------------
  /** The player answered the preparation's MIDI load: restore the position, then settle. */
  const answer = (prep: Preparation, playerLoaded: boolean) => {
    if (preparing === prep) preparing = undefined;
    // A microtask: after the rest of alphaTab's load (its seek to 0 follows `midiLoaded` in the
    // same call in Node, in a later message in a browser) and after the hook's channel microtask.
    void Promise.resolve().then(() => {
      if (prep.done) return;
      if (disposed || current !== prep.entry || !loadIsCurrent()) {
        settle(prep, new PreparationFailure('superseded', 'A later MIDI load replaced it'));
        return;
      }
      // An active loop is set on the new MIDI (alphaTab moves the player to its start); the
      // position before Play is restored only when it lies inside the loop.
      const active = loop?.enabled ? loop : null;
      if (active) applyLoop();
      if (!active || (prep.atTick >= active.startTick && prep.atTick < active.endTick)) {
        pendingPosition = prep.restore;
        if ('tick' in prep.restore) api.tickPosition = prep.restore.tick;
        else api.timePosition = prep.restore.ms / speed;
      }
      if (!playerLoaded) {
        settle(
          prep,
          new PreparationFailure('player', 'The player could not load the Playback MIDI'),
        );
      } else if (!prep.generated) {
        settle(
          prep,
          new PreparationFailure(
            'playback',
            hook.state.failures.at(-1) ?? 'The Playback MIDI could not be built',
          ),
        );
      } else {
        settle(prep);
      }
    });
  };
  const settle = (prep: Preparation, failure?: PreparationFailure) => {
    if (prep.done) return;
    prep.done = true;
    if (preparing === prep) preparing = undefined;
    if (failure) prep.reject(failure);
    else prep.resolve(prep.index ?? requested);
  };
  /** Ends a preparation that can no longer load this document's Playback MIDI. */
  const abortPreparation = (reason: string) => {
    cancelBegin?.();
    cancelBegin = undefined;
    if (preparing) settle(preparing, new PreparationFailure('superseded', reason));
  };
  const slot = createLazySlot<number>({
    generate: (_revision, signal) =>
      new Promise<number>((resolve, reject) => {
        // Yield once: `play()` returns and `starting` can be shown before the main thread builds
        // the Playback MIDI (≈ 0.2 s on 300 bars × 8 tracks in Node, ADR-0008).
        const begin = () => {
          cancelBegin = undefined;
          const entry = current;
          if (disposed || signal.stale || !entry || !settled()) {
            reject(new PreparationFailure('superseded', 'The document changed before Play'));
            return;
          }
          const prep: Preparation = {
            entry,
            generated: false,
            restore: pendingPosition ?? { ms: clock.now().ms },
            atTick:
              pendingPosition && 'tick' in pendingPosition
                ? pendingPosition.tick
                : clock.now().tick,
            resolve,
            reject,
            done: false,
          };
          preparing = prep;
          wantPlayback = true;
          try {
            api.loadMidiForScore();
          } catch (error) {
            settle(
              prep,
              new PreparationFailure(
                'playback',
                `alphaTab could not load the MIDI (${error instanceof Error ? error.message : 'unknown error'})`,
              ),
            );
          } finally {
            wantPlayback = false;
          }
          if (prep.index === undefined) {
            settle(prep, new PreparationFailure('playback', 'alphaTab loaded no MIDI'));
          }
          // Otherwise the player's answer (`midiLoaded` or `midiLoadFailed`) settles it, or a later
          // MIDI load or `dispose` does.
        };
        cancelBegin = schedule(begin, 0);
      }),
  });
  const preparationDiagnostic = (error: unknown): Diagnostic =>
    error instanceof PreparationFailure && error.kind === 'player'
      ? playbackDiagnostic(
          'player-failed',
          'player.midi',
          'The player could not load the MIDI of this score.',
        )
      : playbackDiagnostic(
          'playback-failed',
          'playback.midi',
          'The Playback MIDI of this score could not be built. The score stays loaded; Play tries again.',
        );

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
    // The answer to the first Play's own MIDI load: that Play fails, the document stays loaded.
    const prep = preparing;
    if (prep?.index !== undefined && prep.index === received && loadIsCurrent()) {
      answer(prep, false);
      return;
    }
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
    // Render readiness and player readiness are separate (D-3): both are needed.
    if (!api.isReadyForPlayback || !current.rendered) return;
    failed = false;
    pending.finish({ ok: true, documentId: current.doc.id, diagnostics: [...diagnostics()] });
  };

  // Registered after the hook's listeners (the hook rewrites first) and before any clock driver.
  const offMidiLoad = api.midiLoad.on(() => {
    requested++;
    const prep = preparing;
    if (
      wantPlayback &&
      prep &&
      prep.index === undefined &&
      current === prep.entry &&
      api.score === prep.entry.score
    ) {
      // The first Play's own load of this document: the attempt, the clock (the player's seeks
      // before `midiLoaded` are refused by the load accounting) and the settings stay.
      prep.index = requested;
      prep.generated = hook.state.rewritten > lastRewritten;
      lastRewritten = hook.state.rewritten;
      lastDeferred = hook.state.deferred;
      return;
    }
    // Any other MIDI load (a new document, an edit, alphaTab's own reload) replaces the player's
    // MIDI: a prepared Playback MIDI is gone and a running preparation is stale.
    abortPreparation('A later MIDI load replaced the preparation');
    slot.invalidate();
    skipSeek = 0;
    pendingPosition = undefined;
    endAttempt(); // alphaTab stops the player for every MIDI load
    midiOk = hook.state.deferred > lastDeferred || hook.state.rewritten > lastRewritten;
    lastRewritten = hook.state.rewritten;
    lastDeferred = hook.state.deferred;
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
    // A loop belongs to its document load: another Score ends it.
    if (entry !== current) {
      loop = null;
      applyLoop();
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
  const offMidiLoaded = api.midiLoaded.on((e) => {
    received++;
    if (!loadIsCurrent()) return;
    if (Number.isFinite(e.endTick) && e.endTick >= 0) scoreEndTick = e.endTick;
    if (current && api.playbackSpeed !== speed) api.playbackSpeed = speed;
    applyOptions();
    applyChannels();
    const prep = preparing;
    if (prep?.index === received) {
      skipSeek = 1;
      answer(prep, true);
      return;
    }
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
      return settled() && api.isReadyForPlayback && current.rendered ? 'ready' : 'loading';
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
      const entry: LoadEntry = { doc: document, score: render.score, playback, rendered: false };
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
          if (rendering instanceof Promise) {
            rendering.then(() => {
              entry.rendered = true;
              // Drawn after the player answered: the load ends now (otherwise the player's
              // answer ends it, as before; `finishIfReady` waits for that answer).
              if (pending === self) finishIfReady();
            }, renderFailed);
          } else {
            entry.rendered = true;
            finishIfReady(); // the player may have answered during `render`
          }
        } catch (error) {
          renderFailed(error);
        }
      });
    },
    play() {
      if (!ready()) return false;
      // No second attempt while audio starts or runs (also while the first Play prepares the
      // Playback MIDI); a stalled attempt is started again (alphaTab then asks its AudioContext to
      // resume once more).
      if (audio.state === 'starting' || audio.state === 'running') return true;
      if (slot.peek() !== undefined && !preparing) return startPlayer(beginAttempt());
      // The first Play of this document (or after a failed one): prepare the Playback MIDI, then
      // start, unless this attempt ended meanwhile (Pause, Stop, a new document, dispose).
      const attempt = beginAttempt();
      void slot.get().then((result) => {
        if (disposed || audio.attempt !== attempt || audio.state !== 'starting') return;
        if (result.ok) {
          startPlayer(attempt);
          return;
        }
        awaitingPlay = false;
        if (result.reason === 'failed') {
          setAudio('failed', preparationDiagnostic(result.error), attempt);
        } else {
          setAudio('idle', null, attempt);
        }
      });
      return true;
    },
    pause() {
      if (disposed) return;
      endAttempt();
      api.pause();
    },
    stop() {
      if (disposed) return;
      endAttempt();
      pendingPosition = { ms: 0 };
      if (preparing) preparing.restore = pendingPosition;
      api.stop();
    },
    seek(tick) {
      if (!ready() || !Number.isFinite(tick) || tick < 0) return false;
      pendingPosition = { tick };
      // While the first Play loads the Playback MIDI, the player is between files: the seek is
      // where the player continues once it has the file.
      if (preparing) {
        preparing.restore = pendingPosition;
        return true;
      }
      api.tickPosition = tick;
      return true;
    },
    get masterVolume() {
      return masterVolume;
    },
    setMasterVolume(value) {
      if (!Number.isFinite(value) || value < 0 || value > 1) {
        throw new RangeError(`Master volume ${value} is outside 0–1`);
      }
      if (disposed) return;
      masterVolume = value;
      applyOptions();
    },
    get metronome() {
      return metronome;
    },
    setMetronome(on) {
      if (disposed) return;
      metronome = on;
      applyOptions();
    },
    get countIn() {
      return countIn;
    },
    setCountIn(on) {
      if (disposed) return;
      countIn = on;
      applyOptions();
    },
    get loop() {
      return loop ? { ...loop } : null;
    },
    get scoreEndTick() {
      return disposed || !current ? null : scoreEndTick;
    },
    setLoop(next): LoopResult {
      if (disposed || !current || !settled()) return { ok: false, reason: 'not-ready' };
      if (next === null) {
        loop = null;
        applyLoop();
        return { ok: true };
      }
      const { startTick, endTick } = next;
      const end = scoreEndTick ?? Number.POSITIVE_INFINITY;
      if (
        !Number.isInteger(startTick) ||
        !Number.isInteger(endTick) ||
        startTick < 0 ||
        endTick <= startTick ||
        endTick > end
      ) {
        return { ok: false, reason: 'invalid-range' };
      }
      loop = { startTick, endTick, enabled: next.enabled };
      // While the first Play loads the Playback MIDI, the loop is set with it (see `answer`).
      if (!preparing) applyLoop();
      return { ok: true };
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
      abortPreparation('The controller was disposed');
      slot.dispose();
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

/**
 * How long a count-in can last at speed 1: one bar of the longest time signature at the slowest
 * tempo of `doc` (alphaTab's count-in is one bar of the current time signature at the current
 * tempo), plus half a second.
 */
export function countInAllowanceMs(doc: MhdDocument): number {
  let quarters = 4;
  let longest = 0;
  let slowest = Number.POSITIVE_INFINITY;
  for (const bar of doc.masterBars) {
    if (bar.timeSignature) {
      quarters = (bar.timeSignature.numerator * 4) / bar.timeSignature.denominator;
    }
    longest = Math.max(longest, quarters);
    for (const change of bar.tempoChanges ?? []) slowest = Math.min(slowest, change.bpm);
  }
  if (!Number.isFinite(slowest) || slowest <= 0) slowest = 120;
  return (longest * 60_000) / slowest + 500;
}
