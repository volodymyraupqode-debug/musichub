// Public contract of the PlaybackController and its renderer boundary (MUSIC_ENGINE.md §5;
// ADR-0002 A30–A32). No alphaTab type appears here: the Render Score crosses the renderer
// boundary as an opaque handle, and everything else is MHD, `PlaybackClock` or plain data.
import type {
  MhdDocument,
  PlaybackClock,
  Unsubscribe,
  ValidationIssue,
} from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

declare const renderScoreHandle: unique symbol;

/** A Render Score built by music-engine, opaque outside it. Valid for one request only. */
export type RenderScoreHandle = { readonly [renderScoreHandle]: true };

/** What the controller asks a renderer to show. */
export type RenderRequest = {
  /** The MHD document id (the identity the controller's settings follow). */
  readonly documentId: string;
  readonly document: MhdDocument;
  /** The Render Score to render; the player's MIDI is generated from the rendered Score. */
  readonly score: RenderScoreHandle;
};

/**
 * Renders a Render Score (owner decision 1, ADR-0002 A30). The controller never renders itself;
 * the Phase 1 renderer renders every track, and a later render controller can replace it without
 * changing the controller's contract. Throwing or rejecting fails the load (`render-failed`).
 *
 * Render readiness (D-3): a renderer that draws asynchronously returns a promise that resolves
 * once the Score is drawn and rejects when drawing fails. The load is `ready` only when the
 * renderer has drawn the Score and the player is ready; returning nothing means drawn on return.
 */
export interface ScoreRenderer {
  render(request: RenderRequest): void | Promise<void>;
}

/**
 * The controller's load state; the transport state is the clock's (`clock.now().state`).
 * `ready` (ADR-0008): the document is rendered (the renderer's promise resolved, D-3), the player has its time line (the silenced Render
 * MIDI: seeking and the score end work) and Play can be accepted. It does not mean that the
 * Playback MIDI is loaded: the first Play builds and loads it.
 */
export type PlaybackLoadStatus = 'empty' | 'loading' | 'ready' | 'failed' | 'disposed';

export type PlaybackLoadFailure =
  /** `validateDocument` or the Render or Playback Score conversion failed; nothing changed. */
  | 'invalid-document'
  /** The renderer threw or rejected. */
  | 'render-failed'
  /**
   * alphaTab loaded MIDI for a Score this load did not build; the hook emptied it (fail closed).
   * Since ADR-0008 a load never builds the Playback MIDI, so a Playback MIDI that cannot be built
   * fails the Play that needs it (`audio` `failed`, diagnostic `playback-failed`), never the load.
   */
  | 'playback-failed'
  /**
   * The player could not be prepared: alphaTab reported that its SoundFont or the MIDI could not
   * be loaded (the diagnostic `player-failed` says which). A new `load` tries again.
   */
  | 'player-failed'
  /** A later `load` replaced this one before it finished. */
  | 'superseded'
  /** The controller was disposed. */
  | 'disposed';

export type PlaybackLoadResult =
  | { ok: true; documentId: string; diagnostics: Diagnostic[] }
  | {
      ok: false;
      reason: PlaybackLoadFailure;
      detail?: string;
      diagnostics: Diagnostic[];
      issues: ValidationIssue[];
    };

/**
 * Whether the latest Play produces audio (MUSIC_ENGINE.md §5 *Audio start*). The transport state
 * stays the clock's; this says whether audio is actually rendered for it. Evidence is alphaTab's
 * audio positions, which arrive only while samples are played: a suspended or blocked
 * AudioContext and a browser without a usable audio output look the same and are not told apart.
 *
 * - `idle`: no Play since the last load, Pause or Stop, or the score ended.
 * - `starting`: Play was accepted and no audio has been rendered yet (initialising, or audio not
 *   yet available, e.g. a suspended AudioContext).
 * - `running`: audio positions arrive; playback genuinely progresses.
 * - `stalled`: the transport plays but no audio was rendered within the start deadline
 *   (`audio-not-started`), or audio stopped being rendered (`audio-interrupted`). It returns to
 *   `running` by itself when audio arrives.
 * - `failed`: the Play could not start: the Playback MIDI could not be built (`playback-failed`),
 *   the player could not load it (`player-failed`, feature `player.midi`) or refused to start
 *   (`player-failed`, feature `player.play`). The document stays loaded; a later Play tries again.
 *
 * The first Play of a document (ADR-0008) is `starting` while its Playback MIDI is built and
 * loaded; the start deadline runs from when the player is asked to play.
 */
export type PlaybackAudioState = 'idle' | 'starting' | 'running' | 'stalled' | 'failed';

export type PlaybackAudioStatus = {
  readonly state: PlaybackAudioState;
  /** Counts accepted Play requests; a status belongs to one attempt. 0 before the first. */
  readonly attempt: number;
  /** Why the state is `stalled` or `failed`; null otherwise. */
  readonly diagnostic: Diagnostic | null;
};

/** A session override of one track's mix; an absent field keeps its current value. */
export type TrackMixChange = { mute?: boolean; solo?: boolean; volume?: number };

