// Phase 1 RC real-browser checklist, automated where a browser can be driven
// (docs/audits/2026-12-17-phase1-rc/real-browser-checklist.md; run by playwright.real-browser.config.ts
// against a production build). Step ids (R1 …) are the checklist's. Every test records the
// document's scroll events from the first script and the console errors; nothing here listens to
// audio (audio-output-checklist.md stays a person's check).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectAttributionVisible, inspectAttribution } from '../support/attribution';
import { loopWholeScore } from '../support/endless-playback';

const REPO = path.resolve(import.meta.dirname, '../../../..');
const IMPORT = path.join(REPO, 'packages/music-engine/fixtures/import');
const MHD = path.join(REPO, 'packages/music-model/fixtures/v1');
const GP7 = path.join(REPO, 'packages/music-engine/fixtures/export/gp7');
const STUDIO = path.resolve(import.meta.dirname, '../fixtures');
const LONG = path.join(STUDIO, 'attribution-12-bars.musicxml');
const SHORT = path.join(STUDIO, 'guitar-and-piano.musicxml');
const REPEATS = Number(process.env.RC_REPEATS ?? 10);

const MUSICXML = [
  'mx01-notes-rests.musicxml',
  'mx02-meter-key.musicxml',
  'mx03-ties-tuplets.musicxml',
  'mx04-voices-staves.musicxml',
  'mx05-tempo-dynamics.musicxml',
  'mx06-articulations.musicxml',
  'mx07-repeats-navigation.musicxml',
  'mx08-guitar-tab.musicxml',
  'mx09-multiple-parts.musicxml',
  'mx10-grace-notes.musicxml',
  'mx11-percussion.musicxml',
  'mx12-transposing.musicxml',
  'mx13-lyrics-slur.musicxml',
  'mx14-compressed.mxl',
];
const MHD_FILES = [
  'band-repeats.mhd.json',
  'guitar-basic.mhd.json',
  'notation-semantics.mhd.json',
  'piano-grand-staff.mhd.json',
];
type Doc = { tracks: { name: string }[] };

/** The file's path and the tracks it must show (goldens and MHD fixtures). */
function e1(file: string): { source: string; tracks: string[] } {
  const doc: Doc = file.endsWith('.mhd.json')
    ? (JSON.parse(readFileSync(path.join(MHD, file), 'utf8')) as Doc)
    : (
        JSON.parse(
          readFileSync(
            path.join(IMPORT, 'expected', `${file.replace(/\.(musicxml|mxl)$/, '')}.json`),
            'utf8',
          ),
        ) as { document: Doc }
      ).document;
  return {
    source: file.endsWith('.mhd.json') ? path.join(MHD, file) : path.join(IMPORT, 'musicxml', file),
    tracks: doc.tracks.map((track) => track.name),
  };
}

/**
 * Console errors and uncaught page errors of the test. One message is set apart instead of failing
 * the test: Google Chrome (not Playwright's Chromium) requests `/favicon.ico`, which the app does
 * not have, and logs the 404 as a console error. It is recorded as an annotation (a finding of the
 * RC validation), matched by the message's own source URL, so no other 404 is hidden.
 */
function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  let favicon404 = 0;
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (/status of 404/.test(message.text()) && message.location().url.endsWith('/favicon.ico')) {
      favicon404 += 1;
      return;
    }
    errors.push(`console: ${message.text()} @ ${message.location().url}`);
  });
  return () => {
    if (favicon404 > 0) {
      test.info().annotations.push({ type: 'favicon-404', description: String(favicon404) });
    }
    return errors;
  };
}

/** Records every scroll of the document (from the first script of each navigation). */
async function recordScrolls(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { scrolls: number[] };
    w.scrolls = [];
    window.addEventListener('scroll', () => w.scrolls.push(window.scrollY), { passive: true });
  });
}
const scrollEvents = (page: Page) =>
  page.evaluate(() => (window as unknown as { scrolls: number[] }).scrolls.length);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

const status = (page: Page) => page.getByTestId('viewer-status');
const clock = (page: Page) => page.getByTestId('clock-state');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function expectReady(page: Page, name: string, tracks: string[]) {
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect(status(page)).toHaveText(
    `${name} is ready to play: ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}.`,
  );
  await expect(page.getByTestId('track-name')).toHaveText(tracks);
  await expect
    .poll(() => page.getByTestId('score').locator('svg path, svg text').count(), {
      timeout: 15_000,
    })
    .toBeGreaterThan(10);
}

