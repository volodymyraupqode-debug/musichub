import { colors, type ThemeName } from '@musichub/design-tokens';
import { expect, test, type Page } from '@playwright/test';

// The shared Alert (@musichub/ui; DESIGN_SYSTEM.md §6) as the error message of `/studio/local`,
// against the production build and the compiled package CSS: the danger variant with
// `role="alert"`, the unchanged test id and text, token colours in both themes. The invalid-file
// behaviour itself is covered by studio-local.spec.ts. Playwright Chromium, Firefox and WebKit only (WebKit
// is not Safari); contrast is the WCAG 2.x formula on computed colours, not a WCAG audit; no
// screen reader is tested.
const THEMES: ThemeName[] = ['light', 'dark'];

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

/** Opens a file that is not a score; alphaTab's own importer logs the failed parse. */
async function openInvalidFile(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto('/studio/local');
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await page.getByTestId('file-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a score'),
  });
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'failed');
  return () =>
    errors.filter((error) => !error.includes('[AlphaTab][ScoreLoader] Score import failed'));
}

test('the production build serves the compiled Alert styles and status mappings', async ({
  page,
}) => {
  await page.goto('/studio/local');
  const hrefs = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
  const css = (
    await Promise.all(hrefs.map(async (href) => (await page.request.get(href)).text()))
  ).join('\n');
  expect(css).toContain('.ui\\:border-destructive');
  expect(css).toContain('.ui\\:border-l-4');
  for (const name of ['info', 'success', 'warning']) {
    expect(css).toMatch(new RegExp(`--${name}:\\s*var\\(--mh-color-status-${name}\\)`));
  }
  expect(css).not.toMatch(/--danger:/);
  // The app's former .viewer-error rule is gone (the Alert styles the message).
  expect(css).not.toMatch(/(^|\})\s*\.viewer-error\s*\{/);
});

for (const theme of THEMES) {
  test(`${theme} theme: the import error is the shared danger Alert in token colours`, async ({
    page,
    browserName,
  }) => {
    const unexpected = await openInvalidFile(page);
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme,
    );
    const error = page.getByTestId('viewer-error');
    await expect(error).toHaveText('The file could not be imported.');
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toHaveAttribute('data-variant', 'danger');
    // Exposed as an alert with the message as its content (Next.js renders its own, empty
    // `role="alert"` route announcer as well, hence the name filter).
    await expect(
      page.getByRole('alert').filter({ hasText: 'The file could not be imported.' }),
    ).toHaveCount(1);
    // No title: the message carries the meaning in text.
    await expect(error.locator('[data-slot="alert-title"]')).toHaveCount(0);

    const t = colors[theme];
    await expect(error).toHaveCSS('background-color', rgb(t['bg.surface']));
    await expect(error).toHaveCSS('color', rgb(t['text.default']));
    await expect(error).toHaveCSS('border-left-style', 'solid');
    await expect(error).toHaveCSS('border-left-width', '4px');
    await expect(error).toHaveCSS('border-left-color', rgb(t['status.danger']));
    await expect(error).toHaveCSS('border-top-width', '0px');

    const message = contrast(channels(t['text.default']), channels(t['bg.surface']));
    const border = contrast(channels(t['status.danger']), channels(t['bg.canvas']));
    expect(message).toBeGreaterThanOrEqual(4.5);
    expect(border).toBeGreaterThanOrEqual(3);
    console.log(
      `[${browserName}] ${theme} viewer error: message/surface ${message.toFixed(2)}:1; border/canvas ${border.toFixed(2)}:1`,
    );

    // The transport stays disabled after a failed import.
    for (const name of ['Play', 'Pause', 'Stop']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
    }
    expect(unexpected()).toEqual([]);
  });
}
