import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { waitForScoreSettled } from './support/score-settled';

// Overlapping score replacements in `/studio/local` (MUSIC_ENGINE.md §3.4b *Studio*, policy
// "latest request wins, with one committed fallback"; apps/web/src/lib/studio/replacement.ts).
// Against the test build (NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1) with the real controller: slow and
// failing player loads come from the test seam `window.__MUSICHUB_TEST_LOADS__` (a gate holds a
// load's result until the test releases it; `fail` reports a real load as failed). No sleeps and
// no reliance on render timing: every overlap is made certain by a gate (React may render a fast
// load straight from "ready" to the next state without ever showing "Opening…"). After every scenario the
// UI, the document id and the player's visible content must agree. Playwright Chromium, Firefox and
// WebKit only (WebKit is not Safari).
const fixture = (relative: string) => path.resolve(import.meta.dirname, relative);
const BAND = fixture('../../../packages/music-engine/fixtures/export/gp7/band.gp'); // "Export band"
const BIG = fixture('fixtures/attribution-12-bars.musicxml');
const TWO_PARTS = fixture(
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);
const GUITAR_MHD = fixture('../../../packages/music-model/fixtures/v1/guitar-basic.mhd.json');
const TITLE = {
  band: 'Export band',
  // alphaTab's MusicXML import turns the title's spaces into U+00A0 (MUSIC_ENGINE.md §4.1a).
  big: 'MusicHub\u00a0attribution\u00a0fixture',
  guitar: 'MusicHub fixture A — guitar techniques',
};
const BROKEN = { name: 'broken.gp', bytes: [...Buffer.from('not a score')] };
const RESTORED_AFTER_IMPORT = 'The file could not be imported. The previous score was restored.';

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return () => errors.filter((e) => !e.includes('[AlphaTab][ScoreLoader] Score import failed'));
}

const status = (page: Page) => page.getByTestId('viewer-status');
const studio = (page: Page) => page.locator('.studio-local');
const clock = (page: Page) => page.getByTestId('clock-state');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const trackNames = (page: Page) => page.getByTestId('track-name');

/** Every status sentence the page shows, from the start. */
async function recordStatus(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { statusTexts: string[] };
    w.statusTexts = [];
    const read = () => {
      const text = document.querySelector('[data-testid="viewer-status"]')?.textContent ?? null;
      if (text !== null && w.statusTexts.at(-1) !== text) w.statusTexts.push(text);
    };
    new MutationObserver(read).observe(document, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}
const statusTexts = (page: Page) =>
  page.evaluate(() => (window as unknown as { statusTexts: string[] }).statusTexts);

/** Test-seam controls, set at run time (not for the loads before). */
async function failLoads(page: Page, titles: string[]) {
  await page.evaluate((list) => {
    const w = window as unknown as { __MUSICHUB_TEST_LOADS__?: { fail?: Record<string, string> } };
    w.__MUSICHUB_TEST_LOADS__ ??= {};
    w.__MUSICHUB_TEST_LOADS__.fail = Object.fromEntries(list.map((t) => [t, 'render-failed']));
  }, titles);
}
async function gateLoads(page: Page, titles: string[]) {
  await page.evaluate((list) => {
    const w = window as unknown as {
      __MUSICHUB_TEST_LOADS__?: { gate?: Record<string, Promise<void>> };
      testReleases?: Record<string, () => void>;
    };
    w.__MUSICHUB_TEST_LOADS__ ??= {};
    w.__MUSICHUB_TEST_LOADS__.gate ??= {};
    const releases = (w.testReleases ??= {});
    for (const title of list) {
      w.__MUSICHUB_TEST_LOADS__.gate[title] = new Promise<void>((resolve) => {
        releases[title] = resolve;
      });
    }
  }, titles);
}
async function release(page: Page, title: string) {
  await page.evaluate((t) => {
    const w = window as unknown as {
      __MUSICHUB_TEST_LOADS__?: { gate?: Record<string, Promise<void>> };
      testReleases?: Record<string, () => void>;
    };
    delete w.__MUSICHUB_TEST_LOADS__?.gate?.[t];
    w.testReleases?.[t]?.();
  }, title);
  // Let the released continuations run (microtasks, then one task) before observing.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
}
async function clearSeam(page: Page) {
  await page.evaluate(() => {
    delete (window as unknown as { __MUSICHUB_TEST_LOADS__?: unknown }).__MUSICHUB_TEST_LOADS__;
  });
}

async function open(page: Page, file: string) {
  await page.getByLabel('Score file').setInputFiles(file);
}
async function openReady(page: Page, file: string) {
  await open(page, file);
  await expectReady(page);
}
async function expectReady(page: Page) {
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await waitForScoreSettled(page);
}
async function openBroken(page: Page) {
  await page.getByLabel('Score file').setInputFiles({
    name: BROKEN.name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(BROKEN.bytes),
  });
}
const documentId = (page: Page) => studio(page).getAttribute('data-document-id');

/** Drops files on the studio from inside the page, all in one task. */
async function dropFiles(page: Page, files: { name: string; bytes: number[] }[]) {
  await page.evaluate((list) => {
    const root = document.querySelector('.studio-local');
    if (!root) throw new Error('no studio');
    for (const file of list) {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(file.bytes)], file.name));
      root.dispatchEvent(
        new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
      root.dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
    }
  }, files);
}

