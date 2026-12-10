import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { MhdDocument } from '@musichub/music-model';
import type { LoadPaintRecord } from '../src/lib/perf/load-paint';
import {
  enableLoadPaint,
  intervals,
  loadStaged,
  records,
  settle,
  stageDocument,
  stats,
  waitForBridge,
} from './support/load-paint';

// S3 browser benchmark: document-load-to-first-painted-frame on `/studio/local` (S3 audit §16).
// NOT edit-to-painted-frame (A9): there is no editor-core or RenderScheduler yet.
//
// Runs only with `S3_BROWSER_BENCH=1` and the fixtures written by
// `S3_BROWSER_FIXTURES=1 pnpm --filter @musichub/music-engine exec vitest run src/browser/s3-load-fixtures.test.ts`.
// Per browser project and scenario: a fresh page; its first load is the cold sample (it also
// creates the alphaTab API, its workers and fonts), then `warmup` loads, then `measured` loads of
// the same document, each from a known state (the previous load presented, two frames, page at the
// top). One more scenario opens a MusicXML file through the file input (import included).
// Raw records and summaries go to `e2e/results/s3-load/session-<S3_SESSION>-<project>.json`.
// Playwright's Chromium, Firefox and WebKit builds, not Google Chrome, a Firefox release or Safari.

const BENCH = process.env.S3_BROWSER_BENCH === '1';
const SESSION = process.env.S3_SESSION ?? 'local';
const QUICK = process.env.S3_QUICK === '1';
const FIXTURES = path.resolve(import.meta.dirname, '.generated/s3-load');
const RESULTS = path.resolve(import.meta.dirname, 'results/s3-load');
const FILE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');

type Fixture = { name: string; generator: string; bars: number; tracks: number; sha256: string };

const PLAN: Record<string, { warmup: number; measured: number }> = {
  small: { warmup: 5, measured: 30 },
  typical: { warmup: 5, measured: 30 },
  large: { warmup: 3, measured: 20 },
  'stress-400': { warmup: 2, measured: 12 },
  'stress-600': { warmup: 2, measured: 10 },
  file: { warmup: 3, measured: 20 },
};
const counts = (name: string) => {
  const plan = PLAN[name] ?? { warmup: 2, measured: 10 };
  return QUICK ? { warmup: 1, measured: 2 } : plan;
};

function summarise(measured: LoadPaintRecord[]) {
  const ok = measured.filter((r) => r.outcome === 'measured');
  const keys = Object.keys(intervals(ok[0] ?? measured[0] ?? ({} as LoadPaintRecord)));
  return Object.fromEntries(
    keys.map((key) => [
      key,
      stats(ok.map((r) => intervals(r)[key]).filter((v): v is number => v !== undefined)),
    ]),
  );
}

async function fresh(page: Page) {
  await enableLoadPaint(page);
  await page.goto('/studio/local');
  await waitForBridge(page);
}

test.describe('S3 browser load benchmark', () => {
  test.skip(!BENCH, 'S3_BROWSER_BENCH=1 runs the benchmark');
  test.describe.configure({ mode: 'serial' });

  test('document-load-to-first-painted-frame', async ({ page, browser }, info) => {
    test.setTimeout(3_600_000);
    const manifestFile = path.join(FIXTURES, 'manifest.json');
    if (!existsSync(manifestFile)) {
      throw new Error(`No fixtures at ${FIXTURES}: run S3_BROWSER_FIXTURES=1 first (see header)`);
    }
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as Fixture[];
    const scenarios: Record<string, unknown>[] = [];

    for (const fixture of manifest) {
      const doc = JSON.parse(
        readFileSync(path.join(FIXTURES, `${fixture.name}.mhd.json`), 'utf8'),
      ) as MhdDocument;
      expect(doc.masterBars.length, fixture.name).toBe(fixture.bars);
      expect(doc.tracks.length, fixture.name).toBe(fixture.tracks);
      await fresh(page);
      await stageDocument(page, doc);
      const { warmup, measured } = counts(fixture.name);
      const all: LoadPaintRecord[] = [];
      for (let i = 0; i < 1 + warmup + measured; i++) {
        await settle(page);
        all.push(await loadStaged(page, `${fixture.name} #${i}`));
      }
      const [cold, ...rest] = all;
      const warm = rest.slice(0, warmup);
      const samples = rest.slice(warmup);
      scenarios.push({
        ...fixture,
        path: 'MHD document → viewer load path (controller.load → renderScore → alphaTab)',
        warmup,
        measuredCount: measured,
        failures: samples.filter((r) => r.outcome !== 'measured').map((r) => r.outcome),
        summary: summarise(samples),
        cold,
        warmupRecords: warm,
        records: samples,
      });
    }

    // A file through the file input: import + load (the user's path for importable files).
    {
      await fresh(page);
      const { warmup, measured } = counts('file');
      const before = (await records(page)).length;
      for (let i = 0; i < 1 + warmup + measured; i++) {
        await settle(page);
        // A new input event each time (the same file chosen again).
        await page.getByTestId('file-input').setInputFiles([]);
        await page.getByTestId('file-input').setInputFiles(FILE);
        await expect
          .poll(async () => (await records(page)).length, { timeout: 60_000 })
          .toBe(before + i + 1);
      }
      const all = (await records(page)).slice(before);
      const [cold, ...rest] = all;
      const samples = rest.slice(warmup);
      scenarios.push({
        name: 'file',
        generator: 'e2e/fixtures/attribution-12-bars.musicxml through the file input',
        path: 'file input → importScore → viewer load path',
        warmup,
        measuredCount: measured,
        failures: samples.filter((r) => r.outcome !== 'measured').map((r) => r.outcome),
        summary: summarise(samples),
        cold,
        warmupRecords: rest.slice(0, warmup),
        records: samples,
      });
    }

    const viewport = page.viewportSize();
    const environment = {
      session: SESSION,
      quick: QUICK,
      date: new Date().toISOString(),
      project: info.project.name,
      browser: browser.browserType().name(),
      browserVersion: browser.version(),
      userAgent: await page.evaluate(() => navigator.userAgent),
      viewport,
      devicePixelRatio: await page.evaluate(() => window.devicePixelRatio),
      headless: true,
      playwright: info.config.version,
      os: `${os.type()} ${os.release()} ${os.arch()}`,
      cpu: os.cpus()[0]?.model,
      cpus: os.cpus().length,
      commit: execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(),
      dirty: execSync('git status --porcelain', { encoding: 'utf8' }).trim() !== '',
    };
    mkdirSync(RESULTS, { recursive: true });
    const file = path.join(
      RESULTS,
      `session-${SESSION}${QUICK ? '-quick' : ''}-${info.project.name}.json`,
    );
    writeFileSync(file, `${JSON.stringify({ environment, scenarios }, null, 2)}\n`);
    for (const scenario of scenarios) {
      const summary = scenario.summary as Record<string, { median: number; p95: number } | null>;
      const primary = summary.loadToViewportPresented;
      console.log(
        `${info.project.name} ${String(scenario.name)}: load→viewport presented ${primary ? `${primary.median.toFixed(0)} / p95 ${primary.p95.toFixed(0)} ms` : 'n/a'}`,
      );
    }
  });
});
