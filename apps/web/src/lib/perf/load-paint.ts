// Document-load-to-first-painted-frame measurement (S3 browser benchmark;
// docs/audits/2026-12-10-s3-edit-loop-latency.md §16). It measures loading a document and
// presenting its rendered score, NOT an edit (A9's edit-to-painted-frame needs editor-core and the
// RenderScheduler, which do not exist yet).
//
// Pure and injectable (clock, animation frames, timers): the browser wiring is `perf-bridge.ts`, the
// viewer only forwards events. One run is active at a time; a new run supersedes the previous one.
// Render events are correlated by render generation (`RenderProgress.generation` of
// `@musichub/music-engine`): the run takes the first generation requested after it began, and
// every event of another generation is counted as stale and ignored.
//
// Presentation semantics. Browsers expose no paint timestamp for content inserted by script (Paint
// Timing covers only the first paints of a page; Element Timing is Chromium-only and does not cover
// SVG). The end of each interval is therefore a frame boundary, named for what it shows:
// - `committed`: the output is in the DOM (the event that put it there, or that observed it);
// - `nextFrame`: the first animation-frame callback after it — the frame whose rendering update
//   includes the output starts here; nothing is painted yet;
// - `presented`: the animation-frame callback of the following frame — the browser has run the
//   rendering update (style, layout, paint) of the frame containing the output. This is the
//   reported end. It proves the browser had its opportunity to paint, not that pixels reached the
//   screen (compositing and display scan-out are not observable); it can be up to one frame late.
import type { RenderProgress } from '@musichub/music-engine';

export const LOAD_PAINT_SCHEMA = 1;

export type LoadPaintMark =
  | 'import-start'
  | 'import-done'
  | 'playback-created'
  | 'load-start'
  | 'render-requested'
  | 'render-started'
  | 'layout-finished'
  | 'first-partial'
  | 'render-finished'
  | 'viewport-rendered'
  | 'load-resolved'
  | 'ui-ready';

export type FrameBoundary = { committed: number; nextFrame: number; presented: number };

/** The three presented outputs of a load (see the header). */
export type LoadPaintFrame = 'firstNotation' | 'viewport' | 'ready';

export type LoadPaintOutcome =
  'measured' | 'load-failed' | 'no-render' | 'superseded' | 'timeout' | 'disposed';

export type LoadPaintRecord = {
  schema: typeof LOAD_PAINT_SCHEMA;
  scenario: string;
  /** Counts runs of this probe (1, 2, …). */
  sequence: number;
  outcome: LoadPaintOutcome;
  detail?: string;
  /** Absolute start (clock ms); every other time is relative to it. */
  startedAt: number;
  generation: number | null;
  marks: Partial<Record<LoadPaintMark, number>>;
  frames: Partial<Record<LoadPaintFrame, FrameBoundary>>;
  /** Parts of the current layout put into the page during the run. */
  partialsCommitted: number;
  /** Renders alphaTab started by itself (a resize) during the run. */
  selfStartedRenders: number;
  /** Render events of another generation, ignored. */
  staleEvents: number;
  /**
   * The primary metric: `load-start` → `frames.viewport.presented` (every on-screen part of the
   * new score drawn, then the next frame boundary). Only for `measured`.
   */
  loadToViewportPresented?: number;
};

/** Time, animation frames and timers (the browser's, or a test's). */
export type LoadPaintClock = {
  now(): number;
  frame(callback: () => void): () => void;
  timeout(callback: () => void, ms: number): () => void;
};

export type LoadPaintRun = {
  readonly sequence: number;
  mark(mark: LoadPaintMark): void;
  /** The load resolved; a failed load ends the run (`load-failed`). */
  loadResolved(ok: boolean, detail?: string): void;
  /** The viewer committed its `ready` state to the DOM. */
  uiReady(): void;
  /** Resolves with the record when the run ends, whatever the outcome. */
  readonly done: Promise<LoadPaintRecord>;
};

export type LoadPaintProbe = {
  /** Starts a run now; an active run is superseded. */
  begin(scenario: string): LoadPaintRun;
  /** A render step; `viewportRendered` is asked only when the run needs it. */
  render(progress: RenderProgress, viewportRendered: () => boolean): void;
  /** The active run, if any. */
  readonly active: LoadPaintRun | null;
  /** The finished records, oldest first (at most `capacity`). */
  records(): LoadPaintRecord[];
  clear(): void;
  /** Ends the active run (`disposed`) and cancels every pending frame and timer. */
  dispose(): void;
};

export const DEFAULT_TIMEOUT_MS = 180_000;
export const DEFAULT_CAPACITY = 200;

const FRAMES: readonly LoadPaintFrame[] = ['firstNotation', 'viewport', 'ready'];

