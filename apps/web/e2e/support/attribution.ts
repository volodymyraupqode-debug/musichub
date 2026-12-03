import { expect, type Page } from '@playwright/test';

// Geometric check of alphaTab 1.9.0's "♪ alphaTab.net" attribution (owner decision N3; PROJECT_SPEC.md
// §7). alphaTab draws the mark as filled outlines (`AttributionGlyph`) appended to the staff-line
// path of the bar it ends at, so it has no text node or element of its own. In the rendered SVG it
// is the set of closed sub-paths of a `<path>` in the score that are not staff lines (staff lines
// are sub-paths at most 2 user units high and at least 10 times wider than high). The check maps
// those outlines to page coordinates and requires them to be painted and unclipped:
// - every ancestor up to the document is displayed, visible, not transparent and without clip-path;
// - the outlines lie inside every clipping box on the way up (an element whose overflow is not
//   `visible`, the SVG viewport included) and inside the score viewer;
// - at the centre of each unclipped outline the topmost element is the score's SVG content (nothing
//   covers it).
// No coordinates are hard-coded: everything is measured from the page.

export type Box = { left: number; top: number; right: number; bottom: number };

export type AttributionReport = {
  /** Number of attribution outlines found (one per closed sub-path). */
  outlines: number;
  /** Union of the outlines in page (client) coordinates. */
  box: Box | null;
  /** The first ancestor that hides the mark (display, visibility, opacity, clip-path). */
  hiddenBy: string | null;
  /** The first clipping box that cuts the mark. */
  clippedBy: string | null;
  /** An element painted on top of the mark. */
  coveredBy: string | null;
  /** The mark lies inside the score viewer (`[data-testid=score]`). */
  insideViewer: boolean;
  /** The `fill` of the path that carries the mark (alphaTab's staff-line colour). */
  fill: string | null;
};

/**
 * The text "alphaTab.net" alone has 12 glyphs; each is at least one closed outline. Fewer means the
 * mark was not found (or not drawn completely).
 */
export const MIN_ATTRIBUTION_OUTLINES = 12;