/** alphaTab has placed its beat cursor (taller than its 1 px placeholder). */
async function cursorPlaced(page: Page) {
  await page.waitForFunction(() => {
    const cursor = document.querySelector('.at-cursor-beat');
    return cursor !== null && cursor.getBoundingClientRect().height > 2;
  });
}

/** Resolves after `count` animation frames. */
async function frames(page: Page, count: number) {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    count,
  );
}

/** The document's scroll position is unchanged for 10 consecutive frames. */
async function scrollSettled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = window.scrollY;
        let still = 0;
        const tick = () => {
          if (window.scrollY === last) still += 1;
          else {
            still = 0;
            last = window.scrollY;
          }
          if (still >= 10) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

const cursorSystemInWindow = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('.at-cursor-bar')?.getBoundingClientRect();
    return r !== undefined && r.top < window.innerHeight && r.bottom > 0;
  });

test.describe('R1 — E1 fixtures open, are drawn and play; opening does not scroll the page', () => {
  for (const file of [...MUSICXML, ...MHD_FILES]) {
    test(file, async ({ page }) => {
      const errors = collectErrors(page);
      await recordScrolls(page);
      const { source, tracks } = e1(file);
      await page.goto('/studio/local');
      await page.getByLabel('Score file').setInputFiles(source);
      await expectReady(page, file, tracks);
      await cursorPlaced(page);
      await frames(page, 20);
      expect(await scrollEvents(page), 'page scrolls while opening').toBe(0);

      await loopWholeScore(page, 1);
      // The start, as the Studio shows it: the bar at ready (checklist: Stop returns to the start).
      const startBar = await page.getByTestId('current-bar').textContent();
      await button(page, 'Play').click();
      await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
      await expect
        .poll(async () => Number(await clock(page).getAttribute('data-ms')), { timeout: 15_000 })
        .toBeGreaterThan(0);
      await button(page, 'Pause').click();
      await expect(clock(page)).toHaveAttribute('data-state', 'paused');
      await button(page, 'Play').click();
      await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
      await button(page, 'Stop').click();
      await expect(clock(page)).toHaveAttribute('data-state', 'stopped');
      // Back at the start bar. The clock's milliseconds are recorded, not compared: after Stop
      // alphaTab 1.9.0 may still report one output buffer (≈ 10.7 ms, e2e/studio-local.spec.ts),
      // and with the A–B loop on, Stop can land on the loop's start, which for a leading grace is
      // the lead-in on the audio clock (mx10: 62.5 ms, MUSIC_ENGINE.md §3.5 *Grace notes*).
      await expect(page.getByTestId('current-bar')).toHaveText(startBar ?? '');
      test.info().annotations.push({
        type: 'ms-after-stop',
        description: String(await clock(page).getAttribute('data-ms')),
      });
      expect(errors()).toEqual([]);
    });
  }
});

test('R2 — notation-semantics: slurs drawn, "ready" only with notation on screen', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    const w = window as unknown as { drawnAtReady: number[] };
    w.drawnAtReady = [];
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
  const { source, tracks } = e1('notation-semantics.mhd.json');
  await page.goto('/studio/local');
  await page.getByLabel('Score file').setInputFiles(source);
  await expectReady(page, 'notation-semantics.mhd.json', tracks);
  const atReady = await page.evaluate(
    () => (window as unknown as { drawnAtReady: number[] }).drawnAtReady,
  );
  expect(atReady.length).toBe(1);
  expect(atReady[0]).toBeGreaterThan(10);
  expect(errors()).toEqual([]);
});

test('R3 — Guitar Pro 7 files written by MusicHub open, are drawn and play', async ({ page }) => {
  const errors = collectErrors(page);
  for (const file of ['band.gp', 'synthetic-fingering.gp']) {
    await page.goto('/studio/local');
    await page.getByLabel('Score file').setInputFiles(path.join(GP7, file));
    await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    await expect(status(page)).toHaveText(new RegExp(`^${file.replace('.', '\\.')} is ready`));
    await expect
      .poll(() => page.getByTestId('score').locator('svg path, svg text').count())
      .toBeGreaterThan(10);
    await button(page, 'Play').click();
    await expect(clock(page)).toHaveAttribute('data-state', /^(waiting|playing)$/);
    await button(page, 'Stop').click();
    await expect(clock(page)).toHaveAttribute('data-state', 'stopped');
  }
  expect(errors()).toEqual([]);
});

