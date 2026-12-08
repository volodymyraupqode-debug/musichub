import { colors, type ThemeName } from '@musichub/design-tokens';
import { Button, type ButtonVariant } from '@musichub/ui';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// CSS cascade layers between the app and @musichub/ui (DESIGN_SYSTEM.md §6): the package declares
// Tailwind's layer order `theme, base, components, utilities`; the app's element-level baseline
// rules (`a`, `:focus-visible`) live in `@layer base`, so the package's component and utility
// styles win over them, whatever the import order. Regression test for the defect where the
// unlayered app rule `a { color: link }` gave `<Button asChild><a>` the link colour as its label
// (on the primary variant the same colour as its background, 1:1).
//
// Against the production build and its served CSS: `/legal/notices` (real app links) with the
// real Button markup rendered from the built package (`renderToStaticMarkup`) inserted into the
// page. Playwright Chromium, Firefox and WebKit only; WebKit is not Safari. Contrast is the WCAG 2.x
// formula on computed colours, not a WCAG audit.
const THEMES: ThemeName[] = ['light', 'dark'];
const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];

type Rgb = { r: number; g: number; b: number };

/** `#RRGGBB` → the `rgb(r, g, b)` string getComputedStyle returns. */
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

/** The intended label and background tokens of each variant (ghost: transparent on the canvas). */
function intended(theme: ThemeName, variant: ButtonVariant) {
  const t = colors[theme];
  return {
    primary: { fg: t['button.primary.fg'], bg: t['button.primary.bg'], opaque: true },
    secondary: { fg: t['text.default'], bg: t['bg.surface'], opaque: true },
    ghost: { fg: t['text.default'], bg: t['bg.canvas'], opaque: false },
    danger: { fg: t['bg.canvas'], bg: t['status.danger'], opaque: true },
  }[variant];
}

/** The real `<Button asChild><a>` markup of each variant, from the built package. */
const LINK_BUTTONS = renderToStaticMarkup(
  createElement(
    'div',
    { 'data-testid': 'link-buttons' },
    ...VARIANTS.map((variant) =>
      createElement(
        Button,
        { key: variant, asChild: true, variant, size: 'sm' },
        createElement('a', { href: '#alphatab' }, `${variant} link`),
      ),
    ),
  ),
);

async function setup(page: Page, theme: ThemeName) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto('/legal/notices');
  // Change the DOM only after React has hydrated it (React marks hydrated nodes with its own
  // properties); a change before hydration may be replaced by it.
  await page.waitForFunction(() => {
    const main = document.querySelector('main');
    return main !== null && Object.keys(main).some((key) => key.startsWith('__react'));
  });
  await page.evaluate(
    ({ markup, value }) => {
      document.documentElement.setAttribute('data-theme', value);
      document.querySelector('main')?.insertAdjacentHTML('afterbegin', markup);
    },
    { markup: LINK_BUTTONS, value: theme },
  );
  return errors;
}

/** Keyboard focus. Playwright WebKit does not move focus to links with Tab (WebKit's default tab
 * behaviour); there the element is focused after a key press, so that :focus-visible applies. */
async function focusWithKeyboard(page: Page, browserName: string, target: Locator) {
  if (browserName === 'webkit') {
    await page.keyboard.press('Shift');
    await target.focus();
  } else {
    await target.evaluate((element) => {
      const before = document.createElement('span');
      before.tabIndex = -1;
      element.before(before);
      before.focus();
    });
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
  expect(await target.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
}

test('the served CSS orders the layers theme, base, components, utilities, with the app baseline in base', async ({
  page,
}) => {
  await page.goto('/legal/notices');
  const hrefs = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
  const css = (
    await Promise.all(hrefs.map(async (href) => (await page.request.get(href)).text()))
  ).join('\n');
  // Layer order is the order of first appearance (statement or block).
  const order: string[] = [];
  for (const [, names] of css.matchAll(/@layer\s+([\w\s,-]+?)\s*[{;]/g)) {
    for (const name of (names ?? '').split(',').map((part) => part.trim())) {
      if (name && !order.includes(name)) order.push(name);
    }
  }
  expect(order.filter((name) => name !== 'properties')).toEqual([
    'theme',
    'base',
    'components',
    'utilities',
  ]);
  // The app's link and focus rules are inside @layer base, not unlayered.
  const base = [...css.matchAll(/@layer\s+base\s*\{/g)].map((match) => match.index);
  expect(base.length).toBeGreaterThan(0);
  expect(css).not.toMatch(/(^|\})\s*a\s*\{\s*color:\s*var\(--mh-color-link-default\)/);
});

for (const theme of THEMES) {
  test(`${theme} theme: <Button asChild><a> keeps its variant colours over the app's link style`, async ({
    page,
    browserName,
  }) => {
    const errors = await setup(page, theme);
    const t = colors[theme];
    const canvas = channels(t['bg.canvas']);
    const measured: string[] = [];
    for (const variant of VARIANTS) {
      const link = page.getByRole('link', { name: `${variant} link` });
      await expect(link).toHaveAttribute('data-variant', variant);
      const { fg, bg, opaque } = intended(theme, variant);
      await expect(link, `${variant} label`).toHaveCSS('color', rgb(fg));
      await expect(link, `${variant} background`).toHaveCSS(
        'background-color',
        opaque ? rgb(bg) : 'rgba(0, 0, 0, 0)',
      );
      const style = await link.evaluate((element) => {
        const computed = getComputedStyle(element);
        return { color: computed.color, background: computed.backgroundColor };
      });
      expect(style.color, `${variant}: label differs from background`).not.toBe(style.background);
      const ratio = contrast(channels(fg), opaque ? channels(bg) : canvas);
      expect(ratio, `${theme} ${variant}`).toBeGreaterThanOrEqual(4.5);
      measured.push(`${variant} ${ratio.toFixed(2)}:1`);
    }

    // The focus ring of a link-button is the Button's, in the focus token.
    const primary = page.getByRole('link', { name: 'primary link' });
    await focusWithKeyboard(page, browserName, primary);
    await expect(primary).toHaveCSS('outline-style', 'solid');
    await expect(primary).toHaveCSS('outline-width', '2px');
    await expect(primary).toHaveCSS('outline-color', rgb(t['focus.ring']));
    await expect(primary).toHaveCSS('outline-offset', '2px');
    const ring = contrast(channels(t['focus.ring']), canvas);
    expect(ring).toBeGreaterThanOrEqual(3);
    measured.push(`focus ring/canvas ${ring.toFixed(2)}:1`);

    console.log(`[${browserName}] ${theme} link-buttons: ${measured.join('; ')}`);
    test.info().annotations.push({ type: `contrast (${theme})`, description: measured.join('; ') });
    expect(errors).toEqual([]);
  });

  test(`${theme} theme: ordinary app links keep the global link colour and focus ring`, async ({
    page,
    browserName,
  }) => {
    const errors = await setup(page, theme);
    const t = colors[theme];
    const link = page.getByRole('navigation', { name: 'Notices' }).getByRole('link').first();
    await expect(link).toHaveCSS('color', rgb(t['link.default']));
    await focusWithKeyboard(page, browserName, link);
    await expect(link).toHaveCSS('outline-style', 'solid');
    await expect(link).toHaveCSS('outline-width', '2px');
    await expect(link).toHaveCSS('outline-color', rgb(t['focus.ring']));
    await expect(link).toHaveCSS('outline-offset', '2px');
    expect(errors).toEqual([]);
  });
}