export async function inspectAttribution(page: Page): Promise<AttributionReport> {
  return page.evaluate(() => {
    const describe = (element: Element) => {
      const id = element.getAttribute('data-testid');
      return `${element.tagName.toLowerCase()}${id ? `[data-testid=${id}]` : ''}`;
    };
    const viewer = document.querySelector('[data-testid=score]');
    if (!viewer) throw new Error('score viewer not found');

    // Sub-path boxes of every path in the score, in the path's user units.
    type Outline = { path: SVGPathElement; x0: number; y0: number; x1: number; y1: number };
    const outlines: Outline[] = [];
    for (const path of viewer.querySelectorAll('svg path')) {
      const data = path.getAttribute('d') ?? '';
      for (const subpath of data.split(/(?=M)/)) {
        const numbers = (subpath.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
        if (numbers.length < 4) continue;
        const xs = numbers.filter((_, i) => i % 2 === 0);
        const ys = numbers.filter((_, i) => i % 2 === 1);
        const box = {
          path: path as SVGPathElement,
          x0: Math.min(...xs),
          y0: Math.min(...ys),
          x1: Math.max(...xs),
          y1: Math.max(...ys),
        };
        const width = box.x1 - box.x0;
        const height = box.y1 - box.y0;
        const staffLine = height <= 2 && width >= 10 * Math.max(height, 0.1);
        if (!staffLine && width > 0 && height > 0) outlines.push(box);
      }
    }
    // Only outlines in the path that holds the most of them (the mark is in one staff-line path).
    const counts = new Map<SVGPathElement, number>();
    for (const outline of outlines) counts.set(outline.path, (counts.get(outline.path) ?? 0) + 1);
    const [markPath] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
    const mark = outlines.filter((outline) => outline.path === markPath);
    const report = {
      outlines: mark.length,
      box: null as { left: number; top: number; right: number; bottom: number } | null,
      hiddenBy: null as string | null,
      clippedBy: null as string | null,
      coveredBy: null as string | null,
      insideViewer: false,
      fill: null as string | null,
    };
    if (!markPath || mark.length === 0) return report;
    report.fill = markPath.getAttribute('fill');

    const matrix = markPath.getScreenCTM();
    if (!matrix) return report;
    const toClient = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(matrix);
    const boxes = mark.map((outline) => {
      const a = toClient(outline.x0, outline.y0);
      const b = toClient(outline.x1, outline.y1);
      return {
        left: Math.min(a.x, b.x),
        top: Math.min(a.y, b.y),
        right: Math.max(a.x, b.x),
        bottom: Math.max(a.y, b.y),
      };
    });
    const box = {
      left: Math.min(...boxes.map((b) => b.left)),
      top: Math.min(...boxes.map((b) => b.top)),
      right: Math.max(...boxes.map((b) => b.right)),
      bottom: Math.max(...boxes.map((b) => b.bottom)),
    };
    report.box = box;

    const inside = (inner: typeof box, outer: DOMRect | typeof box, tolerance = 0.5) =>
      inner.left >= outer.left - tolerance &&
      inner.top >= outer.top - tolerance &&
      inner.right <= outer.right + tolerance &&
      inner.bottom <= outer.bottom + tolerance;
    report.insideViewer = inside(box, viewer.getBoundingClientRect());
    const clipBoxes: { left: number; top: number; right: number; bottom: number }[] = [];

    for (let element: Element | null = markPath; element; element = element.parentElement) {
      const style = getComputedStyle(element);
      if (
        !report.hiddenBy &&
        (style.display === 'none' ||
          style.visibility !== 'visible' ||
          Number(style.opacity) === 0 ||
          (style.clipPath !== 'none' && style.clipPath !== ''))
      ) {
        report.hiddenBy = describe(element);
      }
      const clips =
        element instanceof SVGSVGElement ||
        (element !== document.documentElement &&
          element !== document.body &&
          (style.overflowX !== 'visible' || style.overflowY !== 'visible'));
      if (clips && element !== markPath) {
        const rect = element.getBoundingClientRect();
        // The padding box: the border box without the borders (scrollbars excluded too).
        const clip =
          element instanceof SVGSVGElement
            ? rect
            : {
                left: rect.left + element.clientLeft,
                top: rect.top + element.clientTop,
                right: rect.left + element.clientLeft + element.clientWidth,
                bottom: rect.top + element.clientTop + element.clientHeight,
              };
        clipBoxes.push(clip);
        if (!report.clippedBy && !inside(box, clip)) report.clippedBy = describe(element);
      }
    }

    // Nothing painted on top: at the centre of each outline that no clip box cuts (clipping is
    // reported above), the topmost element is the score's SVG.
    const svg = markPath.ownerSVGElement;
    for (const outline of boxes) {
      if (!clipBoxes.every((clip) => inside(outline, clip))) continue;
      const x = (outline.left + outline.right) / 2;
      const y = (outline.top + outline.bottom) / 2;
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top && svg && top !== svg && !svg.contains(top)) {
        report.coveredBy = describe(top);
        break;
      }
    }
    return report;
  });
}

/** Scrolls the mark into the viewport, then asserts that it is drawn, unclipped and uncovered. */
export async function expectAttributionVisible(page: Page): Promise<AttributionReport> {
  const before = await inspectAttribution(page);
  if (before.box) {
    await page.evaluate(
      (top) => window.scrollTo(0, Math.max(0, window.scrollY + top - 100)),
      before.box.top,
    );
  }
  const report = await inspectAttribution(page);
  expect(report.outlines, 'attribution outlines').toBeGreaterThanOrEqual(MIN_ATTRIBUTION_OUTLINES);
  expect(report, 'alphaTab attribution visibility').toMatchObject({
    hiddenBy: null,
    clippedBy: null,
    coveredBy: null,
    insideViewer: true,
  });
  return report;
}
