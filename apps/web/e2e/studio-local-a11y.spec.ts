import path from 'node:path';
import { colors, type ThemeName } from '@musichub/design-tokens';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForScoreSettled } from './support/score-settled';

// `/studio/local` interaction structure and status communication (DESIGN_SYSTEM.md §6 *Studio
// Local*) against the production build: the labelled and described file input, one polite status
// line for discrete changes, the danger Alert for errors, the labelled playback group, the
// playback position as a `role="timer"` that is not announced, keyboard operation, both themes and
// narrow and desktop layouts. These are DOM and accessibility-tree assertions in Playwright
// Chromium, Firefox and WebKit (WebKit is not Safari); they do not show how a screen reader announces
// anything, and no WCAG compliance is claimed.
const FIXTURE = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);
const FILE = 'mx09-multiple-parts.musicxml';
// A 12-bar score (24 s at 120 bpm) for the tests that pause during playback: mx09 is one bar (2 s),
// which can end before a Pause sent after the position shows 0:01 arrives under load.
const LONG_FIXTURE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');
const LONG_FILE = 'attribution-12-bars.musicxml';
const THEMES: ThemeName[] = ['light', 'dark'];

const HINT =
  'A MusicHub file (.mhd.json), Guitar Pro 3–8, MusicXML (also compressed .mxl), Capella or alphaTex. Choose a file or drop it anywhere on this page. The file is opened in this browser and is not uploaded.';
const TRANSPORT_HINT =
  'Playback, position, view and track controls and the download are available when a score is ready.';

type Rgb = { r: number; g: number; b: number };

function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

function channels(hex: string): Rgb {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  return { r, g, b };
}

/** WCAG 2.x contrast ratio of two opaque sRGB colours. */
function contrast(a: Rgb, b: Rgb): number {
  const lum = ({ r, g, b: blue }: Rgb) =>
    [r, g, blue]
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  // alphaTab's own importer logs a failed parse before importScore reports it.
  return () =>
    errors.filter((error) => !error.includes('[AlphaTab][ScoreLoader] Score import failed'));
}

async function openPage(page: Page, theme: ThemeName = 'light') {
  await page.goto('/studio/local');
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'idle');
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
}

const fileInput = (page: Page) => page.getByLabel('Score file');
/** "New composition…" on the file field's label line: the first tab stop of the studio. */
const newComposition = (page: Page) => page.getByTestId('new-composition');
const controls = (page: Page) => page.getByRole('group', { name: 'Playback controls' });
const control = (page: Page, name: string) =>
  controls(page).getByRole('button', { name, exact: true });
const position = (page: Page) => page.getByRole('timer', { name: 'Playback position' });

async function openFixture(page: Page, file = FIXTURE) {
  await fileInput(page).setInputFiles(file);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await waitForScoreSettled(page);
}

async function openInvalidFile(page: Page) {
  await fileInput(page).setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a score'),
  });
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'failed');
}

/** Keyboard focus. Playwright WebKit does not move focus to buttons or file inputs with Tab
 * (WebKit's default tab behaviour); there the element is focused after a key press, so that
 * :focus-visible applies as it does for Tab. */
