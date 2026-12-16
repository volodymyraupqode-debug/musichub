import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cursorX, expectPlaybackAdvances } from './support/playback-progress';
import { loopWholeScore } from './support/endless-playback';
import { waitForScoreSettled } from './support/score-settled';

// Studio view mode on `/studio/local` (MUSIC_ENGINE.md §5 *Studio view mode*): real user workflows
// against a production build — open a score, inspect and hide/reorder tracks, change layout and
// zoom, navigate, play with speed, mixer, A-B loop, metronome and count-in, replace the document,
// errors, drag and drop, keyboard and themes. Playback that must sound uses the machine's audio
// output (the CI job provides a PulseAudio null sink). Nothing is listened to. Playwright's
// Chromium, Firefox and WebKit builds, not Google Chrome, a Firefox release or Safari.

const TWO_PARTS = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
); // Flute and Cello, 2 bars
const TWELVE_BARS = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml'); // Piano, 4/4 at 120 bpm: 24 s

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return () => errors;
}

async function open(page: Page, file: string) {
  await page.getByTestId('file-input').setInputFiles(file);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await waitForScoreSettled(page);
}

const clock = (page: Page) => page.getByTestId('clock-state');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The rendered notation text (alphaTab's SVG). */
const scoreText = (page: Page, text: string) =>
  page
    .getByTestId('score')
    .locator('svg text')
    .filter({ hasText: new RegExp(`^${text}$`) });
const svgTop = (page: Page, text: string) =>
  scoreText(page, text)
    .first()
    .evaluate((element) => element.getBoundingClientRect().top);

test('tracks: names and instruments; hide, refuse hiding the last, show all; reorder and score order', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await open(page, TWO_PARTS);
  const names = page.getByTestId('tracks').getByTestId('track-name');
  await expect(names).toHaveText(['Flute', 'Cello']);
  await expect(page.getByTestId('tracks-summary')).toHaveText('2 of 2 shown');
  await expect(names.first()).toHaveAttribute('aria-pressed', 'true'); // the selected track
  await expect(page.getByTestId('tracks')).toContainText('program');
  await expect(scoreText(page, 'Cello')).not.toHaveCount(0);
  const scoreStateBefore = await clock(page).getAttribute('data-state');

  // Hide Cello: the score is drawn again without it; the document and playback state stay.
  await page.getByRole('checkbox', { name: 'Show Cello' }).uncheck();
  await expect(page.getByTestId('tracks-summary')).toHaveText('1 of 2 shown');
  await expect(scoreText(page, 'Cello')).toHaveCount(0);
  await expect(scoreText(page, 'Flute').first()).toBeVisible();
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready');
  await expect(clock(page)).toHaveAttribute('data-state', scoreStateBefore ?? 'stopped');

  // The last shown track cannot be hidden; the reason is said, not only shown.
  await page.getByRole('checkbox', { name: 'Show Flute' }).click();
  await expect(page.getByRole('checkbox', { name: 'Show Flute' })).toBeChecked();
  await expect(page.getByTestId('tracks-notice')).toHaveText('At least one track stays shown.');

  await page.getByRole('button', { name: 'Show all tracks' }).click();
  await expect(page.getByTestId('tracks-summary')).toHaveText('2 of 2 shown');
  await expect(scoreText(page, 'Cello')).not.toHaveCount(0);

  // Reorder: Cello first, in the panel and in the score.
  await page.getByRole('button', { name: 'Move Cello up' }).click();
  await expect(names).toHaveText(['Cello', 'Flute']);
  await expect
    .poll(async () => (await svgTop(page, 'Cello')) < (await svgTop(page, 'Flute')))
    .toBe(true);
  await page.getByRole('button', { name: 'Score order' }).click();
  await expect(names).toHaveText(['Flute', 'Cello']);
  await expect
    .poll(async () => (await svgTop(page, 'Flute')) < (await svgTop(page, 'Cello')))
    .toBe(true);
  expect(errors()).toEqual([]);
});

