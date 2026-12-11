import { readFile } from 'node:fs/promises';
import { colors } from '@musichub/design-tokens';
import { COMPOSITION_TEMPLATES } from '@musichub/music-model';
import { expect, test, type Page } from '@playwright/test';
import { waitForScoreSettled } from './support/score-settled';

// "New composition" in `/studio/local` (MUSIC_ENGINE.md §3.4a; DESIGN_SYSTEM.md §6) against the
// production build: the template dialog, `createDocumentFromTemplate` of `@musichub/music-model`
// in the browser, and the new document opened by the Studio's own load path. Nothing is saved or
// uploaded. Playwright Chromium, Firefox and WebKit only (WebKit is not Safari).

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return () => errors;
}

const opener = (page: Page) => page.getByRole('button', { name: 'New composition…' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'New composition' });
const status = (page: Page) => page.getByTestId('viewer-status');

async function openDialog(page: Page) {
  await page.goto('/studio/local');
  await expect(status(page)).toHaveAttribute('data-state', 'idle');
  await opener(page).click();
  await expect(dialog(page)).toBeVisible();
}

async function expectReady(page: Page) {
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await waitForScoreSettled(page);
}

test('the dialog lists every template by category, blank first and chosen; Cancel and Escape close it', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openDialog(page);
  await expect(opener(page)).toHaveAccessibleDescription(
    'Start from a blank score or an arrangement template. It opens here and is not saved.',
  );
  const d = dialog(page);
  await expect(d.getByRole('heading', { level: 3 })).toHaveText([
    'Blank',
    'Guitar templates',
    'Bass and drums templates',
    'Band templates',
    'Piano, voice and strings templates',
  ]);
  const radios = d.getByRole('radio');
  await expect(radios).toHaveCount(COMPOSITION_TEMPLATES.length);
  for (const template of COMPOSITION_TEMPLATES) {
    const radio = d.getByRole('radio', { name: template.name, exact: true });
    await expect(radio).toHaveCount(1);
    await expect(radio).toHaveAccessibleDescription(new RegExp(`^${escape(template.description)}`));
  }
  await expect(d.getByRole('radio', { name: 'Blank composition' })).toBeChecked();
  // What a template creates is shown before it is chosen: instruments and tuning.
  await expect(d.locator('[data-template-id="guitar-drop-d"]')).toContainText(
    'Guitar: Distortion guitar, Drop D tuning (D A D G B E)',
  );
  await expect(d.locator('[data-template-id="guitar-drop-d"]')).toContainText(
    '120 bpm · 4/4 · D major · 8 bars',
  );
  await d.getByRole('button', { name: 'Cancel' }).click();
  await expect(d).toBeHidden();
  await expect(opener(page)).toBeFocused();
  await opener(page).click();
  await expect(d).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await expect(status(page)).toHaveAttribute('data-state', 'idle'); // nothing was created
  expect(errors()).toEqual([]);
});

test('every template creates a document that the Studio opens, with its tracks', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  for (const template of COMPOSITION_TEMPLATES) {
    await opener(page).click();
    await dialog(page).getByRole('radio', { name: template.name, exact: true }).check();
    await dialog(page).getByLabel('Title', { exact: true }).fill(template.name);
    await dialog(page).getByRole('button', { name: 'Create composition' }).click();
    await expect(dialog(page)).toBeHidden();
    await expectReady(page);
    const count = template.tracks.length;
    await expect(status(page)).toHaveText(
      `${template.name} is ready to play: ${count} ${count === 1 ? 'track' : 'tracks'}.`,
    );
    await expect(page.getByTestId('track-name')).toHaveText(template.tracks.map((t) => t.name));
    await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  }
  expect(errors()).toEqual([]);
});

test('the chosen details are applied: title, tempo, time signature, key and bars', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openDialog(page);
  const d = dialog(page);
  await d.getByRole('radio', { name: 'Guitar, bass and drums', exact: true }).check();
  // A template brings its own defaults into the fields.
  await expect(d.getByLabel('Tempo (bpm)')).toHaveValue('120');
  await d.getByLabel('Title', { exact: true }).fill('Night drive');
  await d.getByLabel('Tempo (bpm)').fill('90');
  await d.getByLabel('Time signature').selectOption('3/4');
  await d.getByLabel('Key', { exact: true }).selectOption({ label: 'D major (2 sharps)' });
  await d.getByLabel('Bars').fill('4');
  await d.getByRole('button', { name: 'Create composition' }).click();
  await expectReady(page);
  await expect(status(page)).toHaveText('Night drive is ready to play: 3 tracks.');
  // 4 bars of 3/4 at 90 bpm: 12 quarter notes of 2/3 s = 8 s.
  await expect(page.getByTestId('duration')).toHaveText('0:08');
  await expect(page.getByTestId('track-name')).toHaveText(['Guitar', 'Bass', 'Drums']);
  // The dialog opens again with the last choice and title kept.
  await opener(page).click();
  await expect(d.getByRole('radio', { name: 'Guitar, bass and drums', exact: true })).toBeChecked();
  await expect(d.getByLabel('Title', { exact: true })).toHaveValue('Night drive');
  await page.keyboard.press('Escape');
  expect(errors()).toEqual([]);
});

