// A separate consumer without Tailwind (owner decision U4): this Vitest project has no Tailwind
// plugin and imports the built package (dist) and its compiled CSS exactly as an app would. The
// computed styles prove that the plain CSS works on its own, in both themes.
import '@musichub/design-tokens/tokens.css';
import '../dist/styles.css';
import { colors } from '@musichub/design-tokens';
import { createRoot } from 'react-dom/client';
import { expect, test } from 'vitest';
import { Button } from '../dist/index.js';

const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

async function render(theme: 'light' | 'dark') {
  const host = document.createElement('div');
  host.setAttribute('data-theme', theme);
  document.body.append(host);
  createRoot(host).render(
    <>
      <Button>Primary</Button>
      <Button variant="secondary" size="sm">
        Secondary
      </Button>
    </>,
  );
  await expect.poll(() => host.querySelectorAll('button').length).toBe(2);
  return host;
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: the built Button with the compiled CSS takes the theme's token colours`, async () => {
    const host = await render(theme);
    const [primary, secondary] = [...host.querySelectorAll('button')];
    if (!primary || !secondary) throw new Error('not rendered');
    const t = colors[theme];
    expect(getComputedStyle(primary).backgroundColor).toBe(rgb(t['button.primary.bg']));
    expect(getComputedStyle(primary).color).toBe(rgb(t['button.primary.fg']));
    expect(getComputedStyle(secondary).backgroundColor).toBe(rgb(t['bg.surface']));
    expect(getComputedStyle(secondary).borderTopColor).toBe(rgb(t['border.strong']));
    expect(getComputedStyle(secondary).height).toBe('32px');
    expect(getComputedStyle(primary).height).toBe('36px');
    host.remove();
  });
}

test('the compiled CSS does not reset the page (no Tailwind preflight)', async () => {
  const heading = document.createElement('h1');
  heading.textContent = 'Heading';
  document.body.append(heading);
  // Browser default: h1 is bold with a margin; Tailwind's preflight would remove both.
  expect(getComputedStyle(heading).fontWeight).toBe('700');
  expect(Number.parseFloat(getComputedStyle(heading).marginTop)).toBeGreaterThan(0);
  heading.remove();
});
