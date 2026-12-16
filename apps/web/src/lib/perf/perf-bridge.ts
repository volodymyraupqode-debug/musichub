// The browser side of the load-to-first-painted-frame probe (S3 browser benchmark; `load-paint.ts`).
// Compiled in only when the app is built with `NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1` (the Playwright
// build; `/studio/local` checks the same literal before installing it, so a production build drops
// the bridge and its window property names — `scripts/check-test-hooks.mjs`). In such a build it is
// inert unless the page sets `window.__MUSICHUB_PERF__ = true` before the app runs (the Playwright
// benchmark does, with `addInitScript`): then `/studio/local` creates a probe and exposes
// `window.__musichubPerf`. Nothing here is used by the normal application path.
import type { MhdDocument } from '@musichub/music-model';
import type { LoadPaintClock, LoadPaintProbe, LoadPaintRecord, LoadPaintRun } from './load-paint';

export type PerfBridge = {
  /** The finished runs (bounded, oldest first). */
  records(): LoadPaintRecord[];
  clear(): void;
  /**
   * Loads an MHD document through the viewer's own load path (the same function a file uses
   * after import: `controller.load` → `renderScore` → alphaTab) and resolves with its record.
   * For documents no importable file can carry unchanged (S3 audit §16.2).
   */
  loadDocument(document: MhdDocument, scenario: string): Promise<LoadPaintRecord>;
};

declare global {
  interface Window {
    __MUSICHUB_PERF__?: boolean;
    __musichubPerf?: PerfBridge;
  }
}

export function perfEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_MUSICHUB_TEST_HOOKS === '1' &&
    typeof window !== 'undefined' &&
    window.__MUSICHUB_PERF__ === true
  );
}

/** `performance.now()`, animation frames and timers of this page. */
export const browserClock: LoadPaintClock = {
  now: () => performance.now(),
  frame: (callback) => {
    const handle = window.requestAnimationFrame(() => callback());
    return () => window.cancelAnimationFrame(handle);
  },
  timeout: (callback, ms) => {
    const handle = window.setTimeout(callback, ms);
    return () => window.clearTimeout(handle);
  },
};

/** Exposes `probe` as `window.__musichubPerf`; returns the removal. */
export function installPerfBridge(
  probe: LoadPaintProbe,
  loadDocument: (document: MhdDocument, scenario: string) => LoadPaintRun | null,
): () => void {
  const bridge: PerfBridge = {
    records: () => probe.records(),
    clear: () => probe.clear(),
    loadDocument: (document, scenario) => {
      const run = loadDocument(document, scenario);
      return run ? run.done : Promise.reject(new Error('the viewer is not mounted'));
    },
  };
  window.__musichubPerf = bridge;
  return () => {
    if (window.__musichubPerf === bridge) delete window.__musichubPerf;
  };
}
