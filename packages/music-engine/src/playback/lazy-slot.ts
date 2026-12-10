// A lazily generated value with an explicit revision (S3 audit O4; docs/adr/0008-lazy-playback-midi.md,
// status Proposed). Internal to music-engine and generic: it holds no alphaTab type and knows
// nothing about MIDI. It is NOT wired into the PlaybackController yet: deferring the Playback MIDI
// changes approved contract points (ADR-0002 A30–A32) that await owner decisions (the ADR lists
// them). It is the lifecycle core such a change would use.
//
// Rules:
// - The caller owns the revision: `invalidate()` starts a new one for every new input (every load,
//   every edit), whatever the object identity of the input. Nothing is cached by identity.
// - `get()` returns the value of the current revision: the ready one when present (reuse), the
//   in-flight generation when one runs (single flight: concurrent requests share it), otherwise a
//   new generation.
// - A generation that completes after its revision was invalidated, or after `dispose()`, is stale:
//   its value is discarded (`release`) and never becomes current, whatever the completion order.
//   This holds even though a running generation cannot be cancelled; `signal.stale` only lets a
//   cooperative generator stop early.
// - A failed generation leaves no value and no in-flight promise, so the next `get()` retries.
// - `invalidate()` and `dispose()` release the current value at once; nothing obsolete is kept.

export type SlotState = 'empty' | 'generating' | 'ready' | 'failed' | 'disposed';

export type SlotResult<T> =
  | { ok: true; value: T; revision: number }
  | {
      ok: false;
      /** `stale`: the revision changed before it finished; `failed`: it threw or rejected. */
      reason: 'stale' | 'failed' | 'disposed';
      revision: number;
      error?: unknown;
    };

/** Tells a running generation whether its result can still be used. */
export type SlotSignal = { readonly stale: boolean };

export type LazySlot<T> = {
  /** The current revision (starts at 0; every `invalidate` adds 1). */
  readonly revision: number;
  readonly state: SlotState;
  /** The ready value of the current revision, without generating. */
  peek(): T | undefined;
  /** The value of the current revision: reused, joined while generating, or generated. */
  get(): Promise<SlotResult<T>>;
  /** A new input: drops the current value and makes any running generation stale. */
  invalidate(): number;
  /** Ends the slot: drops the value; running and later requests resolve `disposed`. */
  dispose(): void;
};

export function createLazySlot<T>(options: {
  generate: (revision: number, signal: SlotSignal) => T | Promise<T>;
  /** Called with every value that will never be used again (replaced, stale or disposed). */
  release?: (value: T) => void;
}): LazySlot<T> {
  let revision = 0;
  let disposed = false;
  let ready: { revision: number; value: T } | undefined;
  let failed: number | undefined;
  let inFlight: { revision: number; promise: Promise<SlotResult<T>> } | undefined;
  const release = (value: T) => {
    try {
      options.release?.(value);
    } catch {
      // Releasing an obsolete value must never affect the current state.
    }
  };
  const dropReady = () => {
    if (ready) release(ready.value);
    ready = undefined;
  };

  const start = (own: number): Promise<SlotResult<T>> => {
    const signal: SlotSignal = {
      get stale() {
        return disposed || own !== revision;
      },
    };
    const settle = (outcome: { value: T } | { error: unknown }): SlotResult<T> => {
      if (inFlight?.revision === own) inFlight = undefined;
      if (disposed || own !== revision) {
        if ('value' in outcome) release(outcome.value);
        return { ok: false, reason: disposed ? 'disposed' : 'stale', revision: own };
      }
      if ('error' in outcome) {
        failed = own;
        return { ok: false, reason: 'failed', revision: own, error: outcome.error };
      }
      dropReady();
      ready = { revision: own, value: outcome.value };
      failed = undefined;
      return { ok: true, value: outcome.value, revision: own };
    };
    let promise: Promise<SlotResult<T>>;
    try {
      const produced = options.generate(own, signal);
      promise = Promise.resolve(produced).then(
        (value) => settle({ value }),
        (error: unknown) => settle({ error }),
      );
    } catch (error) {
      promise = Promise.resolve().then(() => settle({ error }));
    }
    inFlight = { revision: own, promise };
    return promise;
  };

  return {
    get revision() {
      return revision;
    },
    get state(): SlotState {
      if (disposed) return 'disposed';
      if (ready?.revision === revision) return 'ready';
      if (inFlight?.revision === revision) return 'generating';
      if (failed === revision) return 'failed';
      return 'empty';
    },
    peek() {
      return !disposed && ready?.revision === revision ? ready.value : undefined;
    },
    get() {
      if (disposed) return Promise.resolve({ ok: false, reason: 'disposed', revision });
      if (ready?.revision === revision) {
        return Promise.resolve({ ok: true, value: ready.value, revision });
      }
      if (inFlight?.revision === revision) return inFlight.promise;
      return start(revision);
    },
    invalidate() {
      if (disposed) return revision;
      revision++;
      dropReady();
      failed = undefined;
      return revision;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      dropReady();
      failed = undefined;
    },
  };
}