test('layout and zoom: re-rendered without reloading; the horizontal line scrolls in its pane, not the page', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await open(page, TWELVE_BARS);
  const surface = page.locator('.at-surface');
  const size = () => surface.evaluate((e) => ({ w: e.clientWidth, h: e.clientHeight }));
  const page100 = await size();
  await expect(page.getByTestId('zoom-level')).toHaveText('100 %');

  await page.getByTestId('zoom-in').click();
  await expect(page.getByTestId('zoom-level')).toHaveText('110 %');
  await expect.poll(async () => (await size()).h).toBeGreaterThan(page100.h);
  await page.getByTestId('zoom-out').click();
  await page.getByTestId('zoom-out').click();
  await expect(page.getByTestId('zoom-level')).toHaveText('90 %');

  await page.getByTestId('layout-horizontal').check();
  // One line: wider than the page layout and lower than its several systems.
  await expect.poll(async () => (await size()).w).toBeGreaterThan(page100.w);
  await expect.poll(async () => (await size()).h).toBeLessThan(page100.h);
  const pane = page.locator('.studio-score-scroll');
  await expect.poll(() => pane.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

  await page.getByTestId('zoom-fit').click();
  await expect(page.getByTestId('zoom-level')).toHaveText('100 %');
  await expect(page.getByTestId('layout-page')).toBeChecked();
  await expect.poll(async () => (await size()).w).toBeLessThanOrEqual(page100.w + 1);
  // No reload: still the same, ready document.
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready');
  expect(errors()).toEqual([]);
});

test('navigation: duration, go to a bar, the seek slider and back to start, without playing', async ({
  page,
}) => {
  await page.goto('/studio/local');
  await open(page, TWELVE_BARS);
  await expect(page.getByTestId('duration')).toHaveText('0:24');
  await expect(page.getByTestId('current-bar')).toHaveText('Bar 1');

  await page.getByTestId('go-to-bar').fill('5');
  await expect(page.getByTestId('go-to-bar-target')).toHaveText('Bar 5 at 0:08');
  await page.getByTestId('go-to-bar').press('Enter');
  await expect(page.getByTestId('current-bar')).toHaveText('Bar 5');
  await expect(clock(page)).toHaveAttribute('data-ms', /^(79\d\d|80\d\d)(\.\d+)?$/);
  await expect(clock(page)).toHaveAttribute('data-state', /stopped|paused/); // not started

  const seek = page.getByTestId('seek');
  await seek.focus();
  await page.keyboard.press('End');
  await expect(page.getByTestId('current-bar')).toHaveText('Bar 12');

  await button(page, 'Back to start').click();
  await expect(page.getByTestId('current-bar')).toHaveText('Bar 1');
  await expect(clock(page)).toHaveAttribute('data-ms', /^0(\.\d+)?$/);
});

