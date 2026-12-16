import type { PlaybackLoadResult, PlaybackLoop, TrackMixState } from '@musichub/music-engine';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { captureSession, restoreSession, type RestorablePlayer } from './session';
import { EMPTY_LOOP } from './view-state';

const doc = (id: string, tracks: string[]): MhdDocument =>
  ({
    id,
    meta: { title: id },
    tracks: tracks.map((t) => ({ id: t, name: t })),
  }) as unknown as MhdDocument;

/**
 * A fake player with the controller's documented load behaviour: a load that reaches the player
 * resets mute, solo, volume and speed for another document id, ends the loop and seeks to 0; the
 * track view follows the document. `failNext` makes the next load fail after reaching the player.
 */
function fakePlayer() {
  let loaded: MhdDocument | null = null;
  let mix = new Map<string, { mute: boolean; solo: boolean; volume: number }>();
  let speed = 1;
  let loop: PlaybackLoop | null = null;
  let tick = 0;
  let view: { order: string[]; hidden: string[] } = { order: [], hidden: [] };
  const calls: string[] = [];
  const state = { failNext: null as null | 'render-failed' | 'player-failed', failAll: false };
  const ok = () => loaded !== null;
  const player: RestorablePlayer = {
    controller: {
      async load(document) {
        calls.push(`load ${document.id}`);
        if (document.id !== loaded?.id) {
          mix = new Map();
          speed = 1;
        }
        loop = null;
        tick = 0;
        loaded = document;
        view = { order: document.tracks.map((t) => t.id), hidden: [] };
        const failure = state.failAll ? 'render-failed' : state.failNext;
        state.failNext = null;
        if (failure) {
          loaded = null;
          const result: PlaybackLoadResult = {
            ok: false,
            reason: failure,
            diagnostics: [],
            issues: [],
          };
          return result;
        }
        return { ok: true, documentId: document.id, diagnostics: [] };
      },
      trackMix(id) {
        if (!ok() || !loaded?.tracks.some((t) => t.id === id)) return undefined;
        const m = mix.get(id) ?? { mute: false, solo: false, volume: 0.8 };
        const result: TrackMixState = { trackId: id, ...m, playable: true, channelSharers: [id] };
        return result;
      },
      setTrackMix(id, change) {
        calls.push(`mix ${id} ${JSON.stringify(change)}`);
        if (!ok()) return { status: 'unknown', affectedTrackIds: [] };
        mix.set(id, { mute: false, solo: false, volume: 0.8, ...mix.get(id), ...change });
        return { status: 'applied', affectedTrackIds: [id] };
      },
      get speed() {
        return speed;
      },
      setSpeed(value) {
        calls.push(`speed ${value}`);
        speed = value;
      },
      get loop() {
        return loop;
      },
      setLoop(value) {
        calls.push(`loop ${JSON.stringify(value)}`);
        if (!ok()) return { ok: false, reason: 'not-ready' };
        loop = value;
        return { ok: true };
      },
      seek(value) {
        calls.push(`seek ${value}`);
        if (!ok()) return false;
        tick = value;
        return true;
      },
      clock: {
        now: () => ({ tick, ms: tick, state: 'paused', speed }),
      } as RestorablePlayer['controller']['clock'],
    },
    setTrackView(order, hidden) {
      calls.push(`view ${order.join(',')} / ${hidden.join(',')}`);
      if (!ok()) return false;
      view = { order: [...order], hidden: [...hidden] };
      return true;
    },
  };
  return { player, calls, state, view: () => view, mixOf: (id: string) => mix.get(id) };
}

const PREVIOUS = doc('prev', ['a', 'b', 'c']);
const NEXT = doc('next', ['x']);

async function openedWithSession() {
  const fake = fakePlayer();
  await fake.player.controller.load(PREVIOUS);
  fake.player.setTrackView(['c', 'a', 'b'], ['b']);
  fake.player.controller.setTrackMix('a', { mute: true });
  fake.player.controller.setTrackMix('c', { volume: 0.3, solo: true });
  fake.player.controller.setSpeed(0.5);
  fake.player.controller.setLoop({ startTick: 960, endTick: 3840, enabled: true });
  fake.player.controller.seek(1920);
  const session = captureSession(fake.player, {
    document: PREVIOUS,
    fileName: 'prev.gp',
    messages: ['note'],
    navigation: null,
    trackView: { order: ['c', 'a', 'b'], hidden: ['b'], selected: 'c' },
    loopDraft: { start: 1, end: 3, enabled: true },
    loopMessage: 'Looping',
  });
  fake.calls.length = 0;
  return { fake, session };
}

