import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { loopWholeScore } from './support/endless-playback';
import { waitForScoreSettled } from './support/score-settled';

// Browser render reliability (D-2 and D-3; docs/audits/2026-12-16-phase1-closure-decision-package.md
// §16; MUSIC_ENGINE.md §5 *Render readiness*), in Playwright Chromium, Firefox and WebKit (WebKit
// is not Safari):
// - D-2: the notation-semantics fixture (cross-voice and cross-staff slurs whose start alphaTab
//   visits after their end) opens, is drawn with its slurs, and plays.
// - D-3: the Studio reports "ready" only once the notation is drawn; a render that fails in
//   alphaTab's render worker fails the load (danger Alert, no stale notation shown), offers Try
//   again, and leaves a committed score in place; the latest request wins.
//
// The failing render is a real one: an init script corrupts the next `alphaTab.renderScore`
// message the page posts to the render worker (the score bytes), so the worker's own decoder throws
// and alphaTab's `alphaTab.error` message crosses the real worker boundary. No app hook is used
// for it, and nothing waits on a timeout or on missing SVG to infer the failure.
const MHD = path.resolve(import.meta.dirname, '../../../packages/music-model/fixtures/v1');
const SEMANTICS = path.join(MHD, 'notation-semantics.mhd.json');
const GUITAR = path.join(MHD, 'guitar-basic.mhd.json');
const SEMANTICS_DOC = JSON.parse(readFileSync(SEMANTICS, 'utf8')) as {
  meta: { title: string };
  tracks: { name: string; slurs?: unknown[] }[];
};
const SEMANTICS_TITLE = SEMANTICS_DOC.meta.title;
const TRACKS = SEMANTICS_DOC.tracks.map((track) => track.name);
const SLURS = SEMANTICS_DOC.tracks.reduce((n, track) => n + (track.slurs?.length ?? 0), 0);
const LOAD_FAILED = 'The score could not be drawn. Try opening the file again.';

const status = (page: Page) => page.getByTestId('viewer-status');
const score = (page: Page) => page.getByTestId('score');
const alert = (page: Page) => page.getByTestId('viewer-error');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const drawnCount = (page: Page) => score(page).locator('svg path, svg text').count();

/**
 * Installs the render-worker fault (inactive until `failNextRenders`) and a recorder of how much
 * notation was drawn at the moment the status became `ready` (a MutationObserver callback runs
 * before the page can paint the new status).
 */
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as {
      failRenders: number;
      corrupted: number;
      sentRenders: number;
      drawnAtReady: number[];
    };
    w.failRenders = 0;
    w.corrupted = 0;
    w.sentRenders = 0;
    w.drawnAtReady = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      ...rest: [StructuredSerializeOptions?]
    ) {
      const m = message as { cmd?: string; score?: unknown } | null;
      if (m?.cmd === 'alphaTab.renderScore' && m.score != null) w.sentRenders += 1;
      if (w.failRenders > 0 && m?.cmd === 'alphaTab.renderScore' && m.score != null) {
        w.failRenders -= 1;
        w.corrupted += 1;
        // Not a score alphaTab can decode: its worker throws while rebuilding the Score.
        return post.call(this, { ...m, score: new Uint8Array([0xff, 0x00, 0x13, 0x37]) }, ...rest);
      }
      return post.call(this, message, ...rest);
    } as typeof Worker.prototype.postMessage;
    // One record per transition to `ready`.
    let wasReady = false;
    new MutationObserver(() => {
      const state = document
        .querySelector('[data-testid="viewer-status"]')
        ?.getAttribute('data-state');
      if (state === 'ready' && !wasReady) {
        w.drawnAtReady.push(
          document.querySelectorAll(
            '[data-testid="score"] svg path, [data-testid="score"] svg text',
          ).length,
        );
      }
      wasReady = state === 'ready';
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
  });
}

const failNextRenders = (page: Page, count: number) =>
  page.evaluate((n) => {
    (window as unknown as { failRenders: number }).failRenders = n;
  }, count);
const corrupted = (page: Page) =>
  page.evaluate(() => (window as unknown as { corrupted: number }).corrupted);
const sentRenders = (page: Page) =>
  page.evaluate(() => (window as unknown as { sentRenders: number }).sentRenders);
