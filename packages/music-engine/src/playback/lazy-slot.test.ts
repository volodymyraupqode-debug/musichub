// The lazy generation lifecycle (`lazy-slot.ts`; docs/adr/0008-lazy-playback-midi.md, Proposed).
// Deterministic: every generation is a controlled promise resolved or rejected by the test in the
// order the case needs; no timers or sleeps.
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { loadPlayback, notes, quietSettings } from '../test-support/playback-midi.js';
import { pedalDocument } from '../test-support/playback-synthetic.js';
import { performanceDocument } from '../test-support/s3-documents.js';
import { editNote, notesOf } from '../test-support/s3-edits.js';
import { createLazySlot, type SlotSignal } from './lazy-slot.js';
import { generatePlaybackMidi } from './midi.js';
import { applyPedal, pedalIntervals } from './pedal.js';

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A slot whose generations the test completes by hand; records calls and released values. */
function controlled() {
  const calls: { revision: number; signal: SlotSignal; run: Deferred<string> }[] = [];
  const released: string[] = [];
  const slot = createLazySlot<string>({
    generate: (revision, signal) => {
      const run = deferred<string>();
      calls.push({ revision, signal, run });
      return run.promise;
    },
    release: (value) => released.push(value),
  });
  const call = (index: number) => {
    const entry = calls[index];
    if (!entry) throw new Error(`no generation ${index}`);
    return entry;
  };
  return { slot, calls, released, call };
}

describe('lazy slot: generation on demand and reuse', () => {
  it('nothing is generated until requested (a load alone generates nothing)', () => {
    const { slot, calls } = controlled();
    slot.invalidate(); // a load
    slot.invalidate(); // another load
    expect(calls).toHaveLength(0);
    expect(slot.state).toBe('empty');
    expect(slot.peek()).toBeUndefined();
  });

  it('concurrent requests share one generation', async () => {
    const { slot, calls, call } = controlled();
    const a = slot.get();
    const b = slot.get();
    const c = slot.get();
    expect(calls).toHaveLength(1);
    expect(slot.state).toBe('generating');
    call(0).run.resolve('midi@0');
    await expect(Promise.all([a, b, c])).resolves.toEqual([
      { ok: true, value: 'midi@0', revision: 0 },
      { ok: true, value: 'midi@0', revision: 0 },
      { ok: true, value: 'midi@0', revision: 0 },
    ]);
  });

  it('a ready value is reused while its revision is current', async () => {
    const { slot, calls, call } = controlled();
    const first = slot.get();
    call(0).run.resolve('midi@0');
    await first;
    await expect(slot.get()).resolves.toMatchObject({ ok: true, value: 'midi@0' });
    expect(calls).toHaveLength(1);
    expect(slot.state).toBe('ready');
    expect(slot.peek()).toBe('midi@0');
  });
});

describe('lazy slot: invalidation and stale results', () => {
  it('a new document drops the ready value and generates again on the next request', async () => {
    const { slot, calls, released, call } = controlled();
    const first = slot.get();
    call(0).run.resolve('midi@0');
    await first;
    expect(slot.invalidate()).toBe(1);
    expect(released).toEqual(['midi@0']); // not retained
    expect(slot.peek()).toBeUndefined();
    const second = slot.get();
    expect(calls).toHaveLength(2);
    expect(call(1).revision).toBe(1);
    call(1).run.resolve('midi@1');
    await expect(second).resolves.toEqual({ ok: true, value: 'midi@1', revision: 1 });
  });

  it('an edit during generation: the running result is stale and never becomes current', async () => {
    const { slot, released, call } = controlled();
    const old = slot.get();
    slot.invalidate(); // the edit
    expect(call(0).signal.stale).toBe(true);
    const current = slot.get();
    call(1).run.resolve('midi@1');
    await expect(current).resolves.toMatchObject({ ok: true, value: 'midi@1', revision: 1 });
    call(0).run.resolve('midi@0');
    await expect(old).resolves.toEqual({ ok: false, reason: 'stale', revision: 0 });
    expect(slot.peek()).toBe('midi@1');
    expect(released).toEqual(['midi@0']);
  });

  it('out of order: an older generation finishing last never replaces the newer one', async () => {
    const { slot, call } = controlled();
    const r0 = slot.get();
    slot.invalidate();
    const r1 = slot.get();
    slot.invalidate();
    const r2 = slot.get();
    call(2).run.resolve('midi@2');
    call(1).run.resolve('midi@1');
    call(0).run.resolve('midi@0');
    const results = await Promise.all([r0, r1, r2]);
    expect(results.map((r) => (r.ok ? r.value : r.reason))).toEqual(['stale', 'stale', 'midi@2']);
    expect(slot.peek()).toBe('midi@2');
    expect(slot.revision).toBe(2);
  });

  it('a stale failure is reported as stale, not as a failure of the current revision', async () => {
    const { slot, call } = controlled();
    const old = slot.get();
    slot.invalidate();
    call(0).run.reject(new Error('boom'));
    await expect(old).resolves.toMatchObject({ ok: false, reason: 'stale' });
    expect(slot.state).toBe('empty');
  });

  it('repeated loads of the same object with different content: every load is a new revision', async () => {
    const seen: number[] = [];
    const doc = { content: 1 };
    const slot = createLazySlot<number>({ generate: () => doc.content });
    for (const content of [1, 2, 3]) {
      doc.content = content; // same object, changed in place
      slot.invalidate(); // the load
      const result = await slot.get();
      if (result.ok) seen.push(result.value);
    }
    expect(seen).toEqual([1, 2, 3]);
  });
});

