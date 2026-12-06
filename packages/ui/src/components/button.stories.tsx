// Button stories (owner decisions U5, U6). Each story with a `play` function is also a Vitest
// browser test (Playwright Chromium and WebKit, `pnpm --filter @musichub/ui test`). They check
// variants, sizes, both themes, contrast of the label on every state colour, keyboard interaction,
// focus visibility and disabled behaviour. No automated accessibility audit is run (U6) and no WCAG
// compliance is claimed.
import { colors, type ThemeName } from '@musichub/design-tokens';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  contrast,
  hex,
  over,
  parseColour,
  resolveBackground,
  type Rgba,
} from '../test-support/colour';
import { Button, type ButtonSize, type ButtonVariant } from './button';

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];
const SIZES: ButtonSize[] = ['sm', 'md'];

const meta = {
  title: 'Components/Button',
  component: Button,
  args: { children: 'Play', onClick: fn() },
  argTypes: {
    variant: { control: 'inline-radio', options: VARIANTS },
    size: { control: 'inline-radio', options: SIZES },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The theme scope of an element: the nearest `[data-theme]` ancestor. */
function themeOf(element: Element): ThemeName {
  return element.closest('[data-theme]')?.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** The theme of the story: the preview wraps it in a `[data-theme]` element inside the canvas. */
function storyTheme(canvasElement: HTMLElement): ThemeName {
  const scope = canvasElement.querySelector('[data-theme]');
  if (!scope) throw new Error('no [data-theme] wrapper');
  return themeOf(scope);
}

/** The variant's background and its hover/pressed colours, composited over the page canvas. */
function stateColours(button: HTMLElement, variant: ButtonVariant): Record<string, Rgba> {
  const canvas = hex(colors[themeOf(button)]['bg.canvas']);
  const name = variant === 'danger' ? 'destructive' : variant;
  const base = parseColour(getComputedStyle(button).backgroundColor);
  const states: Record<string, Rgba> = { base: over(base, canvas) };
  for (const state of ['hover', 'active']) {
    states[state] = over(resolveBackground(button, `var(--${name}-${state})`), canvas);
  }
  return states;
}

function expectLabelContrast(button: HTMLElement, variant: ButtonVariant) {
  const label = parseColour(getComputedStyle(button).color);
  for (const [state, background] of Object.entries(stateColours(button, variant))) {
    const ratio = contrast(label, background);
    expect(
      ratio,
      `${themeOf(button)} ${variant} ${state}: ${ratio.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

const rgb = (value: string) => {
  const { r, g, b } = hex(value);
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
};

/** The base colours of each variant, from the design tokens of the button's theme. */
function expectVariantColours(button: HTMLElement, variant: ButtonVariant) {
  const t = colors[themeOf(button)];
  const style = getComputedStyle(button);
  const expected = {
    primary: { bg: rgb(t['button.primary.bg']), fg: rgb(t['button.primary.fg']), border: null },
    secondary: {
      bg: rgb(t['bg.surface']),
      fg: rgb(t['text.default']),
      border: rgb(t['border.strong']),
    },
    ghost: { bg: 'rgba(0, 0, 0, 0)', fg: rgb(t['text.default']), border: null },
    danger: { bg: rgb(t['status.danger']), fg: rgb(t['bg.canvas']), border: null },
  }[variant];
  expect(style.backgroundColor, `${variant} background`).toBe(expected.bg);
  expect(style.color, `${variant} label`).toBe(expected.fg);
  if (expected.border) expect(style.borderTopColor, `${variant} border`).toBe(expected.border);
  expect(style.borderTopStyle).toBe('solid');
}

function variantGrid() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {SIZES.map((size) => (
        <div key={size} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {VARIANTS.map((variant) => (
            <Button key={variant} variant={variant} size={size}>
              {`${variant} ${size}`}
            </Button>
          ))}
        </div>
      ))}
    </div>
  );
}

async function checkVariants(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  for (const variant of VARIANTS) {
    for (const size of SIZES) {
      const button = canvas.getByRole('button', { name: `${variant} ${size}` });
      expect(button.dataset.variant).toBe(variant);
      expect(button.dataset.size).toBe(size);
      expectVariantColours(button, variant);
      expectLabelContrast(button, variant);
    }
  }
  // Sizes: md is taller than sm; both are at least 32 px high (pointer target).
  const sm = canvas.getByRole('button', { name: 'primary sm' }).getBoundingClientRect();
  const md = canvas.getByRole('button', { name: 'primary md' }).getBoundingClientRect();
  expect(sm.height).toBeGreaterThanOrEqual(32);
  expect(md.height).toBeGreaterThan(sm.height);
}

export const Primary: Story = {};

/** All variants and sizes in the light theme (the default). */
export const VariantsLight: Story = {
  render: variantGrid,
  play: async ({ canvasElement }) => {
    expect(storyTheme(canvasElement)).toBe('light');
    await checkVariants(canvasElement);
  },
};

/** All variants and sizes in the dark theme (`data-theme="dark"`). */
export const VariantsDark: Story = {
  render: variantGrid,
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    expect(storyTheme(canvasElement)).toBe('dark');
    await checkVariants(canvasElement);
  },
};

/** A light-theme scope inside the dark theme takes the light values (nested data-theme). */
export const NestedThemes: Story = {
  globals: { theme: 'dark' },
  render: (args) => (
    <div style={{ display: 'flex', gap: 12 }}>
      <Button {...args}>Dark scope</Button>
      <div data-theme="light" style={{ padding: 8, background: 'var(--mh-color-bg-canvas)' }}>
        <Button {...args}>Light scope</Button>
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dark = canvas.getByRole('button', { name: 'Dark scope' });
    const light = canvas.getByRole('button', { name: 'Light scope' });
    expect(getComputedStyle(dark).backgroundColor).toBe(rgb(colors.dark['button.primary.bg']));
    expect(getComputedStyle(light).backgroundColor).toBe(rgb(colors.light['button.primary.bg']));
  },
};

/** Keyboard: Tab focuses, Enter and Space activate; the focus ring is visible. */
export const Keyboard: Story = {
  args: { children: 'Keyboard' },
  play: async ({ args, canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Keyboard' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.tab();
    expect(button).toHaveFocus();
    expect(button.matches(':focus-visible')).toBe(true);
    const style = getComputedStyle(button);
    expect(style.outlineStyle).toBe('solid');
    expect(style.outlineWidth).toBe('2px');
    expect(style.outlineColor).toBe(rgb(colors.light['focus.ring']));
    expect(Number.parseFloat(style.outlineOffset)).toBeGreaterThanOrEqual(2);
    const ring = parseColour(style.outlineColor);
    expect(contrast(ring, hex(colors.light['bg.canvas']))).toBeGreaterThanOrEqual(3);
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(args.onClick).toHaveBeenCalledTimes(2);
  },
};

/** The focus ring in the dark theme. */
export const KeyboardDark: Story = {
  args: { children: 'Keyboard' },
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Keyboard' });
    await userEvent.tab();
    expect(button).toHaveFocus();
    const style = getComputedStyle(button);
    expect(style.outlineColor).toBe(rgb(colors.dark['focus.ring']));
    const ring = parseColour(style.outlineColor);
    expect(contrast(ring, hex(colors.dark['bg.canvas']))).toBeGreaterThanOrEqual(3);
  },
};

/** Disabled: not focusable with Tab, does not activate, dimmed; the label stays. */
export const Disabled: Story = {
  args: { children: 'Disabled', disabled: true },
  render: (args) => (
    <div style={{ display: 'flex', gap: 12 }}>
      <Button {...args} />
      <Button variant="secondary">After</Button>
    </div>
  ),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Disabled' });
    expect(button).toBeDisabled();
    await userEvent.tab();
    expect(button).not.toHaveFocus();
    expect(canvas.getByRole('button', { name: 'After' })).toHaveFocus();
    // Click it anyway (bypassing the pointer-events check): a disabled button does not activate.
    await userEvent.click(button, { pointerEventsCheck: 0 });
    expect(args.onClick).not.toHaveBeenCalled();
    const style = getComputedStyle(button);
    expect(style.opacity).toBe('0.5');
    expect(style.pointerEvents).toBe('none');
  },
};

/** Clicking activates; a form ancestor is not submitted (type="button"). */
export const Click: Story = {
  args: { children: 'Click' },
  render: (args) => (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        throw new Error('the button submitted the form');
      }}
    >
      <Button {...args} />
    </form>
  ),
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Click' }));
    expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/** asChild: a link gets the button styles and stays a link. */
export const AsLink: Story = {
  render: () => (
    <Button asChild variant="secondary">
      <a href="#target">Open notices</a>
    </Button>
  ),
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Open notices' });
    expect(link.tagName).toBe('A');
    expect(link).not.toHaveAttribute('type');
    expect(link.dataset.variant).toBe('secondary');
    expectVariantColours(link, 'secondary');
  },
};

/** A caller's className overrides a conflicting utility (tailwind-merge with the ui: prefix). */
export const ClassNameOverride: Story = {
  args: { children: 'Wide', className: 'ui:px-3', size: 'md' },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Wide' });
    expect(button.className).toContain('ui:px-3');
    expect(button.className).not.toContain('ui:px-4');
  },
};
