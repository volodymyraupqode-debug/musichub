import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { waitForScoreSettled } from './support/score-settled';

// Transactional score replacement in `/studio/local` (MUSIC_ENGINE.md §3.4b *Studio*): when the
// player's load of a new, valid document fails, the previous score is loaded again with its
// session — document id, track order and visibility, mixer, speed, loop, position, layout and zoom
// — and the Studio never reports the new file as ready. The failure is simulated deterministically
// through the test seam `window.__MUSICHUB_TEST_LOAD_FAILURE__` (apps/web/src/lib/studio/
// load-failure-seam.ts): the real controller loads the new document, the seam then reports the load
// as failed, and the Studio's rollback reloads the previous document for real. A real render or
// player failure cannot be produced on demand. Playwright Chromium, Firefox and WebKit only (WebKit
// is not Safari).
const GP7_BAND = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/export/gp7/band.gp',
);
const GUITAR_MHD = path.resolve(
  import.meta.dirname,
  '../../../packages/music-model/fixtures/v1/guitar-basic.mhd.json',
);
const TWO_PARTS = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);
const FAILING_TITLE = 'MusicHub fixture A — guitar techniques';
const LOAD_FAILED = 'The score could not be drawn. Try opening the file again.';
const RESTORED = `${LOAD_FAILED} The previous score was restored.`;

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return () => errors;
}

const status = (page: Page) => page.getByTestId('viewer-status');
const clock = (page: Page) => page.getByTestId('clock-state');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function failLoadsOf(page: Page, title: string) {
  await page.addInitScript((value) => {
    (window as unknown as Record<string, unknown>)['__MUSICHUB_TEST_LOAD_FAILURE__'] = {
      title: value,
      reason: 'render-failed',
    };
  }, title);
}

/** Every status sentence the page shows, recorded from the start. */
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

async function snapshot(page: Page, track: string) {
  const mixer = page.getByRole('group', { name: `${track} mixer` });
  return {
    documentId: await page.locator('.studio-local').getAttribute('data-document-id'),
    order: await page.getByTestId('track-name').allTextContents(),
    summary: await page.getByTestId('tracks-summary').textContent(),
    shown: await page
      .getByRole('checkbox', { name: /^Show / })
      .evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).checked)),
    mute: await mixer.getByRole('button', { name: /^Mute/ }).getAttribute('aria-pressed'),
    speed: await page.getByTestId('speed').inputValue(),
    zoom: await page.getByTestId('zoom-level').textContent(),
    horizontal: await page.getByTestId('layout-horizontal').isChecked(),
    loopA: await page.getByTestId('loop-a').inputValue(),
    loopB: await page.getByTestId('loop-b').inputValue(),
    loopMessage: await page.getByTestId('loop-message').textContent(),
    tick: await clock(page).getAttribute('data-tick'),
  };
}

