import type { Page } from '@playwright/test';
import type { MhdDocument } from '@musichub/music-model';
import type { LoadPaintRecord } from '../../src/lib/perf/load-paint';
import type { PerfBridge } from '../../src/lib/perf/perf-bridge';

/**
 * The load-to-first-painted-frame probe in `/studio/local` (src/lib/perf; S3 audit §16). Enabled
 * per page before the app runs; inert otherwise.
 */
export async function enableLoadPaint(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { __MUSICHUB_PERF__: boolean }).__MUSICHUB_PERF__ = true;
  });
}

/** Waits until the viewer exposed its bridge (the viewer is mounted). */
export async function waitForBridge(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as { __musichubPerf?: unknown }).__musichubPerf !== undefined,
  );
}

type Bridged = Window & { __musichubPerf: PerfBridge; __benchDocument?: MhdDocument };

/** Puts `doc` into the page once, outside any measured interval. */
export async function stageDocument(page: Page, doc: MhdDocument): Promise<void> {
  // Passed as `unknown`: the MHD type is too deep for Playwright's serialisable-argument type.
  const value: unknown = doc;
  await page.evaluate((staged) => {
    (window as unknown as Bridged).__benchDocument = staged as MhdDocument;
  }, value);
}

/** Loads the staged document through the viewer's load path; resolves with its record. */
export function loadStaged(page: Page, scenario: string): Promise<LoadPaintRecord> {
  return page.evaluate((name) => {
    const w = window as unknown as Bridged;
    if (!w.__benchDocument) throw new Error('no staged document');
    return w.__musichubPerf.loadDocument(w.__benchDocument, name);
  }, scenario);
}

export function records(page: Page): Promise<LoadPaintRecord[]> {
  return page.evaluate(() => (window as unknown as Bridged).__musichubPerf.records());
}

/** Two animation frames and the page at the top: the known state before a measured load. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.scrollTo(0, 0);
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

export type Stats = { n: number; median: number; p95: number; min: number; max: number };

/** Nearest-rank percentiles (the S3 audit's method). */
export function stats(values: readonly number[]): Stats | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const rank = (p: number) => sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN;
  return {
    n: sorted.length,
    median: rank(50),
    p95: rank(95),
    min: sorted[0] ?? NaN,
    max: sorted.at(-1) ?? NaN,
  };
}

/** The intervals reported per load (ms); undefined where a boundary is missing. */
export function intervals(record: LoadPaintRecord): Record<string, number | undefined> {
  const m = record.marks;
  const f = record.frames;
  const since = (from: number | undefined, to: number | undefined) =>
    from === undefined || to === undefined ? undefined : to - from;
  const loadStart = m['load-start'];
  return {
    // Primary: the new score's on-screen parts presented.
    loadToViewportPresented: record.loadToViewportPresented,
    loadToFirstNotationPresented: since(loadStart, f.firstNotation?.presented),
    loadToReadyPresented: since(loadStart, f.ready?.presented),
    import: since(m['import-start'], m['import-done']),
    // Stages
    conversion: since(loadStart, m['render-requested']),
    renderQueue: since(m['render-requested'], m['render-started']),
    layout: since(m['render-started'], m['layout-finished']),
    postRender: since(m['layout-finished'], m['render-finished']),
    viewportDrawing: since(m['render-finished'], m['viewport-rendered']),
    viewportPresentation: since(f.viewport?.committed, f.viewport?.presented),
    loadResolved: since(loadStart, m['load-resolved']),
    uiCommit: since(m['load-resolved'], m['ui-ready']),
  };
}