const drawnAtReady = (page: Page) =>
  page.evaluate(() => (window as unknown as { drawnAtReady: number[] }).drawnAtReady);

async function open(page: Page, file: string) {
  await page.getByLabel('Score file').setInputFiles(file);
}

async function expectReady(page: Page, name: string, tracks: string[]) {
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect(status(page)).toHaveText(
    `${name} is ready to play: ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}.`,
  );
  await expect(page.getByTestId('track-name')).toHaveText(tracks);
  await expect(score(page).locator('svg').first()).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await instrument(page);
  await page.goto('/studio/local');
});

test('notation-semantics opens, is drawn with its slurs before "ready", and plays', async ({
  page,
}, testInfo) => {
  // The same document without its slurs, for the slur count below.
  const noSlurs = testInfo.outputPath('notation-semantics-no-slurs.mhd.json');
  writeFileSync(
    noSlurs,
    JSON.stringify({
      ...SEMANTICS_DOC,
      // MHD has no empty `slurs` array: the member is left out.
      tracks: SEMANTICS_DOC.tracks.map((track) => {
        const copy = { ...track };
        delete copy.slurs;
        return copy;
      }),
    }),
  );

  await open(page, SEMANTICS);
  await expectReady(page, 'notation-semantics.mhd.json', TRACKS);
  await expect(alert(page)).toHaveCount(0);
  // "ready" was reported with notation already in the page, never before it.
  const [atReady] = await drawnAtReady(page);
  expect(atReady).toBeGreaterThan(10);
  await waitForScoreSettled(page);
  const withSlurs = await drawnCount(page);

  // Slurs drawn: the same document without its slurs draws at least one path fewer per slur.
  await open(page, noSlurs);
  await expectReady(page, 'notation-semantics-no-slurs.mhd.json', TRACKS);
  await waitForScoreSettled(page);
  expect(withSlurs - (await drawnCount(page))).toBeGreaterThanOrEqual(SLURS);

  // Plays: Play, Pause, Stop on the fixture itself.
  await open(page, SEMANTICS);
  await expectReady(page, 'notation-semantics.mhd.json', TRACKS);
  await waitForScoreSettled(page);
  await loopWholeScore(page, 1);
  const clock = page.getByTestId('clock-state');
  await button(page, 'Play').click();
  await expect(clock).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await expect
    .poll(async () => Number(await clock.getAttribute('data-ms')), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await button(page, 'Pause').click();
  await expect(clock).toHaveAttribute('data-state', 'paused');
  await button(page, 'Stop').click();
  await expect(clock).toHaveAttribute('data-state', 'stopped');
});

test('a render that fails in the worker shows the failure, no notation, and Try again recovers', async ({
  page,
}) => {
  await failNextRenders(page, 1);
  await open(page, SEMANTICS);
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  expect(await corrupted(page)).toBe(1);
  await expect(alert(page)).toContainText(LOAD_FAILED);
  expect(await drawnAtReady(page)).toEqual([]); // never reported ready
  // No stale notation: the player's content is hidden and out of the accessibility tree.
  await expect(score(page)).toBeHidden();
  await expect(page.locator('.studio-score-scroll')).toHaveAttribute('aria-hidden', 'true');
  await expect(button(page, 'Play')).toBeDisabled();

  // Try again: the same document, now drawn.
  await button(page, 'Try again').click();
  await expectReady(page, 'notation-semantics.mhd.json', TRACKS);
  await expect(alert(page)).toHaveCount(0);
  const [atReady] = await drawnAtReady(page);
  expect(atReady).toBeGreaterThan(10);
});

test('after a failed render another file opens normally', async ({ page }) => {
  await failNextRenders(page, 1);
  await open(page, SEMANTICS);
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  await open(page, GUITAR);
  await expectReady(page, 'guitar-basic.mhd.json', ['Guitar']);
  await expect(alert(page)).toHaveCount(0);
  await expect(button(page, 'Try again')).toHaveCount(0);
});

test('a failed render keeps the committed score: it is restored and stays intact', async ({
  page,
}) => {
  await open(page, GUITAR);
  await expectReady(page, 'guitar-basic.mhd.json', ['Guitar']);
  await waitForScoreSettled(page);
  const before = await drawnCount(page);

  await failNextRenders(page, 1);
  await open(page, SEMANTICS);
  await expect(alert(page)).toContainText(`${LOAD_FAILED} The previous score was restored.`, {
    timeout: 30_000,
  });
  expect(await corrupted(page)).toBe(1);
  await expectReady(page, 'guitar-basic.mhd.json', ['Guitar']);
  await waitForScoreSettled(page);
  expect(await drawnCount(page)).toBe(before);
  // The restored score plays.
  await loopWholeScore(page, 1);
  await button(page, 'Play').click();
  await expect(page.getByTestId('clock-state')).toHaveAttribute('data-state', 'playing', {
    timeout: 15_000,
  });
  await button(page, 'Stop').click();
});

test('latest request wins: a failing render overtaken by a newer file changes nothing', async ({
  page,
}) => {
  // The failing attempt's result is held (test seam gate) until the newer file is open.
  await page.evaluate((title) => {
    const w = window as unknown as {
      __MUSICHUB_TEST_LOADS__?: { gate?: Record<string, Promise<void>> };
      releaseGate?: () => void;
    };
    w.__MUSICHUB_TEST_LOADS__ = {
      gate: {
        [title]: new Promise<void>((resolve) => {
          w.releaseGate = resolve;
        }),
      },
    };
  }, SEMANTICS_TITLE);
  await failNextRenders(page, 1);
  await open(page, SEMANTICS);
  await expect.poll(() => corrupted(page)).toBe(1);
  await open(page, GUITAR);
  await expectReady(page, 'guitar-basic.mhd.json', ['Guitar']);
  await page.evaluate(() => (window as unknown as { releaseGate: () => void }).releaseGate());
  // Let the released result run and React commit anything it caused (one frame, no timer).
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  // The overtaken failure never reaches the Studio.
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(alert(page)).toHaveCount(0);
  await expect(button(page, 'Try again')).toHaveCount(0);
  await expectReady(page, 'guitar-basic.mhd.json', ['Guitar']);
});

test('Try again works from the keyboard and keeps focus in the Studio', async ({ page }) => {
  await failNextRenders(page, 1);
  await open(page, SEMANTICS);
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  const retry = button(page, 'Try again');
  // Outside the Alert (its text is only the failure), described by it.
  await expect(alert(page)).toHaveText(LOAD_FAILED);
  await expect(retry).toHaveAttribute(
    'aria-describedby',
    (await alert(page).getAttribute('id')) ?? '',
  );
  await retry.focus();
  await page.keyboard.press('Enter');
  await expectReady(page, 'notation-semantics.mhd.json', TRACKS);
  await expect(page.getByLabel('Score file')).toBeFocused();
});

test('a score area without width: nothing is sent or reported ready until it has one', async ({
  page,
}) => {
  // Not reachable in the Studio's own layout (the score area is never display: none); this
  // checks the engine's render gate in a real browser (MUSIC_ENGINE.md §5 *Render readiness*).
  await page.addStyleTag({ content: '.studio-score-scroll { display: none !important; }' });
  await open(page, SEMANTICS);
  await expect(status(page)).toHaveAttribute('data-state', 'loading');
  // Once the fonts are loaded alphaTab could render; with width 0 the gate still holds the send.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  expect(await sentRenders(page)).toBe(0);
  await expect(status(page)).toHaveAttribute('data-state', 'loading');
  expect(await drawnAtReady(page)).toEqual([]);

  await page.addStyleTag({ content: '.studio-score-scroll { display: block !important; }' });
  await expectReady(page, 'notation-semantics.mhd.json', TRACKS);
  expect(await sentRenders(page)).toBe(1);
  const [atReady] = await drawnAtReady(page);
  expect(atReady).toBeGreaterThan(10);
});

test('the notation leaves the window after its layout and before it is drawn: the load still becomes ready', async ({
  page,
}) => {
  // alphaTab draws a part only when an IntersectionObserver reports it on screen. In CI (WebKit,
  // 2026-12-27) the page above the score grew between alphaTab's layout and that report: the part
  // the load waited for was then below the window, was never drawn, and the Studio stayed at
  // "Opening …" for good. Here the page moves the score out of the window exactly then, once: the
  // reports made before the move are dropped, and the browser reports the parts off screen after it.
  await page.addInitScript(() => {
    const w = window as unknown as { moveScoreAway: boolean; movedAway: number };
    w.moveScoreAway = false;
    w.movedAway = 0;
    const Native = window.IntersectionObserver;
    window.IntersectionObserver = class extends Native {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super((entries, observer) => {
          const undrawn = entries.some((entry) => {
            const part = entry.target as Element & {
              layoutResultId?: string;
              renderedResultId?: string;
            };
            return part.layoutResultId !== undefined && part.renderedResultId === undefined;
          });
          if (w.moveScoreAway && undrawn && entries.some((entry) => entry.isIntersecting)) {
            if (w.movedAway === 0) {
              const score = document.querySelector<HTMLElement>('[data-testid="score"]');
              if (score) score.style.marginTop = '3000px';
            }
            w.movedAway += 1;
            return;
          }
          callback(entries, observer);
        }, options);
      }
    };
  });
  await page.goto('/studio/local');
  await expect(status(page)).toHaveAttribute('data-state', 'idle');
  await page.getByLabel('Score file').setInputFiles(GUITAR);
  await expect(status(page)).toHaveText(/^guitar-basic\.mhd\.json is ready to play/, {
    timeout: 30_000,
  });
  await page.evaluate(() => {
    (window as unknown as { moveScoreAway: boolean }).moveScoreAway = true;
  });
  await page.getByLabel('Score file').setInputFiles(SEMANTICS);
  await expect(status(page)).toHaveText(/^notation-semantics\.mhd\.json is ready to play/, {
    timeout: 15_000,
  });
  expect(
    await page.evaluate(() => (window as unknown as { movedAway: number }).movedAway),
  ).toBeGreaterThan(0);

  // Back on screen, the notation is drawn as usual.
  await page.evaluate(() => {
    (window as unknown as { moveScoreAway: boolean }).moveScoreAway = false;
    document
      .querySelector<HTMLElement>('[data-testid="score"]')
      ?.style.removeProperty('margin-top');
  });
  await expect.poll(() => drawnCount(page)).toBeGreaterThan(10);
  await expect(alert(page)).toHaveCount(0);
});