describe('lazy slot: failure, retry and teardown', () => {
  it('a failed generation leaves nothing behind; the next request retries', async () => {
    const { slot, calls, call } = controlled();
    const first = slot.get();
    call(0).run.reject(new Error('no MIDI'));
    await expect(first).resolves.toMatchObject({ ok: false, reason: 'failed', revision: 0 });
    expect(slot.state).toBe('failed');
    const retry = slot.get();
    expect(calls).toHaveLength(2);
    call(1).run.resolve('midi@0');
    await expect(retry).resolves.toEqual({ ok: true, value: 'midi@0', revision: 0 });
  });

  it('a synchronous throw is a failure too, and recoverable', async () => {
    let attempt = 0;
    const slot = createLazySlot<string>({
      generate: () => {
        attempt++;
        if (attempt === 1) throw new Error('first');
        return 'ok';
      },
    });
    await expect(slot.get()).resolves.toMatchObject({ ok: false, reason: 'failed' });
    await expect(slot.get()).resolves.toMatchObject({ ok: true, value: 'ok' });
  });

  it('disposal while generating: the request resolves disposed, the value is released, nothing more runs', async () => {
    const { slot, calls, released, call } = controlled();
    const pending = slot.get();
    slot.dispose();
    expect(call(0).signal.stale).toBe(true);
    call(0).run.resolve('midi@0');
    await expect(pending).resolves.toMatchObject({ ok: false, reason: 'disposed' });
    expect(released).toEqual(['midi@0']);
    await expect(slot.get()).resolves.toMatchObject({ ok: false, reason: 'disposed' });
    expect(calls).toHaveLength(1);
    expect(slot.state).toBe('disposed');
    expect(slot.invalidate()).toBe(slot.revision); // no effect after disposal
  });

  it('disposal releases a ready value', async () => {
    const { slot, released, call } = controlled();
    const first = slot.get();
    call(0).run.resolve('midi@0');
    await first;
    slot.dispose();
    expect(released).toEqual(['midi@0']);
    expect(slot.peek()).toBeUndefined();
  });

  it('a throwing release never breaks the slot', async () => {
    let value = 0;
    const slot = createLazySlot<number>({
      generate: () => ++value,
      release: () => {
        throw new Error('release failed');
      },
    });
    await slot.get();
    slot.invalidate();
    await expect(slot.get()).resolves.toMatchObject({ ok: true, value: 2 });
  });
});

describe('lazy slot with the real Playback MIDI', () => {
  /** The Playback MIDI as the hook builds it, generated on request through a slot. */
  function lazyPlaybackMidi(docOf: () => MhdDocument) {
    return createLazySlot({
      generate: () => {
        const loaded = loadPlayback(docOf()); // Render Score, Playback Score, eager file (oracle)
        const fresh = generatePlaybackMidi(
          loaded.playback.score,
          quietSettings(),
          loaded.renderTickShift,
        );
        for (const index of loaded.playback.keyboardTracks) {
          const track = loaded.playback.score.tracks[index];
          if (!track) continue;
          const intervals = pedalIntervals(track, fresh.tickLookup, fresh.tickShift);
          for (const midiTrack of fresh.midi.tracks) applyPedal(midiTrack, index, intervals);
        }
        return { lazy: fresh.midi, eager: loaded.file };
      },
    });
  }

  it('equals the eager hook output, and follows an edit', async () => {
    let doc = performanceDocument(8);
    const slot = lazyPlaybackMidi(() => doc);
    const first = await slot.get();
    if (!first.ok) throw new Error('generation failed');
    expect(notes(first.value.lazy)).toEqual(notes(first.value.eager));

    const ref = notesOf(doc, 4, 0, 0)[0];
    if (!ref) throw new Error('no note');
    doc = editNote(doc, ref, 1);
    slot.invalidate();
    const second = await slot.get();
    if (!second.ok) throw new Error('generation failed');
    expect(notes(second.value.lazy)).toEqual(notes(second.value.eager));
    expect(notes(second.value.lazy)).not.toEqual(notes(first.value.lazy));
  });

  it('a pedal held to the end of the score', async () => {
    const slot = lazyPlaybackMidi(() =>
      pedalDocument([
        {
          bars: [
            [60, 62, 64, 65],
            [67, 67, 67, 67],
          ],
          pedal: { 0: [[1, 4, 'down']] },
        },
      ]),
    );
    const result = await slot.get();
    if (!result.ok) throw new Error('generation failed');
    expect(notes(result.value.lazy)).toEqual(notes(result.value.eager));
  });
});