export type TrackMixState = {
  trackId: string;
  /** Effective values: the session override, otherwise the document mix. */
  mute: boolean;
  solo: boolean;
  /** 0–1. */
  volume: number;
  /** False for a track excluded from playback (no MIDI channel). */
  playable: boolean;
  /** MHD ids of every track on the same MIDI channels, this one included (P3, P4). */
  channelSharers: string[];
};

export type TrackMixResult =
  /** Applied to the channel; `affectedTrackIds` are all of its sharers (P3, P4). */
  | { status: 'applied'; affectedTrackIds: string[] }
  /** The track has no playback channel: kept as a session setting, no channel changed. */
  | { status: 'excluded'; affectedTrackIds: [] }
  /** No such track in the loaded document, or nothing is loaded or the controller is disposed. */
  | { status: 'unknown'; affectedTrackIds: [] };

/**
 * An A-B loop (Studio view mode): the player plays from `startTick` to `endTick` (Render Score API
 * ticks, the axis of `seek`) and, while `enabled`, starts again at `startTick`. It belongs to the
 * loaded document: another load ends it. Nothing of it reaches the document or an export.
 */
export type PlaybackLoop = { startTick: number; endTick: number; enabled: boolean };

export type LoopResult =
  | { ok: true }
  /** Nothing is loaded, a load is pending, or the controller is disposed. */
  | { ok: false; reason: 'not-ready' }
  /** Not integers, start not before end, before 0 or past the score's end (`scoreEndTick`). */
  | { ok: false; reason: 'invalid-range' };

/**
 * Plays MHD documents through alphaTab (MUSIC_ENGINE.md §5). Settings follow the MHD document
 * id: reloading the same id keeps the session mix overrides and the speed, another id resets
 * them (owner decision 2, ADR-0002 A31).
 */
export interface PlaybackController {
  /** Score position and transport state; stable across loads (a load is a seek to 0). */
  readonly clock: PlaybackClock;
  readonly status: PlaybackLoadStatus;
  /** Playback policy diagnostics of the loaded document, mix conflicts included. */
  readonly diagnostics: readonly Diagnostic[];
  /** The session playback speed, 0.25–2. */
  readonly speed: number;
  load(document: MhdDocument): Promise<PlaybackLoadResult>;
  /** Whether the latest Play produces audio; read it, or listen with `onAudioChange`. */
  readonly audio: PlaybackAudioStatus;
  /** Called with every change of `audio` (discrete changes, never per frame). */
  onAudioChange(listener: (status: PlaybackAudioStatus) => void): Unsubscribe;
  /**
   * Starts or resumes; false when not ready (loading, failed, empty) or the player refused. While
   * audio is starting or running a further Play does nothing and returns true (no second
   * attempt); while `stalled` it asks the player to start the audio again (a new attempt).
   *
   * The first Play of a loaded document (ADR-0008) returns true at once (accepted, `audio`
   * `starting`) and prepares the Playback MIDI asynchronously: it builds it, loads it into the
   * player, restores the position, then starts the player. Concurrent Plays share the
   * preparation; Pause, Stop, a new document or `dispose` meanwhile cancel the start. A failure
   * ends in `audio` `failed`; the next Play tries again. Later Plays reuse the prepared MIDI and
   * behave as before (synchronous).
   */
  play(): boolean;
  /** alphaTab moves the position back to the start of the current beat on pause. */
  pause(): void;
  stop(): void;
  /**
   * Seeks to a tick of the Render Score's time line; false when not ready or invalid. Before the
   * first Play it seeks the player's silenced MIDI (the cursor and the clock move as before);
   * while the first Play loads the Playback MIDI it sets where the player continues.
   */
  seek(tick: number): boolean;
  /** Throws a RangeError outside 0.25–2. */
  setSpeed(speed: number): void;
  /** Session override for a track and every track sharing its channels (P3, P4). */
  setTrackMix(trackId: string, change: TrackMixChange): TrackMixResult;
  /** Removes the session overrides of a track and its channel sharers. */
  clearTrackMix(trackId: string): TrackMixResult;
  trackMix(trackId: string): TrackMixState | undefined;
  /** The player's master volume, 0–1 (a session setting, kept across documents). */
  readonly masterVolume: number;
  /** Throws a RangeError outside 0–1. */
  setMasterVolume(volume: number): void;
  /** alphaTab's metronome clicks during playback (a session setting). */
  readonly metronome: boolean;
  setMetronome(on: boolean): void;
  /**
   * One bar of count-in clicks before playback starts (alphaTab's count-in: the current time
   * signature at the current tempo; a session setting). The position does not change; the
   * audio-start deadline waits for the count-in.
   */
  readonly countIn: boolean;
  setCountIn(on: boolean): void;
  /** The current loop of the loaded document, or null. */
  readonly loop: PlaybackLoop | null;
  /**
   * Sets, changes, disables (`enabled: false`) or clears (`null`) the loop. Enabling or moving an
   * active loop moves the player to its start (alphaTab's behaviour); a disabled loop keeps its
   * markers and plays the whole score.
   */
  setLoop(loop: PlaybackLoop | null): LoopResult;
  /** The end of the loaded score in API ticks as the player reports it; null before. */
  readonly scoreEndTick: number | null;
  /** Releases every listener; idempotent. Does not destroy the alphaTab API it was given. */
  dispose(): void;
}