export function createLoadPaintProbe(options: {
  clock: LoadPaintClock;
  timeoutMs?: number;
  capacity?: number;
}): LoadPaintProbe {
  const { clock } = options;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const capacity = options.capacity ?? DEFAULT_CAPACITY;
  const finished: LoadPaintRecord[] = [];
  let sequence = 0;
  let disposed = false;

  type Active = {
    run: LoadPaintRun;
    record: LoadPaintRecord;
    cancels: Set<() => void>;
    finish(outcome: LoadPaintOutcome, detail?: string): void;
    render(progress: RenderProgress, viewportRendered: () => boolean): void;
  };
  let active: Active | null = null;

  const start = (scenario: string): Active => {
    const startedAt = clock.now();
    const cancels = new Set<() => void>();
    const record: LoadPaintRecord = {
      schema: LOAD_PAINT_SCHEMA,
      scenario,
      sequence: ++sequence,
      outcome: 'measured',
      startedAt,
      generation: null,
      marks: {},
      frames: {},
      partialsCommitted: 0,
      selfStartedRenders: 0,
      staleEvents: 0,
    };
    let ended = false;
    let layoutDone = false;
    let resolve!: (value: LoadPaintRecord) => void;
    const done = new Promise<LoadPaintRecord>((r) => {
      resolve = r;
    });
    const at = () => clock.now() - startedAt;
    const mark = (name: LoadPaintMark, time = at()) => {
      if (!ended && record.marks[name] === undefined) record.marks[name] = time;
    };
    const finish = (outcome: LoadPaintOutcome, detail?: string) => {
      if (ended) return;
      ended = true;
      for (const cancel of cancels) cancel();
      cancels.clear();
      record.outcome = outcome;
      if (detail !== undefined) record.detail = detail;
      const loadStart = record.marks['load-start'];
      const viewport = record.frames.viewport;
      if (outcome === 'measured' && loadStart !== undefined && viewport) {
        record.loadToViewportPresented = viewport.presented - loadStart;
      }
      finished.push(record);
      if (finished.length > capacity) finished.splice(0, finished.length - capacity);
      if (active?.record === record) active = null;
      resolve(record);
    };
    const complete = () => {
      if (FRAMES.every((frame) => Number.isFinite(record.frames[frame]?.presented))) {
        finish(record.generation === null ? 'no-render' : 'measured');
      }
    };
    /** The two frame boundaries after an output committed at `committed`. */
    const present = (frame: LoadPaintFrame, committed: number) => {
      if (ended || record.frames[frame]) return;
      const boundary: FrameBoundary = {
        committed,
        nextFrame: Number.NaN,
        presented: Number.NaN,
      };
      record.frames[frame] = boundary;
      const first = clock.frame(() => {
        cancels.delete(first);
        if (ended) return;
        boundary.nextFrame = at();
        const second = clock.frame(() => {
          cancels.delete(second);
          if (ended) return;
          boundary.presented = at();
          complete();
        });
        cancels.add(second);
      });
      cancels.add(first);
    };
    const checkViewport = (viewportRendered: () => boolean, time: number) => {
      if (!layoutDone || record.frames.viewport) return;
      if (!viewportRendered()) return;
      mark('viewport-rendered', time);
      present('viewport', time);
    };
    const timer = clock.timeout(
      () => finish('timeout', `no result within ${timeoutMs} ms`),
      timeoutMs,
    );
    cancels.add(timer);

    const run: LoadPaintRun = {
      sequence: record.sequence,
      mark: (name) => mark(name),
      loadResolved: (ok, detail) => {
        mark('load-resolved');
        if (!ok) finish('load-failed', detail);
        else if (record.generation === null) finish('no-render', 'the load requested no render');
      },
      uiReady: () => {
        if (ended || record.marks['load-resolved'] === undefined) return;
        const time = at();
        mark('ui-ready', time);
        present('ready', time);
      },
      done,
    };
    const render = (progress: RenderProgress, viewportRendered: () => boolean) => {
      if (ended) return;
      if (record.generation === null) {
        // The run's render is the first one requested after the document load started.
        if (progress.stage !== 'requested' || record.marks['load-start'] === undefined) {
          record.staleEvents++;
          return;
        }
        record.generation = progress.generation;
      }
      if (progress.generation !== record.generation) {
        record.staleEvents++;
        return;
      }
      const time = progress.time - startedAt;
      switch (progress.stage) {
        case 'requested':
          mark('render-requested', time);
          break;
        case 'started':
          if (progress.selfStarted) record.selfStartedRenders++;
          else mark('render-started', time);
          break;
        case 'layout-finished':
          mark('layout-finished', time);
          break;
        case 'partial-committed':
          record.partialsCommitted++;
          mark('first-partial', time);
          present('firstNotation', time);
          checkViewport(viewportRendered, time);
          break;
        case 'finished':
          layoutDone = true;
          mark('render-finished', time);
          checkViewport(viewportRendered, time);
          break;
      }
    };
    return { run, record, cancels, finish, render };
  };

  return {
    begin(scenario) {
      active?.finish('superseded', 'a later load began');
      const next = start(scenario);
      if (disposed) next.finish('disposed');
      else active = next;
      return next.run;
    },
    render(progress, viewportRendered) {
      active?.render(progress, viewportRendered);
    },
    get active() {
      return active?.run ?? null;
    },
    records: () => finished.map((record) => structuredClone(record)),
    clear() {
      finished.length = 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      active?.finish('disposed');
      active = null;
    },
  };
}