test('horizontal layout: a part inside the window but clipped by the score pane does not hold the load up', async ({
  page,
}) => {
  // The pane is narrower than the window. The window is sized so that the second part of the line
  // starts between the pane's right edge and the window's: alphaTab does not draw it (it is not
  // visible), so the load must not wait for it.
  const TWELVE_BARS = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');
  const partsAndPane = () =>
    page.evaluate(() => ({
      width: window.innerWidth,
      paneRight: document.querySelector('.studio-score-scroll')?.getBoundingClientRect().right ?? 0,
      starts: Array.from(document.querySelectorAll('.at-surface > div'), (part) =>
        Math.round(part.getBoundingClientRect().left),
      ),
    }));
  const hiddenPart = async () => {
    const { width, paneRight, starts } = await partsAndPane();
    return starts.some((start) => start > paneRight && start < width);
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/studio/local');
  await expect(status(page)).toHaveAttribute('data-state', 'idle');
  await page.getByLabel('Score file').setInputFiles(TWELVE_BARS);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await page.getByTestId('layout-horizontal').check();
  await expect
    .poll(async () => Math.max(...(await partsAndPane()).starts), { timeout: 15_000 })
    .toBeGreaterThan(1280);
  const { width, paneRight, starts } = await partsAndPane();
  const second = Math.max(...starts);
  await page.setViewportSize({
    width: Math.round(second + (width - paneRight) / 2),
    height: 900,
  });
  await expect.poll(hiddenPart, { timeout: 15_000 }).toBe(true);

  await page.getByLabel('Score file').setInputFiles(GUITAR);
  await expect(status(page)).toHaveText(/^guitar-basic\.mhd\.json is ready to play/, {
    timeout: 15_000,
  });
  await page.getByLabel('Score file').setInputFiles(TWELVE_BARS);
  await expect(status(page)).toHaveText(/^attribution-12-bars\.musicxml is ready to play/, {
    timeout: 15_000,
  });
  expect(await hiddenPart()).toBe(true);
});
