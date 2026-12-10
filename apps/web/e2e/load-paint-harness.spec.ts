import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { MhdDocument } from '@musichub/music-model';
import {
  enableLoadPaint,
  loadStaged,
  records,
  settle,
  stageDocument,
  waitForBridge,
} from './support/load-paint';

// The load-to-first-painted-frame probe (src/lib/perf; S3 audit §16) on the real `/studio/local`
// path: a file opened through the file input (import, PlaybackController load, alphaTab render)
// and an MHD document through the same load function. It checks that the probe measures the real
// rendered score and returns valid, ordered records; it asserts no latency. Playwright's Chromium,
// Firefox and WebKit builds, not Google Chrome, a Firefox release or Safari.

const FILE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');
const SMALL = JSON.parse(
  readFileSync(
    path.resolve(
      import.meta.dirname,
      '../../../packages/music-model/fixtures/v1/band-repeats.mhd.json',
    ),
    'utf8',
  ),
) as MhdDocument;

async function openPage(page: Page) {
  await enableLoadPaint(page);
  await page.goto('/studio/local');
  await waitForBridge(page);
}

const ORDER = [
  'load-start',
  'render-requested',
  'render-started',
  'layout-finished',
  'render-finished',
] as const;

test('without the flag the probe is not installed', async ({ page }) => {
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(FILE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  expect(await page.evaluate(() => 'musichubPerf' in window || '__musichubPerf' in window)).toBe(
    false,
  );
});

test('a file opened through the file input: one measured record of the rendered score', async ({
  page,
}) => {
  await openPage(page);
  await page.getByTestId('file-input').setInputFiles(FILE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await expect.poll(async () => (await records(page)).length, { timeout: 30_000 }).toBe(1);
  const [record] = await records(page);
  if (!record) throw new Error('no record');
  expect(record).toMatchObject({
    outcome: 'measured',
    scenario: 'file:attribution-12-bars.musicxml',
    generation: 1,
  });
  const m = record.marks;
  expect(m['import-start']).toBeLessThanOrEqual(m['import-done'] ?? NaN);
  expect(m['import-done']).toBeLessThanOrEqual(m['load-start'] ?? NaN);
  for (let i = 1; i < ORDER.length; i++) {
    expect(m[ORDER[i - 1] as (typeof ORDER)[number]]).toBeLessThanOrEqual(
      m[ORDER[i] as (typeof ORDER)[number]] ?? NaN,
    );
  }
  expect(record.partialsCommitted).toBeGreaterThan(0);
  expect(m['first-partial']).toBeLessThanOrEqual(m['viewport-rendered'] ?? NaN);
  for (const frame of ['firstNotation', 'viewport', 'ready'] as const) {
    const boundary = record.frames[frame];
    expect(boundary, frame).toBeDefined();
    expect(boundary?.committed).toBeLessThanOrEqual(boundary?.nextFrame ?? NaN);
    expect(boundary?.nextFrame).toBeLessThan(boundary?.presented ?? NaN);
  }
  expect(record.loadToViewportPresented).toBeGreaterThan(0);
  // The record belongs to the score the page shows: its drawn parts are in the page.
  expect(await page.locator('.at-surface svg').count()).toBeGreaterThan(0);
});

test('documents through the bridge: generations follow the loads; a superseded load is not measured', async ({
  page,
}) => {
  await openPage(page);
  await stageDocument(page, SMALL);
  const first = await loadStaged(page, 'small 1');
  expect(first).toMatchObject({ outcome: 'measured', generation: 1, scenario: 'small 1' });
  expect(first.marks['import-start']).toBeUndefined(); // no file, no import
  await settle(page);
  const second = await loadStaged(page, 'small 2');
  expect(second).toMatchObject({ outcome: 'measured', generation: 2 });
  await settle(page);
  // Two loads at once: the first is superseded and never reported as measured.
  const [early, late] = await page.evaluate(() => {
    const w = window as unknown as {
      __musichubPerf: { loadDocument(d: unknown, s: string): Promise<unknown> };
      __benchDocument: unknown;
    };
    return Promise.all([
      w.__musichubPerf.loadDocument(w.__benchDocument, 'early'),
      w.__musichubPerf.loadDocument(w.__benchDocument, 'late'),
    ]);
  });
  expect(early).toMatchObject({ outcome: 'superseded', scenario: 'early' });
  expect(late).toMatchObject({ outcome: 'measured', scenario: 'late', generation: 4 });
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready');
  expect((await records(page)).map((r) => r.outcome)).toEqual([
    'measured',
    'measured',
    'superseded',
    'measured',
  ]);
});