async function focusWithKeyboard(
  page: Page,
  browserName: string,
  from: Locator | null,
  to: Locator,
) {
  if (browserName === 'webkit') {
    await page.keyboard.press('Shift');
    await to.focus();
  } else if (from) {
    await from.press('Tab');
  } else {
    await page.locator('body').press('Tab');
  }
  await expect(to).toBeFocused();
  expect(await to.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
}

/** The live regions inside the viewer: role status/alert/log or an explicit aria-live. */
async function liveRegions(page: Page) {
  return page.locator('main').evaluate((main) =>
    [...main.querySelectorAll('*')]
      .filter((element) => {
        const role = element.getAttribute('role');
        const live = element.getAttribute('aria-live');
        return (
          (role !== null && ['status', 'alert', 'log'].includes(role)) ||
          (live !== null && live !== 'off') ||
          element.tagName === 'OUTPUT'
        );
      })
      .map((element) => element.getAttribute('data-testid') ?? element.tagName),
  );
}

test('the file input is labelled, described and opens the file chooser from the keyboard', async ({
  page,
  browserName,
}) => {
  const unexpected = collectErrors(page);
  await openPage(page);
  const input = fileInput(page);
  await expect(input).toHaveAttribute('type', 'file');
  await expect(input).toHaveAccessibleName('Score file');
  await expect(input).toHaveAccessibleDescription(HINT);
  await expect(page.getByText(HINT)).toBeVisible();
  // No `accept` filter: every format importScore supports stays selectable (validation is by
  // content, as before).
  await expect(input).not.toHaveAttribute('accept');

  // Tab order: "New composition…" (on the label line) comes first, then the file input.
  await focusWithKeyboard(page, browserName, null, newComposition(page));
  await focusWithKeyboard(page, browserName, newComposition(page), input);
  await expect(input).toHaveCSS('outline-style', 'solid');
  await expect(input).toHaveCSS('outline-width', '2px');
  // Space on the focused input opens the native file chooser; a file chosen there loads.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Space'),
  ]);
  expect(chooser.isMultiple()).toBe(false);
  await chooser.setFiles(FIXTURE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await expect(input).toBeFocused(); // focus stays where the user put it
  expect(unexpected()).toEqual([]);
});

test('loading and success are one status line; the position is a timer that is not announced', async ({
  page,
}) => {
  const unexpected = collectErrors(page);
  await openPage(page);
  const line = page.getByTestId('viewer-status');
  await expect(line).toHaveAttribute('role', 'status');
  await expect(line).toHaveText('No score open. Choose a score file or start a new composition.');

  // Record every text the status line shows while the file opens.
  await line.evaluate((element) => {
    const seen: string[] = [];
    (window as unknown as { statusTexts: string[] }).statusTexts = seen;
    new MutationObserver(() => {
      const text = element.textContent ?? '';
      if (seen.at(-1) !== text) seen.push(text);
    }).observe(element, { childList: true, characterData: true, subtree: true });
  });
  await openFixture(page);
  await expect(line).toHaveText(`${FILE} is ready to play: 2 tracks.`);
  const texts = await page.evaluate(
    () => (window as unknown as { statusTexts: string[] }).statusTexts,
  );
  // Importing and loading share one sentence: two changes, not three.
  expect(texts).toEqual([`Opening ${FILE}…`, `${FILE} is ready to play: 2 tracks.`]);

  // The viewer's only live region is the status line; the position timer is not one.
  expect(await liveRegions(page)).toEqual(['viewer-status']);
  const timer = position(page);
  await expect(timer).toHaveText('0:00');
  await expect(timer).not.toHaveAttribute('aria-live', /polite|assertive/);
  await expect(page.getByText('Playback position', { exact: true })).toBeVisible();
  expect(unexpected()).toEqual([]);
});

test('playing updates the position without status announcements; settled states are announced once', async ({
  page,
}) => {
  const unexpected = collectErrors(page);
  await openPage(page);
  await openFixture(page, LONG_FIXTURE);
  const line = page.getByTestId('viewer-status');
  await line.evaluate((element) => {
    const seen: string[] = [];
    (window as unknown as { statusTexts: string[] }).statusTexts = seen;
    new MutationObserver(() => {
      const text = element.textContent ?? '';
      if (seen.at(-1) !== text) seen.push(text);
    }).observe(element, { childList: true, characterData: true, subtree: true });
  });

  await control(page, 'Play').click();
  await expect(line).toHaveText(`Playing ${LONG_FILE}.`);
  const timer = position(page);
  // The position advances (four updates per second) while the status line stays put.
  await expect(timer).toHaveText(/^0:0[1-9]$/, { timeout: 10_000 });
  await control(page, 'Pause').click();
  await expect(line).toHaveText(`Paused ${LONG_FILE}.`);
  const paused = await timer.textContent();
  await page.waitForTimeout(600);
  await expect(timer).toHaveText(paused ?? '');
  await control(page, 'Stop').click();
  await expect(line).toHaveText(`Stopped ${LONG_FILE}.`);
  await expect(timer).toHaveText('0:00');

  const texts = await page.evaluate(
    () => (window as unknown as { statusTexts: string[] }).statusTexts,
  );
  expect(texts).toEqual([`Playing ${LONG_FILE}.`, `Paused ${LONG_FILE}.`, `Stopped ${LONG_FILE}.`]);
  expect(unexpected()).toEqual([]);
});