/**
 * Drops `first` and holds its player load (a gate on `firstTitle`: the real load runs, its result
 * waits), so it is provably in its player-load phase; then drops `rest`; then releases the first
 * load's result, which arrives after the newer requests started. Deterministic: no timing races.
 */
async function dropDuringLoad(
  page: Page,
  first: string,
  firstTitle: string,
  rest: { name: string; bytes: number[] }[],
) {
  await gateLoads(page, [firstTitle]);
  await dropFiles(page, [asDrop(first)]);
  await expect(status(page)).toHaveText(`Opening ${path.basename(first)}…`, { timeout: 30_000 });
  await expect(status(page)).toHaveAttribute('data-state', 'loading');
  await dropFiles(page, rest);
  await release(page, firstTitle);
}
const asDrop = (file: string) => ({ name: path.basename(file), bytes: [...readFileSync(file)] });

/** The UI, the document id and the player's visible content agree. */
async function expectConsistent(page: Page) {
  const state = await status(page).getAttribute('data-state');
  const id = await documentId(page);
  const empty = await page.locator('.studio-score-scroll').getAttribute('data-empty');
  if (state === 'ready') {
    expect(id, 'a ready score has a document id').toMatch(/^[0-9a-f-]{36}$/);
    expect(empty, 'a ready score is visible').toBeNull();
    await expect(page.getByTestId('score')).toBeVisible();
    await expect(button(page, 'Play')).toBeEnabled();
    expect((await trackNames(page).count()) > 0).toBe(true);
  } else {
    expect(state).toMatch(/^(failed|idle)$/);
    expect(id, 'no document id without a score').toBeNull();
    expect(empty, 'no visible score without a document').toBe('true');
    await expect(page.getByTestId('score')).toBeHidden();
    await expect(button(page, 'Play')).toBeDisabled();
  }
}

/** Play starts and the clock moves, then Stop. */
async function expectPlayable(page: Page) {
  await button(page, 'Play').click();
  await expect
    .poll(async () => Number(await clock(page).getAttribute('data-ms')), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await button(page, 'Stop').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'stopped');
}

test.beforeEach(async ({ page }) => {
  await recordStatus(page);
  await page.goto('/studio/local');
  await expect(status(page)).toHaveAttribute('data-state', 'idle');
});

test('D-1: a broken file dropped while a replacement loads restores the committed score and its session', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openReady(page, BAND);
  const bandId = await documentId(page);
  const names = await trackNames(page).allTextContents();
  const [first = '', second = ''] = names;
  await page.getByRole('button', { name: `Move ${second} up` }).click();
  await page.getByRole('checkbox', { name: `Show ${first}` }).uncheck();
  await page
    .getByRole('group', { name: `${second} mixer` })
    .getByRole('button', { name: 'Mute' })
    .click();
  await page.getByTestId('layout-horizontal').check();
  await page.getByTestId('zoom-in').click();
  await page.getByTestId('speed').selectOption({ label: '50 %' });
  await page.getByTestId('loop-a').fill('1');
  await page.getByTestId('loop-b').fill('2');
  await expect(page.getByTestId('loop-message')).toHaveText(
    'Loop points set. Turn the loop on to repeat them.',
  );
  const before = {
    order: await trackNames(page).allTextContents(),
    summary: await page.getByTestId('tracks-summary').textContent(),
    mute: await page
      .getByRole('group', { name: `${second} mixer` })
      .getByRole('button', { name: /^Mute/ })
      .getAttribute('aria-pressed'),
    speed: await page.getByTestId('speed').inputValue(),
    zoom: await page.getByTestId('zoom-level').textContent(),
    horizontal: await page.getByTestId('layout-horizontal').isChecked(),
    loopA: await page.getByTestId('loop-a').inputValue(),
    loopB: await page.getByTestId('loop-b').inputValue(),
  };

  // The audit's reproduction: a 12-bar file, and a broken one while it is loading (its load held
  // by a gate, so the overlap is certain); the 12-bar file's result arrives last.
  await dropDuringLoad(page, BIG, TITLE.big, [BROKEN]);
  await expect(page.getByTestId('viewer-error')).toHaveText(RESTORED_AFTER_IMPORT, {
    timeout: 30_000,
  });
  await expectReady(page);
  expect(await documentId(page)).toBe(bandId);
  await expect(status(page)).toHaveText('band.gp is ready to play: 3 tracks.');
  expect({
    order: await trackNames(page).allTextContents(),
    summary: await page.getByTestId('tracks-summary').textContent(),
    mute: await page
      .getByRole('group', { name: `${second} mixer` })
      .getByRole('button', { name: /^Mute/ })
      .getAttribute('aria-pressed'),
    speed: await page.getByTestId('speed').inputValue(),
    zoom: await page.getByTestId('zoom-level').textContent(),
    horizontal: await page.getByTestId('layout-horizontal').isChecked(),
    loopA: await page.getByTestId('loop-a').inputValue(),
    loopB: await page.getByTestId('loop-b').inputValue(),
  }).toEqual(before);
  expect(
    (await statusTexts(page)).some((t) => t.startsWith('attribution-12-bars.musicxml is ready')),
  ).toBe(false);
  await expectConsistent(page);
  await expectPlayable(page);
  // And another file opens normally afterwards.
  await openReady(page, TWO_PARTS);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(trackNames(page)).toHaveText(['Flute', 'Cello']);
  await expectConsistent(page);
  expect(errors()).toEqual([]);
});