test('R4 — switching files during loading: the last request wins; no page scroll', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await recordScrolls(page);
  await page.goto('/studio/local');
  const first = e1('mx09-multiple-parts.musicxml');
  await page.getByLabel('Score file').setInputFiles(first.source);
  await expectReady(page, 'mx09-multiple-parts.musicxml', first.tracks);
  for (let round = 0; round < 3; round += 1) {
    for (const file of ['band-repeats.mhd.json', 'guitar-basic.mhd.json']) {
      await page.getByLabel('Score file').setInputFiles(e1(file).source);
    }
    const last = e1('notation-semantics.mhd.json');
    await page.getByLabel('Score file').setInputFiles(last.source);
    await expectReady(page, 'notation-semantics.mhd.json', last.tracks);
    await cursorPlaced(page);
    await frames(page, 20);
    expect(await scrollY(page)).toBe(0);
  }
  expect(await scrollEvents(page), 'page scrolls during replacements').toBe(0);
  await button(page, 'Play').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await button(page, 'Stop').click();
  expect(errors()).toEqual([]);
});

test('R5 — a failed import keeps the open score and its session; without a score, the failed state', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await recordScrolls(page);
  await page.goto('/studio/local');
  const mx09 = e1('mx09-multiple-parts.musicxml');
  await page.getByLabel('Score file').setInputFiles(mx09.source);
  await expectReady(page, 'mx09-multiple-parts.musicxml', mx09.tracks);
  const cello = page.getByRole('group', { name: 'Cello mixer' });
  await cello.getByRole('button', { name: 'Mute' }).click();
  await page.getByRole('checkbox', { name: 'Show Cello' }).uncheck();
  const truncated = readFileSync(path.join(IMPORT, 'musicxml', 'mx01-notes-rests.musicxml')).slice(
    0,
    200,
  );
  for (const broken of [
    { name: 'broken.gp', mimeType: 'application/octet-stream', buffer: Buffer.from('not a score') },
    { name: 'broken.musicxml', mimeType: 'application/xml', buffer: truncated },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a score') },
  ]) {
    await page.getByLabel('Score file').setInputFiles(broken);
    await expect(page.getByTestId('viewer-error')).toContainText('The open score was not changed.');
    await expect(status(page)).toHaveAttribute('data-state', 'ready');
    await expect(cello.getByRole('button', { name: 'Muted' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Show Cello' })).not.toBeChecked();
  }
  expect(await scrollEvents(page)).toBe(0);

  await page.goto('/studio/local');
  await page.getByLabel('Score file').setInputFiles({
    name: 'broken.gp',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a score'),
  });
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  await expect(button(page, 'Play')).toBeDisabled();
  const mx01 = e1('mx01-notes-rests.musicxml');
  await page.getByLabel('Score file').setInputFiles(mx01.source);
  await expectReady(page, 'mx01-notes-rests.musicxml', mx01.tracks);
  // alphaTab logs its own failure for each deliberately broken Guitar Pro file it is asked to read;
  // only that message is expected here (counted), every other error fails the test.
  const all = errors();
  const importLogs = all.filter((e) =>
    e.startsWith('console: [AlphaTab][ScoreLoader] Score import failed'),
  );
  test
    .info()
    .annotations.push({ type: 'alphatab-import-log', description: String(importLogs.length) });
  expect(all.filter((e) => !importLogs.includes(e))).toEqual([]);
});

/** Corrupts the next N `alphaTab.renderScore` messages to the render worker (checklist R6). */
async function renderFault(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { failRenders: number; corrupted: number; sent: number };
    w.failRenders = 0;
    w.corrupted = 0;
    w.sent = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      ...rest: [StructuredSerializeOptions?]
    ) {
      const m = message as { cmd?: string; score?: unknown } | null;
      if (m?.cmd === 'alphaTab.renderScore' && m.score != null) w.sent += 1;
      if (w.failRenders > 0 && m?.cmd === 'alphaTab.renderScore' && m.score != null) {
        w.failRenders -= 1;
        w.corrupted += 1;
        return post.call(this, { ...m, score: new Uint8Array([0xff, 0x00, 0x13, 0x37]) }, ...rest);
      }
      return post.call(this, message, ...rest);
    } as typeof Worker.prototype.postMessage;
  });
}
const failNextRenders = (page: Page, n: number) =>
  page.evaluate((count) => {
    (window as unknown as { failRenders: number }).failRenders = count;
  }, n);

