import path from 'node:path';
import { colors, type ThemeName } from '@musichub/design-tokens';
import { expect, test, type Page } from '@playwright/test';
import { expectAttributionVisible, inspectAttribution } from './support/attribution';

// Design tokens in the web app (DESIGN_SYSTEM.md §2, §4; T1–T5): the generated token stylesheet,
// the light and dark themes on <html data-theme>, the light notation paper in both themes, and the
// playback cursor and selection colours of the alphaTab viewer. Expected colours come from
// @musichub/design-tokens, never from copied literals. Playwright Chromium and WebKit only; WebKit
// is not Safari, and nothing here is a WCAG audit of the UI.
const FIXTURE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');
const THEMES: ThemeName[] = ['light', 'dark'];

/** `#RRGGBB` → the `rgb(r, g, b)` string getComputedStyle returns. */
function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** sRGB channels 0–1 and alpha of a computed colour (`rgb()`, `rgba()` or `color(srgb …)`). */
function parseColor(value: string): { r: number; g: number; b: number; a: number } {
  const srgb = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(value);
  if (srgb) {
    const [, r, g, b, a] = srgb;
    return { r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) };
  }
  const legacy = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(value);
  if (legacy) {
    const [, r, g, b, a] = legacy;
    return {
      r: Number(r) / 255,
      g: Number(g) / 255,
      b: Number(b) / 255,
      a: a === undefined ? 1 : Number(a),
    };
  }
  throw new Error(`unparsed colour ${value}`);
}

const LUMA = [0.2126, 0.7152, 0.0722];

/** WCAG 2.x contrast of two opaque sRGB colours (channels 0–1). */
function contrast(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) {
  const lum = ({ r, g, b: blue }: { r: number; g: number; b: number }) =>
    [r, g, blue]
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * (LUMA[i] ?? 0), 0);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A translucent colour composited over an opaque one. */
function over(
  top: { r: number; g: number; b: number; a: number },
  under: { r: number; g: number; b: number },
) {
  const mix = (t: number, u: number) => t * top.a + u * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b) };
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