test('a stale success: the first replacement finishes after a newer one committed and changes nothing', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openReady(page, BAND);
  await gateLoads(page, [TITLE.big]);
  await open(page, BIG);
  await expect(status(page)).toHaveText('Opening attribution-12-bars.musicxml…');
  await openReady(page, TWO_PARTS); // newer, commits
  const twoPartsId = await documentId(page);
  await release(page, TITLE.big); // the first load's result arrives late
  expect(await documentId(page)).toBe(twoPartsId);
  await expect(status(page)).toHaveText('mx09-multiple-parts.musicxml is ready to play: 2 tracks.');
  await expect(trackNames(page)).toHaveText(['Flute', 'Cello']);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  const texts = await statusTexts(page);
  expect(
    texts.filter((t) => t === 'mx09-multiple-parts.musicxml is ready to play: 2 tracks.'),
  ).toHaveLength(1);
  expect(texts.some((t) => t.startsWith('attribution-12-bars.musicxml is ready'))).toBe(false);
  await expectConsistent(page);
  await expectPlayable(page);
  expect(errors()).toEqual([]);
});

test('a stale failure: the first replacement fails after a newer one committed and restores nothing', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openReady(page, BAND);
  await gateLoads(page, [TITLE.big]);
  await failLoads(page, [TITLE.big]);
  await open(page, BIG);
  await expect(status(page)).toHaveText('Opening attribution-12-bars.musicxml…');
  await openReady(page, TWO_PARTS);
  const twoPartsId = await documentId(page);
  await release(page, TITLE.big);
  expect(await documentId(page)).toBe(twoPartsId);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(trackNames(page)).toHaveText(['Flute', 'Cello']);
  await expectConsistent(page);
  expect(errors()).toEqual([]);
});

test('a second file during a slow replacement wins; its success commits once', async ({ page }) => {
  const errors = collectErrors(page);
  await openReady(page, BAND);
  await gateLoads(page, [TITLE.big]);
  await open(page, BIG);
  await expect(status(page)).toHaveText('Opening attribution-12-bars.musicxml…');
  await expect(button(page, 'Play')).toBeDisabled();
  await openReady(page, GUITAR_MHD);
  await expect(studio(page)).toHaveAttribute(
    'data-document-id',
    '0195f2a4-7c3e-7a10-9b2d-00000000a001',
  );
  await release(page, TITLE.big);
  await expect(studio(page)).toHaveAttribute(
    'data-document-id',
    '0195f2a4-7c3e-7a10-9b2d-00000000a001',
  );
  await expectConsistent(page);
  await expectPlayable(page);
  expect(errors()).toEqual([]);
});