test('R6 — a render that fails in the worker: failure shown, previous score restored, Try again works from the keyboard', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await renderFault(page);
  await page.goto('/studio/local');
  const semantics = e1('notation-semantics.mhd.json');
  await failNextRenders(page, 1);
  await page.getByLabel('Score file').setInputFiles(semantics.source);
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'The score could not be drawn. Try opening the file again.',
  );
  expect(await page.evaluate(() => (window as unknown as { corrupted: number }).corrupted)).toBe(1);
  const retry = button(page, 'Try again');
  await retry.focus();
  await page.keyboard.press('Enter');
  await expectReady(page, 'notation-semantics.mhd.json', semantics.tracks);
  await expect(page.getByLabel('Score file')).toBeFocused();

  const guitar = e1('guitar-basic.mhd.json');
  await page.getByLabel('Score file').setInputFiles(guitar.source);
  await expectReady(page, 'guitar-basic.mhd.json', guitar.tracks);
  await failNextRenders(page, 1);
  await page.getByLabel('Score file').setInputFiles(semantics.source);
  await expect(page.getByTestId('viewer-error')).toContainText('The previous score was restored.', {
    timeout: 30_000,
  });
  await expectReady(page, 'guitar-basic.mhd.json', guitar.tracks);
  // Only the deliberately corrupted renders may log errors.
  expect(errors().filter((e) => !/alphaTab|could not be drawn|render/i.test(e))).toEqual([]);
});

test('R7 — a score area without width: nothing reported ready until it has one', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await renderFault(page);
  await page.goto('/studio/local');
  await page.addStyleTag({ content: '.studio-score-scroll { display: none !important; }' });
  const semantics = e1('notation-semantics.mhd.json');
  await page.getByLabel('Score file').setInputFiles(semantics.source);
  await expect(status(page)).toHaveAttribute('data-state', 'loading');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await frames(page, 2);
  expect(await page.evaluate(() => (window as unknown as { sent: number }).sent)).toBe(0);
  await expect(status(page)).toHaveAttribute('data-state', 'loading');
  await page.addStyleTag({ content: '.studio-score-scroll { display: block !important; }' });
  await expectReady(page, 'notation-semantics.mhd.json', semantics.tracks);
  expect(await page.evaluate(() => (window as unknown as { sent: number }).sent)).toBe(1);
  expect(errors()).toEqual([]);
});

test('R11 — attribution in the dark and light themes on the light paper; notices served', async ({
  page,
  request,
}) => {
  const errors = collectErrors(page);
  for (const theme of ['dark', 'light'] as const) {
    await page.goto('/studio/local');
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.getByLabel('Score file').setInputFiles(LONG);
    await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    await expect
      .poll(async () => (await inspectAttribution(page)).outlines, { timeout: 30_000 })
      .toBeGreaterThan(0);
    await expectAttributionVisible(page);
    await test.info().attach(`attribution-${theme}`, {
      body: await page.getByTestId('score').screenshot(),
      contentType: 'image/png',
    });
  }
  await page.goto('/legal/notices');
  for (const name of ['alphaTab 1.9.0', 'Bravura', 'SONiVOX SoundFont']) {
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  }
  for (const file of ['MUSICHUB-MODIFICATIONS.patch', 'alphaTab.core.mjs']) {
    const response = await request.get(`/alphatab/1.9.0/${file}`);
    expect(response.status(), file).toBe(200);
  }
  expect(errors()).toEqual([]);
});

/**
 * Loads LONG at 1280 × 600 and measures the first system's top at ready and how far the layout
 * above the score moves when the score becomes ready.
 */