const computed = (page: Page, selector: string, property: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

test('the server renders <html data-theme="light"> (the no-JS fallback) with the token stylesheet; a light system keeps it, without hydration errors', async ({
  page,
  request,
}) => {
  for (const route of ['/', '/studio/local', '/legal/notices']) {
    const html = await (await request.get(route)).text();
    expect(html, route).toMatch(/<html[^>]* data-theme="light"/);
  }
  const errors = collectErrors(page);
  await page.emulateMedia({ colorScheme: 'light' });
  for (const route of ['/', '/studio/local', '/legal/notices']) {
    await page.goto(route);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('h1')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('both themes: every token variable and the page colours come from the token stylesheet', async ({
  page,
}) => {
  await page.goto('/');
  for (const theme of THEMES) {
    await setTheme(page, theme);
    const variables = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return {
        canvas: style.getPropertyValue('--mh-color-bg-canvas').trim().toUpperCase(),
        text: style.getPropertyValue('--mh-color-text-default').trim().toUpperCase(),
        track12: style.getPropertyValue('--mh-color-track-12').trim().toUpperCase(),
        staffLine: style.getPropertyValue('--mh-color-notation-staff-line').trim().toUpperCase(),
      };
    });
    expect(variables.canvas.length).toBeGreaterThan(0);
    expect(rgbOf(variables.canvas)).toBe(rgb(colors[theme]['bg.canvas']));
    expect(rgbOf(variables.text)).toBe(rgb(colors[theme]['text.default']));
    expect(rgbOf(variables.track12)).toBe(rgb(colors[theme]['track.12']));
    expect(rgbOf(variables.staffLine)).toBe(rgb(colors[theme]['notation.staffLine']));
    expect(await computed(page, 'body', 'background-color')).toBe(rgb(colors[theme]['bg.canvas']));
    expect(await computed(page, 'body', 'color')).toBe(rgb(colors[theme]['text.default']));
    expect(await computed(page, 'html', 'color-scheme')).toBe(theme);
  }
});

/** A CSS hex value as `rgb()` (the build may shorten `#FFFFFF` to `#FFF`). */
function rgbOf(hex: string): string {
  const full = /^#[0-9A-F]{3}$/.test(hex)
    ? `#${[...hex.slice(1)].map((c) => c + c).join('')}`
    : hex;
  return rgb(full);
}

async function openFixture(page: Page) {
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  await expect(page.getByTestId('viewer-status')).toHaveText('ready', { timeout: 30_000 });
  await expect
    .poll(async () => (await inspectAttribution(page)).outlines, { timeout: 30_000 })
    .toBeGreaterThan(0);
}

for (const theme of THEMES) {
  test(`${theme} theme: the viewer keeps light notation paper, the attribution stays visible`, async ({
    page,
  }, testInfo) => {
    const errors = collectErrors(page);
    await openFixture(page);
    await setTheme(page, theme);
    await expect(page.locator('body')).toHaveCSS(
      'background-color',
      rgb(colors[theme]['bg.canvas']),
    );
    await expect(page.getByTestId('score')).toHaveCSS(
      'background-color',
      rgb(colors.light['notation.paper']),
    );
    expect(colors[theme]['notation.paper']).toBe(colors.light['notation.paper']);
    await expectAttributionVisible(page);
    const shot = testInfo.outputPath(`viewer-${theme}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    await testInfo.attach(`viewer-${theme}`, { path: shot, contentType: 'image/png' });
    expect(errors).toEqual([]);
  });

  test(`${theme} theme: the playback cursor is painted in the accent, ≥ 3:1 on the paper and its bar band`, async ({
    page,
  }, testInfo) => {
    await openFixture(page);
    await setTheme(page, theme);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByTestId('clock-state')).toHaveText(/^(waiting|playing)$/);
    await page.getByRole('button', { name: 'Pause' }).click();
    const beat = page.locator('[data-testid=score] .at-cursor-beat');
    const bar = page.locator('[data-testid=score] .at-cursor-bar');
    // The paper is light in both app themes (T4): the score container is `data-theme="light"`, so
    // the cursor uses the light accent on the light paper whatever the app theme is.
    await expect(page.getByTestId('score')).toHaveAttribute('data-theme', 'light');
    const accent = colors.light['accent.default'];
    const accentColour = parseColor(rgb(accent));
    const beatColour = parseColor(
      await beat.evaluate((element) => getComputedStyle(element).backgroundColor),
    );
    expect(beatColour.a).toBeCloseTo(0.75, 2);
    expect([beatColour.r, beatColour.g, beatColour.b].map((c) => Math.round(c * 255))).toEqual(
      [accentColour.r, accentColour.g, accentColour.b].map((c) => Math.round(c * 255)),
    );
    const paper = parseColor(rgb(colors.light['notation.paper']));
    expect(
      contrast(over(beatColour, paper), paper),
      'beat cursor on the paper',
    ).toBeGreaterThanOrEqual(3);
    const geometry = await page.evaluate(() => {
      const score = document.querySelector('[data-testid=score]')?.getBoundingClientRect();
      const cursor = document
        .querySelector('[data-testid=score] .at-cursor-beat')
        ?.getBoundingClientRect();
      const style = getComputedStyle(
        document.querySelector('[data-testid=score] .at-cursor-beat') as Element,
      );
      return {
        score: score?.toJSON(),
        cursor: cursor?.toJSON(),
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
      };
    });
    expect(geometry).toMatchObject({ display: 'block', visibility: 'visible', opacity: '1' });
    expect(geometry.cursor.width).toBeGreaterThan(0);
    expect(geometry.cursor.height).toBeGreaterThan(0);
    expect(geometry.cursor.left).toBeGreaterThanOrEqual(geometry.score.left);
    expect(geometry.cursor.right).toBeLessThanOrEqual(geometry.score.right);
    // The bar band is a translucent accent tint: visible on the paper, notes stay readable on it.
    const barColour = parseColor(
      await bar.evaluate((element) => getComputedStyle(element).backgroundColor),
    );
    expect(barColour.a).toBeCloseTo(0.15, 2);
    const band = over(barColour, paper);
    expect(contrast(band, paper)).toBeGreaterThan(1.1);
    expect(
      contrast(over(beatColour, band), band),
      'beat cursor on the bar band it sits in',
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrast(parseColor(rgb(colors.light['notation.ink'])), band),
      'ink on the bar band',
    ).toBeGreaterThanOrEqual(4.5);
    const shot = testInfo.outputPath(`cursor-${theme}.png`);
    await page.getByTestId('score').screenshot({ path: shot });
    await testInfo.attach(`cursor-${theme}`, { path: shot, contentType: 'image/png' });
  });

  test(`${theme} theme: selection rectangles get the accent tint, notes stay readable`, async ({
    page,
  }) => {
    await openFixture(page);
    await setTheme(page, theme);
    // No viewer feature selects a range yet (A‑B loop is later work). alphaTab draws a selection as
    // <div>s inside its `.at-selection` element; this test adds one there to check the style rule.
    const tint = await page.evaluate(() => {
      const wrapper = document.querySelector('[data-testid=score] .at-selection');
      if (!wrapper) throw new Error('no .at-selection');
      const probe = document.createElement('div');
      Object.assign(probe.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        width: '40px',
        height: '40px',
      });
      wrapper.append(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    });
    const selection = parseColor(tint);
    expect(selection.a).toBeCloseTo(0.25, 2);
    const paper = parseColor(rgb(colors.light['notation.paper']));
    const area = over(selection, paper);
    const accent = parseColor(rgb(colors.light['accent.default']));
    expect(Math.abs(area.b - accent.b) + Math.abs(area.r - accent.r)).toBeGreaterThan(0); // a tint, not the paper
    expect(contrast(area, paper)).toBeGreaterThan(1.3);
    expect(
      contrast(parseColor(rgb(colors.light['notation.ink'])), area),
      'ink on the selection',
    ).toBeGreaterThanOrEqual(4.5);
  });

  test(`${theme} theme: keyboard focus shows the focus-ring token`, async ({
    page,
    browserName,
  }) => {
    await page.goto('/studio/local');
    await expect(page.getByTestId('viewer-status')).toHaveText('idle');
    await setTheme(page, theme);
    const input = page.getByTestId('file-input');
    if (browserName === 'webkit') {
      // Playwright WebKit does not move focus to this control with Tab (WebKit's default tab
      // behaviour); focus it after a keyboard event so that :focus-visible applies as for Tab.
      await page.keyboard.press('Shift');
      await input.focus();
    } else {
      await page.locator('body').press('Tab');
      await expect(input).toBeFocused();
    }
    const focused = page.locator(':focus-visible');
    await expect(focused).toHaveCount(1);
    await expect(focused).toHaveCSS('outline-style', 'solid');
    await expect(focused).toHaveCSS('outline-width', '2px');
    await expect(focused).toHaveCSS('outline-color', rgb(colors[theme]['focus.ring']));
    const ring = parseColor(rgb(colors[theme]['focus.ring']));
    expect(contrast(ring, parseColor(rgb(colors[theme]['bg.canvas'])))).toBeGreaterThanOrEqual(3);
  });
}

test('narrow viewport (390 × 844): both themes render the viewer without horizontal page overflow', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFixture(page);
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await expect(page.getByTestId('score')).toHaveCSS(
      'background-color',
      rgb(colors.light['notation.paper']),
    );
    await expectAttributionVisible(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, 'horizontal page overflow (px)').toBeLessThanOrEqual(0);
    const shot = testInfo.outputPath(`viewer-narrow-${theme}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    await testInfo.attach(`viewer-narrow-${theme}`, { path: shot, contentType: 'image/png' });
  }
});

// Theme selection (owner decision 2026-12-03): follow the system setting until the theme is a user
// setting. The inline <head> script applies it before the body is painted.
for (const system of THEMES) {
  test(`system ${system}: the first paint already has the ${system} theme, no hydration errors`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme: system });
    // Recorded when the HTML is parsed, before any app script or React hydration runs.
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (window as unknown as { __firstPaint: unknown }).__firstPaint = {
          theme: document.documentElement.getAttribute('data-theme'),
          background: getComputedStyle(document.body).backgroundColor,
        };
      });
    });
    for (const route of ['/', '/studio/local', '/legal/notices']) {
      await page.goto(route);
      const first = await page.evaluate(
        () => (window as unknown as { __firstPaint: unknown }).__firstPaint,
      );
      expect(first, route).toEqual({ theme: system, background: rgb(colors[system]['bg.canvas']) });
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', system);
    }
    expect(errors).toEqual([]);
  });
}

test('follows a change of the system setting while the page is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/studio/local');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', rgb(colors.dark['bg.canvas']));
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('without JavaScript the server theme (light) applies', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/legal/notices');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('body')).toHaveCSS('background-color', rgb(colors.light['bg.canvas']));
  await context.close();
});
