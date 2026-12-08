import path from 'node:path';
import { colors, type ThemeName } from '@musichub/design-tokens';
import { expect, test, type Page } from '@playwright/test';
import { expectAttributionVisible, inspectAttribution } from './support/attribution';

// Notation colours applied when alphaTab is created (owner decisions Q1–Q4, 2026-12-03;
// DESIGN_SYSTEM.md §5): the web app passes the light notation tokens to createBrowserPlayback,
// which sets alphaTab's `display.resources`. Checked on the colours alphaTab writes into its SVG;
// nothing here changes that SVG. Playwright Chromium, Firefox and WebKit only (WebKit is not Safari).
const FIXTURE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');
const NOTATION = colors.light;
const THEMES: ThemeName[] = ['light', 'dark'];

const luminance = (hex: string) =>
  [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** Every `fill` value in the score's SVG with its element counts, upper-cased. */
async function fills(page: Page) {
  return page.evaluate(() => {
    const counts: Record<string, Record<string, number>> = {};
    for (const element of document.querySelectorAll('[data-testid=score] svg *')) {
      const fill = element.getAttribute('fill');
      if (!fill) continue;
      const key = fill.toUpperCase();
      counts[key] ??= {};
      const byTag = counts[key];
      byTag[element.tagName] = (byTag[element.tagName] ?? 0) + 1;
    }
    return counts;
  });
}

async function openFixture(page: Page) {
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await expect
    .poll(async () => (await inspectAttribution(page)).outlines, { timeout: 30_000 })
    .toBeGreaterThan(0);
}

test('alphaTab draws only the notation token colours: ink, muted ink, staff line', async ({
  page,
}) => {
  await openFixture(page);
  const used = await fills(page);
  expect(Object.keys(used).sort()).toEqual(
    [
      NOTATION['notation.ink'],
      NOTATION['notation.inkMuted'],
      NOTATION['notation.staffLine'],
    ].sort(),
  );
  // No alphaTab default remains: staff lines #A5A5A5, red bar numbers, black glyphs.
  for (const fallback of ['#A5A5A5', '#C80000', '#000000', '#222211']) {
    expect(used[fallback], fallback).toBeUndefined();
  }
  // Glyphs and score text in ink; bar numbers (text) in muted ink; staff lines in the staff-line colour.
  expect(used[NOTATION['notation.ink']]?.text ?? 0).toBeGreaterThan(0);
  expect(used[NOTATION['notation.inkMuted']]?.text ?? 0).toBeGreaterThan(0);
  expect(used[NOTATION['notation.staffLine']]?.path ?? 0).toBeGreaterThan(0);
});

for (const theme of THEMES) {
  test(`${theme} theme: the attribution takes the staff-line token and stays ≥ 3:1 on the paper`, async ({
    page,
  }) => {
    await openFixture(page);
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme,
    );
    const report = await expectAttributionVisible(page);
    expect(report.fill?.toUpperCase()).toBe(NOTATION['notation.staffLine']);
    const paper = colors[theme]['notation.paper'];
    expect(paper).toBe(colors.light['notation.paper']);
    const ratio = contrast(report.fill ?? '#FFFFFF', paper);
    expect(ratio, `attribution ${report.fill} on ${paper}`).toBeGreaterThanOrEqual(3);
  });
}

test('the notation colours are the same in both app themes', async ({ page }) => {
  await openFixture(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  const light = await fills(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  expect(await fills(page)).toEqual(light);
  expect(colors.dark['notation.ink']).toBe(colors.light['notation.ink']);
  expect(colors.dark['notation.staffLine']).toBe(colors.light['notation.staffLine']);
});