test('the playback controls are a labelled group, disabled with a visible reason until ready', async ({
  page,
}) => {
  const unexpected = collectErrors(page);
  await openPage(page);
  const group = controls(page);
  await expect(group).toBeVisible();
  await expect(group.getByRole('button')).toHaveText(['Play', 'Pause', 'Stop']);
  for (const name of ['Play', 'Pause', 'Stop']) {
    await expect(control(page, name)).toBeDisabled();
    await expect(control(page, name)).toHaveAccessibleName(name);
  }
  await expect(group).toHaveAccessibleDescription(TRANSPORT_HINT);
  await expect(page.getByTestId('transport-hint')).toHaveText(TRANSPORT_HINT);

  await openFixture(page);
  for (const name of ['Play', 'Pause', 'Stop']) await expect(control(page, name)).toBeEnabled();
  await expect(page.getByTestId('transport-hint')).toHaveCount(0);
  await expect(group).not.toHaveAttribute('aria-describedby');
  // The group adds no tab stop of its own.
  await expect(group).not.toHaveAttribute('tabindex');
  expect(unexpected()).toEqual([]);
});

test('keyboard: Tab moves from the file input through Play, Pause and Stop, which Enter and Space operate', async ({
  page,
  browserName,
}) => {
  const unexpected = collectErrors(page);
  await openPage(page);
  await openFixture(page, LONG_FIXTURE);
  const line = page.getByTestId('viewer-status');
  const [play, pause, stop] = ['Play', 'Pause', 'Stop'].map((name) => control(page, name)) as [
    Locator,
    Locator,
    Locator,
  ];
  await focusWithKeyboard(page, browserName, fileInput(page), play);
  await page.keyboard.press('Enter');
  await expect(line).toHaveText(`Playing ${LONG_FILE}.`);
  await focusWithKeyboard(page, browserName, play, pause);
  await page.keyboard.press('Space');
  await expect(line).toHaveText(`Paused ${LONG_FILE}.`);
  await focusWithKeyboard(page, browserName, pause, stop);
  await page.keyboard.press('Enter');
  await expect(line).toHaveText(`Stopped ${LONG_FILE}.`);
  if (browserName !== 'webkit') {
    // After Stop, Tab leaves the transport (the position and hints are not tab stops).
    await page.keyboard.press('Tab');
    const next = await page.evaluate(() => {
      const active = document.activeElement;
      return active && active !== document.body
        ? `${active.tagName}${active.getAttribute('role') ? `[role=${active.getAttribute('role')}]` : ''}`
        : 'none';
    });
    expect(next).not.toMatch(/timer|status|group/);
  }
  expect(unexpected()).toEqual([]);
});

test('an import error is the danger Alert, describes the input and does not block a retry', async ({
  page,
}) => {
  const unexpected = collectErrors(page);
  await openPage(page);
  await openInvalidFile(page);
  const error = page.getByTestId('viewer-error');
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(error).toHaveText('The file could not be imported.');
  // The status line does not repeat the error; it says what it means for playback.
  await expect(page.getByTestId('viewer-status')).toHaveText('No score is ready to play.');
  // The error is part of the input's description, after the instructions.
  await expect(fileInput(page)).toHaveAccessibleDescription(
    `${HINT} The file could not be imported.`,
  );
  expect(await liveRegions(page)).toEqual(['viewer-status', 'viewer-error']);
  // The meaning is in the text: no colour-only cue.
  await expect(error).toContainText('could not be imported');
  await expect(control(page, 'Play')).toBeDisabled();
  await expect(page.getByTestId('diagnostics')).toBeVisible();

  // Recoverable: the input still works and a valid file clears the error.
  await expect(fileInput(page)).toBeEnabled();
  await openFixture(page);
  await expect(error).toHaveCount(0);
  await expect(fileInput(page)).toHaveAccessibleDescription(HINT);
  await expect(control(page, 'Play')).toBeEnabled();
  expect(unexpected()).toEqual([]);
});