test('playback: play, pause, resume, stop; speed; mixer state kept through the first Play', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await open(page, TWO_PARTS);
  // Mixer before the first Play (the Playback MIDI is built at Play, ADR-0008).
  const cello = page.getByRole('group', { name: 'Cello mixer' });
  await cello.getByRole('button', { name: 'Mute' }).click();
  await expect(cello.getByRole('button', { name: 'Muted' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page
    .getByRole('group', { name: 'Flute mixer' })
    .getByRole('slider', { name: 'Flute volume' })
    .fill('60');
  await page.getByTestId('speed').selectOption({ label: '50 %' });
  // The fixture lasts 4 s at this speed: loop it, so it cannot end before Pause under load.
  await loopWholeScore(page, 1);

  const start = await cursorX(page);
  await button(page, 'Play').click();
  await expectPlaybackAdvances(page, start);
  await expect(clock(page)).toHaveAttribute('data-speed', '0.5');
  // The mixer still shows what the controller applies after the Playback MIDI load.
  await expect(cello.getByRole('button', { name: 'Muted' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('group', { name: 'Flute mixer' }).getByRole('slider', { name: 'Flute volume' }),
  ).toHaveValue('60');

  await button(page, 'Pause').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'paused');
  await button(page, 'Play').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'playing');
  await cello.getByRole('button', { name: 'Muted' }).click(); // unmute while playing
  await expect(cello.getByRole('button', { name: 'Mute' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page
    .getByRole('group', { name: 'Cello mixer' })
    .getByRole('button', { name: 'Solo' })
    .click();
  await expect(cello.getByRole('button', { name: 'Solo on' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await button(page, 'Stop').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'stopped');
  expect(errors()).toEqual([]);
});

test('A-B loop: invalid ranges explained; a loop keeps playback inside bars 2–3; clear', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/studio/local');
  await open(page, TWELVE_BARS);
  const message = page.getByTestId('loop-message');

  await page.getByTestId('loop-a').fill('4');
  await page.getByTestId('loop-b').fill('2');
  await expect(message).toHaveText('Loop point A must come before loop point B.');
  await page.getByTestId('loop-enabled').click(); // refused: the range is invalid
  await expect(page.getByTestId('loop-enabled')).not.toBeChecked();

  await page.getByTestId('loop-a').fill('2');
  await page.getByTestId('loop-b').fill('3');
  await expect(page.getByTestId('loop-a-label')).toHaveText('Bar 2');
  await expect(page.getByTestId('loop-b-label')).toHaveText('Bar 3');
  await expect(message).toHaveText('Loop points set. Turn the loop on to repeat them.');
  await expect(page.getByTestId('loop-marker-a')).toBeVisible();
  await expect(page.getByTestId('loop-marker-b')).toBeVisible();
  await page.getByTestId('loop-enabled').check();
  await expect(message).toHaveText('Looping from Bar 2 to the end of Bar 3.');
  await expect(page.getByTestId('current-bar')).toHaveText('Bar 2'); // the player moved to A

  const start = await cursorX(page);
  await button(page, 'Play').click();
  await expectPlaybackAdvances(page, start);
  // Bars 2–3 last 4 s; for 6 s the position never leaves them.
  const seen = new Set<string>();
  for (let i = 0; i < 24; i++) {
    seen.add((await page.getByTestId('current-bar').textContent()) ?? '');
    await page.waitForTimeout(250);
  }
  expect([...seen].sort()).toEqual(['Bar 2', 'Bar 3']);
  await button(page, 'Stop').click();

  await page.getByTestId('loop-clear').click();
  await expect(page.getByTestId('loop-marker-a')).toHaveCount(0);
  await expect(page.getByTestId('loop-a')).toHaveValue('');
  await expect(page.getByTestId('loop-enabled')).not.toBeChecked();
});

test('metronome and count-in: switched on and off; with count-in the score still starts and plays', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/studio/local');
  await open(page, TWELVE_BARS);
  await page.getByTestId('metronome').check();
  await page.getByTestId('count-in').check();
  await expect(page.getByTestId('metronome')).toBeChecked();
  await expect(page.getByTestId('count-in')).toBeChecked();
  const start = await cursorX(page);
  await button(page, 'Play').click();
  // One bar of count-in (2 s at 120 bpm) before the score moves.
  await page.waitForTimeout(800);
  await expect(clock(page)).toHaveAttribute('data-ms', /^0(\.\d+)?$/);
  await expectPlaybackAdvances(page, start);
  await button(page, 'Stop').click();
  await page.getByTestId('metronome').uncheck();
  await page.getByTestId('count-in').uncheck();
  await expect(page.getByTestId('count-in')).not.toBeChecked();
});

test('replacing the document: tracks, hidden tracks and the loop reset; zoom and layout stay', async ({
  page,
}) => {
  await page.goto('/studio/local');
  await open(page, TWO_PARTS);
  await page.getByRole('checkbox', { name: 'Show Cello' }).uncheck();
  await page.getByTestId('zoom-in').click();
  await page.getByTestId('loop-a').fill('1');

  await open(page, TWELVE_BARS);
  await expect(page.getByTestId('tracks').getByTestId('track-name')).toHaveText(['Piano']);
  await expect(page.getByTestId('tracks-summary')).toHaveText('1 of 1 shown');
  await expect(page.getByTestId('loop-a')).toHaveValue('');
  await expect(page.getByTestId('loop-message')).toHaveCount(0);
  await expect(page.getByTestId('zoom-level')).toHaveText('110 %'); // a session preference
  await expect(page.getByTestId('duration')).toHaveText('0:24');
});

test('errors and loading: a file that cannot be imported disables the studio with the reason; a dropped file opens', async ({
  page,
}) => {
  await page.goto('/studio/local');
  await expect(page.getByTestId('viewer-status')).toHaveText(
    'No score open. Choose a score file or start a new composition.',
  );
  await expect(button(page, 'Play')).toBeDisabled();
  await expect(page.getByTestId('seek')).toBeDisabled();
  await expect(page.getByTestId('transport-hint')).toBeVisible();

  await page.getByTestId('file-input').setInputFiles({
    name: 'broken.gp',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a score'),
  });
  await expect(page.getByTestId('viewer-error')).toHaveText('The file could not be imported.');
  await expect(button(page, 'Play')).toBeDisabled();
  await expect(page.getByTestId('zoom-in')).toBeDisabled();

  // Drop a file anywhere on the studio.
  const bytes = [...readFileSync(TWO_PARTS)];
  const transfer = await page.evaluateHandle((data) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(data)], 'dropped.musicxml'));
    return dt;
  }, bytes);
  await page.dispatchEvent('.studio-local', 'dragover', { dataTransfer: transfer });
  await page.dispatchEvent('.studio-local', 'drop', { dataTransfer: transfer });
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(page.getByTestId('tracks').getByTestId('track-name')).toHaveText(['Flute', 'Cello']);
});

for (const theme of ['light', 'dark'] as const) {
  test(`keyboard and ${theme} theme: the controls take visible focus and work with the keyboard`, async ({
    page,
    browserName,
  }) => {
    await page.goto('/studio/local');
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme,
    );
    await open(page, TWO_PARTS);
    const zoomIn = page.getByTestId('zoom-in');
    await zoomIn.focus();
    await expect(zoomIn).toBeFocused();
    await expect(zoomIn).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('zoom-level')).toHaveText('110 %');

    const show = page.getByRole('checkbox', { name: 'Show Cello' });
    await show.focus();
    await page.keyboard.press('Space');
    await expect(show).not.toBeChecked();
    await expect(page.getByTestId('tracks-summary')).toHaveText('1 of 2 shown');

    const mute = page
      .getByRole('group', { name: 'Flute mixer' })
      .getByRole('button', { name: 'Mute' });
    await mute.focus();
    await expect(mute).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('group', { name: 'Flute mixer' }).getByRole('button', { name: 'Muted' }),
    ).toHaveAttribute('aria-pressed', 'true');

    if (browserName !== 'webkit') {
      // Tab order: the transport follows the file input (WebKit does not Tab to buttons by default).
      await page.getByTestId('file-input').focus();
      await page.keyboard.press('Tab');
      await expect(button(page, 'Play')).toBeFocused();
    }
    // Panels take the theme's surface colour (tokens), the notation paper stays light.
    const panel = page.locator('.studio-panel').first();
    const panelColour = await panel.evaluate((e) => getComputedStyle(e).backgroundColor);
    const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(panelColour).not.toBe('rgba(0, 0, 0, 0)');
    expect(canvas).not.toBe('');
    await expect(page.getByTestId('score')).toHaveAttribute('data-theme', 'light');
  });
}

test('horizontal layout: playback follows the cursor inside the score pane, the page does not scroll sideways', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/studio/local');
  await open(page, TWELVE_BARS);
  await page.getByTestId('layout-horizontal').check();
  const pane = page.locator('.studio-score-scroll');
  await expect.poll(() => pane.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  const start = await cursorX(page);
  await button(page, 'Play').click();
  await expectPlaybackAdvances(page, start);
  await expect
    .poll(() => pane.evaluate((e) => e.scrollLeft), { timeout: 20_000 })
    .toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
  await button(page, 'Stop').click();
});