describe('captureSession', () => {
  it('reads mix, speed, loop and position from the player and keeps the Studio state', async () => {
    const { session } = await openedWithSession();
    expect(session.mixes).toEqual({
      a: { mute: true, solo: false, volume: 0.8 },
      b: { mute: false, solo: false, volume: 0.8 },
      c: { mute: false, solo: true, volume: 0.3 },
    });
    expect(session.speed).toBe(0.5);
    expect(session.loop).toEqual({ startTick: 960, endTick: 3840, enabled: true });
    expect(session.tick).toBe(1920);
    expect(session.fileName).toBe('prev.gp');
    expect(session.trackView.selected).toBe('c');
  });
});

describe('restoreSession after a failed load of another document', () => {
  it('loads the previous document again and re-applies view, mix, speed, loop and position', async () => {
    const { fake, session } = await openedWithSession();
    fake.state.failNext = 'player-failed';
    const failed = await fake.player.controller.load(NEXT); // reached the player, then failed
    expect(failed.ok).toBe(false);
    fake.calls.length = 0;

    const restored = await restoreSession(fake.player, session);
    expect(restored).toEqual({ ok: true, unrestored: [] });
    expect(fake.calls).toEqual([
      'load prev',
      'view c,a,b / b',
      'mix a {"mute":true}',
      'mix c {"solo":true,"volume":0.3}',
      'speed 0.5',
      'loop {"startTick":960,"endTick":3840,"enabled":true}',
      'seek 1920',
    ]);
    expect(captureSession(fake.player, { ...session })).toEqual(session);
    expect(fake.view()).toEqual({ order: ['c', 'a', 'b'], hidden: ['b'] });
  });

  it('re-applies only what the reload changed (a render failure leaves mix and speed)', async () => {
    const { fake, session } = await openedWithSession();
    // A reload of the same id keeps mix and speed (controller contract); view, loop and position go.
    const restored = await restoreSession(fake.player, session);
    expect(restored).toEqual({ ok: true, unrestored: [] });
    expect(fake.calls.filter((c) => c.startsWith('mix') || c.startsWith('speed'))).toEqual([]);
    expect(fake.calls).toContain('seek 1920');
  });

  it('uses the given load function (the Studio passes its own load path)', async () => {
    const { fake, session } = await openedWithSession();
    const used: string[] = [];
    await restoreSession(fake.player, session, (d) => {
      used.push(d.id);
      return fake.player.controller.load(d);
    });
    expect(used).toEqual(['prev']);
  });

  it('touches nothing for a session without changes, and no seek at position 0', async () => {
    const fake = fakePlayer();
    await fake.player.controller.load(PREVIOUS);
    const session = captureSession(fake.player, {
      document: PREVIOUS,
      fileName: null,
      messages: [],
      navigation: null,
      trackView: { order: ['a', 'b', 'c'], hidden: [], selected: 'a' },
      loopDraft: EMPTY_LOOP,
      loopMessage: null,
    });
    fake.calls.length = 0;
    expect(await restoreSession(fake.player, session)).toEqual({ ok: true, unrestored: [] });
    expect(fake.calls).toEqual(['load prev']);
  });

  it('reports the reload failure when the previous document cannot be loaded either', async () => {
    const { fake, session } = await openedWithSession();
    fake.state.failAll = true;
    const restored = await restoreSession(fake.player, session);
    expect(restored).toEqual({
      ok: false,
      load: { ok: false, reason: 'render-failed', diagnostics: [], issues: [] },
    });
    expect(fake.calls).toEqual(['load prev']); // nothing applied to a failed player
  });

  it('a superseded restore re-applies nothing after its reload', async () => {
    const { fake, session } = await openedWithSession();
    const restored = await restoreSession(
      fake.player,
      session,
      (d) => fake.player.controller.load(d),
      () => false,
    );
    expect(restored).toEqual({ ok: false, stale: true });
    expect(fake.calls).toEqual(['load prev']);
  });

  it('names what could not be re-applied', async () => {
    const { fake, session } = await openedWithSession();
    fake.player.setTrackView = () => false;
    const first = await restoreSession(fake.player, session);
    expect(first.ok && first.unrestored).toEqual(['track view']);
    fake.player.controller.setLoop = () => ({ ok: false, reason: 'invalid-range' });
    const second = await restoreSession(fake.player, session);
    expect(second.ok && second.unrestored).toEqual(['track view', 'loop']);
  });
});
