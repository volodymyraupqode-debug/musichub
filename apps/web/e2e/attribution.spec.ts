import path from 'node:path';
import { colors } from '@musichub/design-tokens';
import { expect, test, type Page } from '@playwright/test';
import { expectAttributionVisible, inspectAttribution } from './support/attribution';

// The alphaTab attribution on a score of more than 10 bars (ROADMAP.md §Phase 1; PROJECT_SPEC.md §7;
// owner decision N3): drawn, inside the viewer, not clipped and not covered, measured from the
// rendered SVG. Both app themes (owner decision 2026-12-17, ADR-0002 A58): the dark theme is the
// app's dark theme with the light notation paper of owner decision T4 — notation colours are set
// once at creation (Q1–Q4, no runtime `applyTheme`), so the mark must stay drawn, unclipped,
// uncovered and readable (≥ 3:1) on the light paper inside a dark page. Playwright WebKit is not
// Safari.
const FIXTURE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');

async function openFixture(page: Page, theme: 'light' | 'dark' = 'light') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto('/studio/local');
  if (theme === 'dark') {
    // The dark theme is applied explicitly on <html> (no toggle until accounts, Phase 4), before the
    // score is opened, as a dark session would be.
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  }
  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  // The mark is drawn with the first system; wait until alphaTab has painted it.
  await expect
    .poll(async () => (await inspectAttribution(page)).outlines, { timeout: 30_000 })
    .toBeGreaterThan(0);
  return errors;
}

test('the attribution is drawn inside the viewer, unclipped and uncovered', async ({
  page,
}, testInfo) => {
  const errors = await openFixture(page);
  const report = await expectAttributionVisible(page);
  const box = report.box;
  if (!box) throw new Error('no attribution box');
  // Screenshot artifacts (attached to the report): the mark with a margin, and the whole viewer.
  const margin = 24;
  const markShot = testInfo.outputPath('attribution-mark.png');
  await page.screenshot({
    path: markShot,
    clip: {
      x: Math.max(0, box.left - margin),
      y: Math.max(0, box.top - margin),
      width: box.right - box.left + 2 * margin,
      height: box.bottom - box.top + 2 * margin,
    },
  });
  await testInfo.attach('attribution-mark', { path: markShot, contentType: 'image/png' });
  const viewerShot = testInfo.outputPath('attribution-viewer.png');
  await page.getByTestId('score').screenshot({ path: viewerShot });
  await testInfo.attach('attribution-viewer', { path: viewerShot, contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('negative control: the same check fails when the viewer clips the attribution', async ({
  page,
}) => {
  await openFixture(page);
  const visible = await expectAttributionVisible(page);
  const box = visible.box;
  if (!box) throw new Error('no attribution box');
  // Test-only condition: the viewer gets overflow: hidden and ends halfway through the mark (the
  // height is measured from the rendered mark, not hard-coded). The production page is unchanged.
  await page.getByTestId('score').evaluate(
    (viewer, middle) => {
      const top = viewer.getBoundingClientRect().top;
      viewer.style.overflow = 'hidden';
      viewer.style.height = `${middle - top}px`;
    },
    (box.top + box.bottom) / 2,
  );
  const clipped = await inspectAttribution(page);
  expect(clipped.outlines).toBe(visible.outlines); // still drawn, alphaTab did not re-render
  // Clipping is the only failing condition: still drawn, not hidden, not covered; the shrunken
  // viewer is the clip, so the mark now also extends past the viewer's box.
  expect(clipped).toMatchObject({
    clippedBy: 'div[data-testid=score]',
    hiddenBy: null,
    coveredBy: null,
    insideViewer: false,
  });
  await expect(expectAttributionVisible(page)).rejects.toThrow(/clippedBy/);
});

test('negative control: the same check fails when an element covers the attribution', async ({
  page,
}) => {
  await openFixture(page);
  const visible = await expectAttributionVisible(page);
  const box = visible.box;
  if (!box) throw new Error('no attribution box');
  // Test-only overlay over the measured mark.
  await page.evaluate((mark) => {
    const cover = document.createElement('div');
    cover.dataset.testid = 'test-cover';
    Object.assign(cover.style, {
      position: 'fixed',
      left: `${mark.left - 2}px`,
      top: `${mark.top - 2}px`,
      width: `${mark.right - mark.left + 4}px`,
      height: `${mark.bottom - mark.top + 4}px`,
      background: 'white',
      zIndex: '2147483647', // above alphaTab's own layers
    });
    document.body.append(cover);
  }, box);
  const covered = await inspectAttribution(page);
  expect(covered.coveredBy).toBe('div[data-testid=test-cover]');
  await expect(expectAttributionVisible(page)).rejects.toThrow(/coveredBy/);
});

const luminance = (hex: string) =>
  [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const rgbHex = (rgb: string) =>
  `#${(rgb.match(/\d+/g) ?? [])
    .slice(0, 3)
    .map((n) => Number(n).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;

test('dark theme: the attribution is drawn on the light paper inside a dark page, unclipped, uncovered, ≥ 3:1', async ({
  page,
}, testInfo) => {
  const errors = await openFixture(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // The page is dark; the notation paper stays light (T4).
  const pageBackground = await page
    .locator('body')
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(rgbHex(pageBackground)).toBe(colors.dark['bg.canvas']);
  const paper = await page
    .getByTestId('score')
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(rgbHex(paper)).toBe(colors.light['notation.paper']);

  const report = await expectAttributionVisible(page);
  expect(report.fill?.toUpperCase()).toBe(colors.light['notation.staffLine']);
  const ratio = contrast(report.fill ?? '#FFFFFF', colors.light['notation.paper']);
  expect(ratio, `attribution ${report.fill} on the paper`).toBeGreaterThanOrEqual(3);

  const box = report.box;
  if (!box) throw new Error('no attribution box');
  const margin = 24;
  const markShot = testInfo.outputPath('attribution-mark-dark.png');
  await page.screenshot({
    path: markShot,
    clip: {
      x: Math.max(0, box.left - margin),
      y: Math.max(0, box.top - margin),
      width: box.right - box.left + 2 * margin,
      height: box.bottom - box.top + 2 * margin,
    },
  });
  await testInfo.attach('attribution-mark-dark', { path: markShot, contentType: 'image/png' });
  expect(errors).toEqual([]);
});
