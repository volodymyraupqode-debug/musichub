import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectAttributionVisible, inspectAttribution } from './support/attribution';

// The alphaTab attribution on a score of more than 10 bars (ROADMAP.md §Phase 1; PROJECT_SPEC.md §7;
// owner decision N3): drawn, inside the viewer, not clipped and not covered, measured from the
// rendered SVG. Light (default) rendering only: the dark theme waits for `applyTheme`. Playwright
// WebKit is not Safari.
const FIXTURE = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');

async function openFixture(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto('/studio/local');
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
