import path from 'node:path';
import { colors, type ThemeName } from '@musichub/design-tokens';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForScoreSettled } from './support/score-settled';

// The first consumer of @musichub/ui (DESIGN_SYSTEM.md §6): the Play, Pause and Stop controls of
// `/studio/local` are the shared Button, styled by the compiled package CSS
// (`@musichub/ui/styles.css`, imported in the root layout) against a production build without
// Tailwind. Expected colours come from @musichub/design-tokens, never from copied literals.
// Playwright Chromium, Firefox and WebKit only (WebKit is not Safari); the contrast ratios are measured
// WCAG 2.x formulas on computed colours, not a WCAG audit. Playback behaviour itself is covered by
// studio-local.spec.ts.
const FIXTURE = path.resolve(
  import.meta.dirname,
  '../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);
const THEMES: ThemeName[] = ['light', 'dark'];
const CONTROLS = [
  { name: 'Play', variant: 'primary' },
  { name: 'Pause', variant: 'secondary' },
  { name: 'Stop', variant: 'secondary' },
] as const;

type Rgb = { r: number; g: number; b: number };

/** `#RRGGBB` → the `rgb(r, g, b)` string getComputedStyle returns. */
function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** sRGB channels 0–1 of an opaque `#RRGGBB` token value. */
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

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function setTheme(page: Page, theme: ThemeName) {
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
}

async function openFixture(page: Page) {
  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await waitForScoreSettled(page);
}

const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Focus a control from the keyboard. Playwright WebKit does not move focus to buttons with Tab
 * (WebKit's default tab behaviour); there it is focused after a key press, so that
 * :focus-visible applies as it does for Tab. */
async function focusWithKeyboard(page: Page, browserName: string, from: Locator, to: Locator) {
  if (browserName === 'webkit') {
    await page.keyboard.press('Shift');
    await to.focus();
  } else {
    await from.press('Tab');
  }
  await expect(to).toBeFocused();
  expect(await to.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
}

test('the production build serves the compiled @musichub/ui CSS, not Tailwind source', async ({
  page,
}) => {
  await page.goto('/studio/local');
  const hrefs = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
  expect(hrefs.length).toBeGreaterThan(0);
  const css = (
    await Promise.all(hrefs.map(async (href) => (await page.request.get(href)).text()))
  ).join('\n');
  // The package's compiled utilities and its theme mapping onto the token variables.
  expect(css).toContain('.ui\\:bg-primary');
  expect(css).toContain('.ui\\:focus-visible\\:outline-ring:focus-visible');
  expect(css).toMatch(/--primary:\s*var\(--mh-color-button-primary-bg\)/);
  // The token stylesheet is there too, and no Tailwind source reached the app.
  expect(css).toContain('--mh-color-button-primary-bg:');
  for (const directive of ['@tailwind', '@apply', '@theme', '@source', '@utility']) {
    expect(css, directive).not.toContain(directive);
  }
  expect(css).not.toMatch(/@import\s+["']tailwindcss/);
});

test('the controls are the shared Button, disabled until a score is ready', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  for (const { name, variant } of CONTROLS) {
    const button = control(page, name);
    await expect(button).toHaveAttribute('type', 'button');
    await expect(button).toHaveAttribute('data-variant', variant);
    await expect(button).toHaveAttribute('data-size', 'sm');
    await expect(button).toBeDisabled();
    await expect(button).toHaveCSS('opacity', '0.5');
    await expect(button).toHaveCSS('pointer-events', 'none');
  }
  // Activating a disabled control does nothing.
  await control(page, 'Play').dispatchEvent('click');
  await expect(page.getByTestId('clock-state')).toHaveAttribute('data-state', 'stopped');

  await openFixture(page);
  for (const { name } of CONTROLS) {
    const button = control(page, name);
    await expect(button).toBeEnabled();
    await expect(button).toHaveCSS('opacity', '1');
    await expect(button).toHaveCSS('height', '32px');
  }
  expect(errors).toEqual([]);
});

test('keyboard: the controls take visible focus and Enter and Space drive the transport', async ({
  page,
  browserName,
}) => {
  const errors = collectErrors(page);
  await page.goto('/studio/local');
  await openFixture(page);
  const clock = page.getByTestId('clock-state');
  const [play, pause, stop] = CONTROLS.map(({ name }) => control(page, name)) as [
    Locator,
    Locator,
    Locator,
  ];

  await focusWithKeyboard(page, browserName, page.getByTestId('new-composition'), play);
  await expect(play).toHaveCSS('outline-style', 'solid');
  await expect(play).toHaveCSS('outline-width', '2px');
  await expect(play).toHaveCSS('outline-color', rgb(colors.light['focus.ring']));
  await page.keyboard.press('Enter');
  await expect(clock).toHaveAttribute('data-state', /^(waiting|playing)$/);

  await focusWithKeyboard(page, browserName, play, pause);
  await page.keyboard.press('Space');
  await expect(clock).toHaveAttribute('data-state', 'paused');

  await focusWithKeyboard(page, browserName, pause, stop);
  await page.keyboard.press('Enter');
  await expect(clock).toHaveAttribute('data-state', 'stopped');
  expect(errors).toEqual([]);
});

for (const theme of THEMES) {
  test(`${theme} theme (data-theme="${theme}"): token colours, label contrast and focus ring`, async ({
    page,
    browserName,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/studio/local');
    await openFixture(page);
    await setTheme(page, theme);
    const t = colors[theme];
    const canvas = channels(t['bg.canvas']);
    const expected = {
      primary: { bg: t['button.primary.bg'], fg: t['button.primary.fg'], border: null },
      secondary: { bg: t['bg.surface'], fg: t['text.default'], border: t['border.strong'] },
    };
    const measured: string[] = [];
    for (const { name, variant } of CONTROLS) {
      const button = control(page, name);
      const { bg, fg, border } = expected[variant];
      await expect(button).toHaveCSS('background-color', rgb(bg));
      await expect(button).toHaveCSS('color', rgb(fg));
      if (border) await expect(button).toHaveCSS('border-top-color', rgb(border));
      const label = contrast(channels(fg), channels(bg));
      expect(label, `${theme} ${name} label`).toBeGreaterThanOrEqual(4.5);
      measured.push(`${name} label ${label.toFixed(2)}:1`);
      if (border) {
        const edge = contrast(channels(border), canvas);
        measured.push(`${name} border/canvas ${edge.toFixed(2)}:1`);
      }
    }
    // The focus ring of a keyboard-focused control.
    const play = control(page, 'Play');
    await focusWithKeyboard(page, browserName, page.getByTestId('new-composition'), play);
    await expect(play).toHaveCSS('outline-color', rgb(t['focus.ring']));
    const ring = contrast(channels(t['focus.ring']), canvas);
    expect(ring, `${theme} focus ring`).toBeGreaterThanOrEqual(3);
    measured.push(`focus ring/canvas ${ring.toFixed(2)}:1`);
    test.info().annotations.push({ type: `contrast (${theme})`, description: measured.join('; ') });
    console.log(`[${browserName}] ${theme}: ${measured.join('; ')}`);
    expect(errors).toEqual([]);
  });
}