async function firstSystemGeometry(page: Page) {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.addInitScript(() => {
    const w = window as unknown as { loadingTop: number | null };
    w.loadingTop = null;
    new MutationObserver(() => {
      const s = document.querySelector('[data-testid=viewer-status]');
      const score = document.querySelector('[data-testid=score]');
      if (w.loadingTop === null && s?.getAttribute('data-state') === 'loading' && score) {
        w.loadingTop = score.getBoundingClientRect().top + window.scrollY;
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
  });
  await page.goto('/studio/local');
  await page.getByLabel('Score file').setInputFiles(LONG);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await cursorPlaced(page);
  const g = await page.evaluate(() => ({
    loadingTop: (window as unknown as { loadingTop: number | null }).loadingTop,
    readyTop: document.querySelector('[data-testid=score]')?.getBoundingClientRect().top ?? null,
    system: document.querySelector('.at-cursor-bar')?.getBoundingClientRect().top ?? null,
  }));
  if (g.loadingTop === null || g.readyTop === null || g.system === null) {
    throw new Error('the load was not observed');
  }
  return { system: g.system, shift: g.loadingTop - g.readyTop };
}

async function replaceWith(page: Page, file: string) {
  await page.getByLabel('Score file').setInputFiles(file);
  await expect(status(page)).toHaveText(
    new RegExp(`^${path.basename(file).replace('.', '\\.')} is ready to play`),
    { timeout: 30_000 },
  );
  await cursorPlaced(page);
  await frames(page, 30);
}

test.describe('Scroll lifecycle (PRs #79, #81): loading never scrolls; Play, following, pause, manual scroll and seek', () => {
  for (const placement of ['borderline', 'below', 'in view (1280 × 720)'] as const) {
    for (let run = 1; run <= REPEATS; run += 1) {
      test(`${placement} — run ${run}`, async ({ page }) => {
        test.setTimeout(150_000);
        const errors = collectErrors(page);
        let height = 720;
        if (placement !== 'in view (1280 × 720)') {
          const g = await firstSystemGeometry(page);
          expect(g.shift, 'the layout above the score moves at ready').toBeGreaterThan(1);
          height = Math.round(
            placement === 'borderline' ? g.system + Math.min(g.shift / 2, 15) : g.system - 60,
          );
        }
        await page.setViewportSize({ width: 1280, height });
        await recordScrolls(page);

        // Opening, ready and two replacements: no scroll at any point.
        await page.goto('/studio/local');
        await replaceWith(page, LONG);
        expect(await scrollY(page)).toBe(0);
        await replaceWith(page, SHORT);
        await replaceWith(page, LONG);
        expect(await scrollY(page)).toBe(0);
        expect(await scrollEvents(page), 'page scrolls while loading or replacing').toBe(0);

        // Play: a system in the window stays; one below the window is brought into view.
        const inWindow = await cursorSystemInWindow(page);
        expect(inWindow).toBe(placement !== 'below');
        await button(page, 'Play').click();
        await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
        if (inWindow) {
          await frames(page, 20);
          expect(await scrollY(page)).toBe(0);
        } else {
          await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
        }
        // Following: the page moves on to a later system while playing.
        const beforeFollow = await scrollY(page);
        await expect.poll(() => scrollY(page), { timeout: 25_000 }).toBeGreaterThan(beforeFollow);
        await scrollSettled(page);
        expect(await cursorSystemInWindow(page)).toBe(true);

        // Pause with the cursor in view: the page stays.
        await button(page, 'Pause').click();
        await expect(clock(page)).toHaveAttribute('data-state', 'paused');
        const atPause = await scrollY(page);
        await frames(page, 20);
        expect(await scrollY(page)).toBe(atPause);

        // Manual scrolling while paused stays where the user put it.
        await page.mouse.move(640, Math.round(height / 2));
        await page.mouse.wheel(0, -200);
        await expect.poll(() => scrollY(page)).toBeLessThan(atPause);
        await scrollSettled(page);
        const manual = await scrollY(page);
        await frames(page, 20);
        expect(await scrollY(page)).toBe(manual);

        // Seeking while paused moves the position, not the page; Play then follows the cursor.
        await page.getByTestId('go-to-bar').fill('2');
        await page.getByTestId('go-to-bar').press('Enter');
        await expect(page.getByTestId('current-bar')).toHaveText('Bar 2');
        await frames(page, 20);
        expect(await scrollY(page)).toBe(manual);
        await button(page, 'Play').click();
        await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
        await expect.poll(() => cursorSystemInWindow(page), { timeout: 25_000 }).toBe(true);
        await button(page, 'Stop').click();
        expect(errors()).toEqual([]);
      });
    }
  }
});