for (const theme of THEMES) {
  test(`${theme} theme: text colours, hint contrast and visible focus on the file input`, async ({
    page,
    browserName,
  }) => {
    const unexpected = collectErrors(page);
    await openPage(page, theme);
    const t = colors[theme];
    await expect(page.getByTestId('viewer-status')).toHaveCSS('color', rgb(t['text.default']));
    const hint = page.getByText(HINT);
    await expect(hint).toHaveCSS('color', rgb(t['text.muted']));
    await expect(page.getByTestId('transport-hint')).toHaveCSS('color', rgb(t['text.muted']));
    const hintRatio = contrast(channels(t['text.muted']), channels(t['bg.canvas']));
    const statusRatio = contrast(channels(t['text.default']), channels(t['bg.canvas']));
    expect(hintRatio).toBeGreaterThanOrEqual(4.5);
    expect(statusRatio).toBeGreaterThanOrEqual(4.5);

    const input = fileInput(page);
    await focusWithKeyboard(page, browserName, newComposition(page), input);
    await expect(input).toHaveCSS('outline-color', rgb(t['focus.ring']));
    await expect(input).toHaveCSS('outline-width', '2px');

    await openInvalidFile(page);
    const error = page.getByTestId('viewer-error');
    await expect(error).toHaveCSS('border-left-color', rgb(t['status.danger']));
    await expect(error).toHaveCSS('color', rgb(t['text.default']));
    console.log(
      `[${browserName}] ${theme} studio text: status/canvas ${statusRatio.toFixed(2)}:1; hints/canvas ${hintRatio.toFixed(2)}:1`,
    );
    expect(unexpected()).toEqual([]);
  });
}

for (const viewport of [
  { name: 'narrow', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]) {
  test(`${viewport.name} viewport (${viewport.width} × ${viewport.height}): no overflow, no overlap, focus ring inside the page`, async ({
    page,
    browserName,
  }) => {
    const unexpected = collectErrors(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    /** No horizontal overflow, and `selectors` stacked top to bottom without overlap. */
    const expectStacked = async (selectors: string[]) => {
      const layout = await page.locator('.studio-local').evaluate((root, list) => {
        const parts = list.map((selector) => {
          const element = root.querySelector(selector);
          if (!element) throw new Error(`missing ${selector}`);
          const rect = element.getBoundingClientRect();
          return {
            selector,
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
          };
        });
        return {
          parts,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      }, selectors);
      expect(layout.overflow).toBeLessThanOrEqual(0);
      for (let i = 1; i < layout.parts.length; i++) {
        const [above, below] = [layout.parts[i - 1], layout.parts[i]];
        if (!above || !below) continue;
        expect(below.top, `${below.selector} below ${above.selector}`).toBeGreaterThanOrEqual(
          above.bottom - 0.5,
        );
        expect(below.right).toBeLessThanOrEqual(viewport.width);
      }
    };
    await openPage(page);
    // No score open: the failed state shows the error, the notes and the transport with its hint.
    await openInvalidFile(page);
    await expectStacked([
      '.studio-field',
      '[data-testid="viewer-status"]',
      '[data-testid="viewer-error"]',
      '.studio-transport',
      '[data-testid="transport-hint"]',
    ]);
    // A score open: a refused file keeps it; the error sits above the enabled transport.
    await openFixture(page);
    await fileInput(page).setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a score'),
    });
    await expect(page.getByTestId('viewer-error')).toHaveText(
      'The file could not be imported. The open score was not changed.',
    );
    await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready');
    await expectStacked([
      '.studio-field',
      '[data-testid="viewer-status"]',
      '[data-testid="viewer-error"]',
      '.studio-transport',
    ]);
    // Every control fits with its focus ring (2 px outline + 2 px offset) inside the viewport.
    for (const element of [
      fileInput(page),
      control(page, 'Play'),
      control(page, 'Pause'),
      control(page, 'Stop'),
    ]) {
      const box = await element.boundingBox();
      if (!box) throw new Error('not rendered');
      expect(box.x - 4).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width + 4).toBeLessThanOrEqual(viewport.width);
    }
    await focusWithKeyboard(page, browserName, newComposition(page), fileInput(page));
    await expect(fileInput(page)).toHaveCSS('outline-style', 'solid');
    expect(unexpected()).toEqual([]);
  });
}
