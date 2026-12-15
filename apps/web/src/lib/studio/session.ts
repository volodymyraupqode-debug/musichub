// Transactional score replacement in `/studio/local` (MUSIC_ENGINE.md §3.4b *Studio*): the open
// score and its Studio session are captured before a new document is handed to the player; if the
// player's load of the new document fails, the previous document is loaded again and its session
// re-applied. Pure apart from the player calls; tested without a browser (`session.test.ts`).
//
// Why a reload and not a second player: `createBrowserPlayback` owns one alphaTab instance, and
// `PlaybackController.load` replaces its score (alphaTab stops the player and renders the new
// Score). A failed load (render, MIDI or player) leaves the controller `failed` but reusable: a new
// `load` tries again (controller contract). The SoundFont loads once per instance, so it cannot
// fail after a score was ready. What a failed load may have reset is re-applied here: a load that
// reached the player resets mute, solo, volume and speed for another document id, ends the loop
// and seeks to 0; the track view follows the rendered document. Layout, zoom, master volume,
// metronome and count-in are instance settings that no load changes.
import type { PlaybackController, PlaybackLoadResult, PlaybackLoop } from '@musichub/music-engine';
import type { MhdDocument } from '@musichub/music-model';
import type { Navigation } from './navigation';
import type { LoopDraft, TrackView } from './view-state';

export type TrackMix = { mute: boolean; solo: boolean; volume: number };

/** Everything of the open score that a replacement must be able to bring back. */
export type StudioSession = {
  document: MhdDocument;
  fileName: string | null;
  /** Import notes and load diagnostics shown for it. */
  messages: readonly string[];
  navigation: Navigation | null;
  trackView: TrackView;
  /** Effective mute, solo and volume per track id. */
  mixes: Readonly<Record<string, TrackMix>>;
  speed: number;
  /** The player's loop (null: none) and the Studio's loop draft and message. */
  loop: PlaybackLoop | null;
  loopDraft: LoopDraft;
  loopMessage: string | null;
  /** The playback position in API ticks (the transport itself is stopped by any load). */
  tick: number;
};

/** The part of `BrowserPlayback` a restore needs. */
export type RestorablePlayer = {
  readonly controller: Pick<
    PlaybackController,
    | 'load'
    | 'trackMix'
    | 'setTrackMix'
    | 'speed'
    | 'setSpeed'
    | 'loop'
    | 'setLoop'
    | 'seek'
    | 'clock'
  >;
  setTrackView(order: readonly string[], hidden: readonly string[]): boolean;
};

/** The Studio's own part of a session (the player's part is read by `captureSession`). */
export type StudioSessionState = Omit<StudioSession, 'mixes' | 'speed' | 'loop' | 'tick'>;

/** Captures the open score's session from the player (mix, speed, loop, position) and Studio. */
export function captureSession(player: RestorablePlayer, state: StudioSessionState): StudioSession {
  const { controller } = player;
  const mixes: Record<string, TrackMix> = {};
  for (const track of state.document.tracks) {
    const mix = controller.trackMix(track.id);
    if (mix) mixes[track.id] = { mute: mix.mute, solo: mix.solo, volume: mix.volume };
  }
  return {
    ...state,
    mixes,
    speed: controller.speed,
    loop: controller.loop ? { ...controller.loop } : null,
    tick: controller.clock.now().tick,
  };
}

/** What could not be brought back (each item a short phrase), after a successful reload. */
export type RestoreResult =
  | { ok: true; unrestored: string[] }
  | { ok: false; load: Extract<PlaybackLoadResult, { ok: false }> }
  /** `stillCurrent` turned false while the reload ran: nothing was re-applied. */
  | { ok: false; stale: true };

/**
 * Loads `session.document` again and re-applies its session: the track view (order and hidden
 * tracks), mute, solo and volume where they differ from what the reload left, the speed, the loop
 * and the position. `load` is the same load function the Studio uses for every document;
 * `stillCurrent` is checked after it, so a superseded restore changes nothing.
 */
export async function restoreSession(
  player: RestorablePlayer,
  session: StudioSession,
  load: (document: MhdDocument) => Promise<PlaybackLoadResult> = (document) =>
    player.controller.load(document),
  stillCurrent: () => boolean = () => true,
): Promise<RestoreResult> {
  const result = await load(session.document);
  // A newer replacement attempt may own the player by now: re-apply nothing to its document.
  if (!stillCurrent()) return { ok: false, stale: true };
  if (!result.ok) return { ok: false, load: result };
  const { controller } = player;
  const unrestored: string[] = [];
  const { order, hidden } = session.trackView;
  const documentOrder = session.document.tracks.map((track) => track.id);
  const reordered = order.some((id, index) => documentOrder[index] !== id);
  if ((reordered || hidden.length > 0) && !player.setTrackView(order, hidden)) {
    unrestored.push('track view');
  }
  for (const [id, wanted] of Object.entries(session.mixes)) {
    const now = controller.trackMix(id);
    if (!now) continue;
    const change: Partial<TrackMix> = {};
    if (now.mute !== wanted.mute) change.mute = wanted.mute;
    if (now.solo !== wanted.solo) change.solo = wanted.solo;
    if (now.volume !== wanted.volume) change.volume = wanted.volume;
    if (Object.keys(change).length === 0) continue;
    if (controller.setTrackMix(id, change).status === 'unknown') unrestored.push(`mix of ${id}`);
  }
  if (controller.speed !== session.speed) controller.setSpeed(session.speed);
  if (session.loop && !controller.setLoop(session.loop).ok) unrestored.push('loop');
  if (session.tick > 0 && !controller.seek(session.tick)) unrestored.push('position');
  return { ok: true, unrestored };
}