test('a failed player load restores the previous score and its whole session', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await failLoadsOf(page, FAILING_TITLE);
  await recordStatus(page);
  await page.goto('/studio/local');
  await page.getByLabel('Score file').setInputFiles(GP7_BAND);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await waitForScoreSettled(page);
  const names = await page.getByTestId('track-name').allTextContents();
  expect(names.length).toBeGreaterThan(1);
  const [first = '', second = ''] = names;

  // Session state: order, visibility, mixer, layout, zoom, position, speed, loop.
  await page.getByRole('button', { name: `Move ${second} up` }).click();
  await expect(page.getByTestId('track-name').first()).toHaveText(second);
  await page.getByRole('checkbox', { name: `Show ${first}` }).uncheck();
  await page
    .getByRole('group', { name: `${second} mixer` })
    .getByRole('button', { name: 'Mute' })
    .click();
  await page.getByTestId('layout-horizontal').check();
  await page.getByTestId('zoom-in').click();
  await button(page, 'Play').click();
  await expect
    .poll(async () => Number(await clock(page).getAttribute('data-ms')), { timeout: 15_000 })
    .toBeGreaterThan(500);
  await button(page, 'Pause').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'paused');
  await expect
    .poll(async () => {
      const before = await clock(page).getAttribute('data-tick');
      await page.waitForTimeout(300);
      return before === (await clock(page).getAttribute('data-tick'));
    })
    .toBe(true);
  await page.getByTestId('speed').selectOption({ label: '50 %' });
  await page.getByTestId('loop-a').fill('1');
  await page.getByTestId('loop-b').fill('2');
  // Loop points set, not turned on (turning it on would move the player to the loop's start).
  await expect(page.getByTestId('loop-message')).toHaveText(
    'Loop points set. Turn the loop on to repeat them.',
  );
  const before = await snapshot(page, second);
  expect(before.mute).toBe('true');
  expect(before.shown).toEqual([true, false, ...names.slice(2).map(() => true)]); // second, first (hidden), rest
  expect(before.horizontal).toBe(true);

  // The new file is valid; its player load fails (seam).
  await page.getByLabel('Score file').setInputFiles(GUITAR_MHD);
  await expect(page.getByTestId('viewer-error')).toHaveText(RESTORED, { timeout: 30_000 });
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  // A load stops the transport: the restored score is stopped at its restored position.
  await expect(status(page)).toHaveText(
    /^(band\.gp is ready to play: \d+ tracks|Stopped band\.gp)\.$/,
  );
  await page.waitForTimeout(300); // the 4 Hz clock reader writes the restored position
  const after = await snapshot(page, second);
  expect({ ...after, tick: null }).toEqual({ ...before, tick: null });
  expect(Number(before.tick)).toBeGreaterThan(100);
  expect(Math.abs(Number(after.tick) - Number(before.tick))).toBeLessThanOrEqual(2);
  const texts = await page.evaluate(
    () => (window as unknown as { statusTexts: string[] }).statusTexts,
  );
  expect(texts).toContain('band.gp is ready to play: 3 tracks.');
  expect(texts.some((t) => t.startsWith('guitar-basic.mhd.json is ready'))).toBe(false);

  // The restored score plays, with its speed.
  await button(page, 'Play').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 10_000 });
  await expect(clock(page)).toHaveAttribute('data-speed', '0.5');
  await button(page, 'Stop').click();

  // Another file still opens normally and clears the error.
  await page.getByLabel('Score file').setInputFiles(TWO_PARTS);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(page.getByTestId('track-name')).toHaveText(['Flute', 'Cello']);
  expect(errors()).toEqual([]);
});

test('a failed player load of a new composition restores the open score too', async ({ page }) => {
  const errors = collectErrors(page);
  await failLoadsOf(page, 'Doomed idea');
  await page.goto('/studio/local');
  await page.getByLabel('Score file').setInputFiles(TWO_PARTS);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await waitForScoreSettled(page);
  const id = await page.locator('.studio-local').getAttribute('data-document-id');
  await page.getByRole('button', { name: 'New composition…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title', { exact: true }).fill('Doomed idea');
  await dialog.getByRole('button', { name: 'Create composition' }).click();
  await expect(page.getByTestId('viewer-error')).toHaveText(RESTORED, { timeout: 30_000 });
  await expect(status(page)).toHaveText('mx09-multiple-parts.musicxml is ready to play: 2 tracks.');
  await expect(page.locator('.studio-local')).toHaveAttribute('data-document-id', id ?? '');
  await expect(page.getByTestId('track-name')).toHaveText(['Flute', 'Cello']);
  expect(errors()).toEqual([]);
});

test('without an open score a failed player load shows the failed state, as before', async ({
  page,
}) => {
  await failLoadsOf(page, FAILING_TITLE);
  await page.goto('/studio/local');
  await page.getByLabel('Score file').setInputFiles(GUITAR_MHD);
  await expect(status(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
  await expect(page.getByTestId('viewer-error')).toHaveText(LOAD_FAILED);
  await expect(button(page, 'Play')).toBeDisabled();
});
