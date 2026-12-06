// Test-only colour helpers (not part of the package): computed CSS colours, compositing and the WCAG
// 2.x contrast ratio (relative luminance of sRGB). They measure token-level requirements only; no
// claim of WCAG compliance follows from them.

export type Rgba = { r: number; g: number; b: number; a: number };

/** Parses `rgb()`, `rgba()` and `color(srgb …)` as computed by Chromium and WebKit (channels 0–1). */
export function parseColour(value: string): Rgba {
  const srgb = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/.exec(value);
  if (srgb) {
    const [, r, g, b, a] = srgb;
    return { r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) };
  }
  const legacy = /^rgba?\((\d+(?:\.\d+)?), (\d+(?:\.\d+)?), (\d+(?:\.\d+)?)(?:, ([\d.]+))?\)$/.exec(
    value,
  );
  if (legacy) {
    const [, r, g, b, a] = legacy;
    return {
      r: Number(r) / 255,
      g: Number(g) / 255,
      b: Number(b) / 255,
      a: a === undefined ? 1 : Number(a),
    };
  }
  throw new Error(`unparsed colour: ${value}`);
}

/** `#RRGGBB` as an opaque colour. */
export function hex(value: string): Rgba {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16) / 255);
  return { r: r ?? 0, g: g ?? 0, b: b ?? 0, a: 1 };
}

/** `top` composited over the opaque `under`. */
export function over(top: Rgba, under: Rgba): Rgba {
  const mix = (t: number, u: number) => t * top.a + u * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

const LUMA = [0.2126, 0.7152, 0.0722];
const luminance = ({ r, g, b }: Rgba) =>
  [r, g, b]
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * (LUMA[i] ?? 0), 0);

/** WCAG 2.x contrast ratio of two opaque colours. */
export function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The computed value of `background-color: <expression>` inside `scope`. */
export function resolveBackground(scope: Element, expression: string): Rgba {
  const probe = document.createElement('span');
  probe.style.backgroundColor = expression;
  scope.append(probe);
  const value = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return parseColour(value);
}