test('a failure while a rollback is in progress restores the same committed score once', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openReady(page, BAND);
  const bandId = await documentId(page);
  await failLoads(page, [TITLE.guitar]);
  await gateLoads(page, [TITLE.band]); // the restore's reload of the band is held
  await open(page, GUITAR_MHD); // its player load fails → restore begins
  await expect(status(page)).toHaveText('Opening band.gp…');
  await openBroken(page); // fails while the restore is held
  await expect(status(page)).toHaveText('Opening band.gp…');
  await release(page, TITLE.band);
  await expect(page.getByTestId('viewer-error')).toHaveText(RESTORED_AFTER_IMPORT, {
    timeout: 30_000,
  });
  await expectReady(page);
  expect(await documentId(page)).toBe(bandId);
  const texts = await statusTexts(page);
  expect(texts.filter((t) => t === 'band.gp is ready to play: 3 tracks.')).toHaveLength(2); // first open, the restore
  expect(texts.some((t) => t.startsWith('guitar-basic.mhd.json is ready'))).toBe(false);
  await expectConsistent(page);
  await expectPlayable(page);
  expect(errors()).toEqual([]);
});

test('the committed score cannot be reloaded: the failed state, nothing visible, then a new file works', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openReady(page, BAND);
  await failLoads(page, [TITLE.guitar, TITLE.band]);
  await open(page, GUITAR_MHD);
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'The score could not be drawn. Try opening the file again. The previous score could not be loaded again: The score could not be drawn. Try opening the file again.',
  );
  await expect(status(page)).toHaveText('No score is ready to play.');
  await expect(trackNames(page)).toHaveCount(0);
  await expectConsistent(page);
  // A broken file now: nothing committed, still the failed state.
  await openBroken(page);
  await expect(page.getByTestId('viewer-error')).toHaveText('The file could not be imported.');
  await expectConsistent(page);
  // A valid file works normally.
  await clearSeam(page);
  await openReady(page, TWO_PARTS);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expectConsistent(page);
  await expectPlayable(page);
  expect(errors()).toEqual([]);
});

test('no score open: a failed player load is the failed state with nothing visible', async ({
  page,
}) => {
  await failLoads(page, [TITLE.guitar]);
  await open(page, GUITAR_MHD);
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'The score could not be drawn. Try opening the file again.',
  );
  await expectConsistent(page);
  await clearSeam(page);
  await openReady(page, BAND);
  await expectConsistent(page);
});

test('a new composition is the committed score: a failed replacement restores it with its id', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.getByRole('button', { name: 'New composition…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Guitar, bass and drums', exact: true }).check();
  await dialog.getByLabel('Title', { exact: true }).fill('Kept idea');
  await dialog.getByRole('button', { name: 'Create composition' }).click();
  await expectReady(page);
  const id = await documentId(page);
  const names = await trackNames(page).allTextContents();
  expect(names.length).toBe(3);
  await failLoads(page, [TITLE.guitar]);
  await open(page, GUITAR_MHD);
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'The score could not be drawn. Try opening the file again. The previous score was restored.',
    { timeout: 30_000 },
  );
  await expectReady(page);
  expect(await documentId(page)).toBe(id);
  await expect(status(page)).toHaveText('Kept idea is ready to play: 3 tracks.');
  await expect(trackNames(page)).toHaveText(names);
  // A broken file during the kept composition changes nothing.
  await openBroken(page);
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'The file could not be imported. The open score was not changed.',
  );
  expect(await documentId(page)).toBe(id);
  await expectConsistent(page);
  await expectPlayable(page);
  expect(errors()).toEqual([]);
});

test('rapid selections: the last file wins and the Studio stays consistent', async ({ page }) => {
  const errors = collectErrors(page);
  await openReady(page, BAND);
  // Four files in one task, the last one valid.
  await dropFiles(page, [asDrop(BIG), asDrop(TWO_PARTS), BROKEN, asDrop(GUITAR_MHD)]);
  await expect(studio(page)).toHaveAttribute(
    'data-document-id',
    '0195f2a4-7c3e-7a10-9b2d-00000000a001',
    {
      timeout: 30_000,
    },
  );
  await expectReady(page);
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expectConsistent(page);
  // A burst that ends with a broken file: the earlier ones never reach the player; the score stays.
  await dropFiles(page, [asDrop(TWO_PARTS), asDrop(BIG), BROKEN]);
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'The file could not be imported. The open score was not changed.',
  );
  expect(await documentId(page)).toBe('0195f2a4-7c3e-7a10-9b2d-00000000a001');
  await expectConsistent(page);
  // A burst during a load that ends with a broken file: the committed score comes back.
  await dropDuringLoad(page, BIG, TITLE.big, [asDrop(TWO_PARTS), BROKEN]);
  await expect(page.getByTestId('viewer-error')).toHaveText(RESTORED_AFTER_IMPORT, {
    timeout: 30_000,
  });
  await expectReady(page);
  expect(await documentId(page)).toBe('0195f2a4-7c3e-7a10-9b2d-00000000a001');
  await expectConsistent(page);
  await expectPlayable(page);
  expect(errors()).toEqual([]);
});