test('an invalid detail is explained in the dialog and nothing is created until it is fixed', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openDialog(page);
  const d = dialog(page);
  const tempo = d.getByLabel('Tempo (bpm)');
  await tempo.fill('10');
  await d.getByRole('button', { name: 'Create composition' }).click();
  const error = d.getByTestId('template-error');
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(error).toHaveAttribute('data-variant', 'danger');
  await expect(error).toContainText('The composition could not be created.');
  await expect(error).toContainText('The tempo must be between 20 and 400 bpm.');
  await expect(tempo).toHaveAttribute('aria-invalid', 'true');
  await expect(tempo).toHaveAccessibleDescription(/20–400 .*The tempo must be between/);
  await expect(d).toBeVisible();
  await expect(status(page)).toHaveAttribute('data-state', 'idle');

  await d.getByLabel('Bars').fill('');
  await tempo.fill('100');
  await d.getByRole('button', { name: 'Create composition' }).click();
  await expect(error).toContainText('The number of bars must be a whole number from 1 to 256.');
  await expect(tempo).not.toHaveAttribute('aria-invalid');
  await d.getByLabel('Bars').fill('2');
  await d.getByRole('button', { name: 'Create composition' }).click();
  await expect(d).toBeHidden();
  await expectReady(page);
  await expect(status(page)).toHaveText('Untitled composition is ready to play: 1 track.');
  expect(errors()).toEqual([]);
});

test('keyboard: open with Enter, choose with the arrow keys, create with Enter in a field', async ({
  page,
  browserName,
}) => {
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  // The viewer is client-only: its controls exist once it reports the idle state.
  await expect(status(page)).toHaveAttribute('data-state', 'idle');
  if (browserName === 'webkit') {
    // Playwright WebKit does not move focus to buttons with Tab (WebKit's default tab behaviour).
    await page.keyboard.press('Shift');
    await opener(page).focus();
  } else {
    // The first tab stop of the page's studio: the button on the file field's label line.
    await page.locator('body').press('Tab');
  }
  await expect(opener(page)).toBeFocused();
  await expect(opener(page)).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  const d = dialog(page);
  await expect(d).toBeVisible();
  const blank = d.getByRole('radio', { name: 'Blank composition' });
  await blank.focus();
  await page.keyboard.press('ArrowDown'); // the next template in the one radio group
  await expect(d.getByRole('radio', { name: 'Electric guitar', exact: true })).toBeChecked();
  await expect(d.getByRole('radio', { name: 'Electric guitar', exact: true })).toBeFocused();
  await d.getByLabel('Title', { exact: true }).focus();
  await page.keyboard.type('Keys only');
  await page.keyboard.press('Enter'); // submits the form
  await expect(d).toBeHidden();
  await expectReady(page);
  await expect(page.getByTestId('track-name')).toHaveText(['Electric guitar']);
  expect(errors()).toEqual([]);
});

test('a new composition is exported like an opened file (alphaTex, Guitar Pro); a file opens after it', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openDialog(page);
  await dialog(page).getByRole('radio', { name: 'Drop-D guitar', exact: true }).check();
  await dialog(page).getByLabel('Title', { exact: true }).fill('Riff idea');
  await dialog(page).getByRole('button', { name: 'Create composition' }).click();
  await expectReady(page);

  const [tex] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download alphaTex file' }).click(),
  ]);
  expect(tex.suggestedFilename()).toMatch(/^Riff[ _]idea\.atex$/);
  const text = await readFile(await tex.path(), 'utf8');
  expect(text).toMatch(/^\\title "Riff idea"\n/);
  expect(text).toContain('\\tuning (E4 B3 G3 D3 A2 D2)');
  expect(text).toContain('\\ks d');
  const [gp] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Guitar Pro file' }).click(),
  ]);
  expect(gp.suggestedFilename()).toMatch(/^Riff[ _]idea\.gp$/);
  await expect(page.getByTestId('export-result')).toHaveAttribute('data-variant', 'success');

  // Opening the downloaded text replaces the new composition, as any file does.
  await page.getByLabel('Score file').setInputFiles({
    name: 'Riff idea.atex',
    mimeType: 'text/plain',
    buffer: Buffer.from(text, 'utf8'),
  });
  await expectReady(page);
  await expect(status(page)).toHaveText('Riff idea.atex is ready to play: 1 track.');
  await expect(page.getByTestId('export-result')).toHaveCount(0);
  expect(errors()).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} theme: the dialog uses the theme's tokens and the chosen card is marked`, async ({
    page,
  }) => {
    await page.goto('/studio/local');
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme,
    );
    await opener(page).click();
    const t = colors[theme];
    const d = dialog(page);
    await expect(d).toHaveCSS('background-color', rgb(t['bg.surface']));
    await expect(d).toHaveCSS('color', rgb(t['text.default']));
    const chosen = d.locator('[data-template-id="blank"]');
    await expect(chosen).toHaveCSS('border-top-color', rgb(t['accent.default']));
    await expect(chosen).toHaveCSS('border-top-width', '2px');
    await expect(d.locator('[data-template-id="piano"]')).toHaveCSS(
      'border-top-color',
      rgb(t['border.subtle']),
    );
  });
}

test('narrow viewport: the dialog fits the screen and scrolls inside itself', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await openDialog(page);
  const fit = await dialog(page).evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
      sideways: element.scrollWidth - element.clientWidth,
      scrolls: element.scrollHeight > element.clientHeight,
    };
  });
  expect(fit.left).toBeGreaterThanOrEqual(0);
  expect(fit.right).toBeLessThanOrEqual(375);
  expect(fit.top).toBeGreaterThanOrEqual(0);
  expect(fit.bottom).toBeLessThanOrEqual(700);
  expect(fit.sideways).toBeLessThanOrEqual(0);
  expect(fit.scrolls).toBe(true);
  const create = dialog(page).getByRole('button', { name: 'Create composition' });
  await create.scrollIntoViewIfNeeded();
  await expect(create).toBeInViewport();
  await create.click();
  await expectReady(page);
});

function rgb(hex: string): string {
  return `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
