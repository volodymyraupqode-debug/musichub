// Alert stories (DESIGN_SYSTEM.md §6; UI audit 2026-12-07 §7). Each story with a `play` function is
// also a Vitest browser test (Playwright Chromium and WebKit, `pnpm --filter @musichub/ui test`).
// They check the variants, the default and overridden roles, the optional title, the token colours
// in both themes and the measured contrast. No automated accessibility audit is run and no WCAG
// compliance is claimed; no screen reader is tested.
import { colors, type ThemeName } from '@musichub/design-tokens';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { contrast, hex, parseColour } from '../test-support/colour';
import { Alert, type AlertVariant } from './alert';

const VARIANTS: AlertVariant[] = ['info', 'success', 'warning', 'danger'];

/** The status token of each variant. */
const STATUS = {
  info: 'status.info',
  success: 'status.success',
  warning: 'status.warning',
  danger: 'status.danger',
} as const;

const TITLES: Record<AlertVariant, string> = {
  info: 'Import notes',
  success: 'Score loaded',
  warning: 'Partly imported',
  danger: 'Import failed',
};

const meta = {
  title: 'Components/Alert',
  component: Alert,
  args: { children: 'The file could not be imported.' },
  argTypes: {
    variant: { control: 'inline-radio', options: VARIANTS },
    title: { control: 'text' },
    role: { control: 'text' },
  },
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

const rgb = (value: string) => {
  const { r, g, b } = hex(value);
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
};

/** The theme of the story: the preview wraps it in a `[data-theme]` element inside the canvas. */
function storyTheme(canvasElement: HTMLElement): ThemeName {
  const scope = canvasElement.querySelector('[data-theme]');
  if (!scope) throw new Error('no [data-theme] wrapper');
  return scope.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function variantList() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 480 }}>
      {VARIANTS.map((variant) => (
        <Alert key={variant} variant={variant} title={TITLES[variant]} data-testid={variant}>
          {`A ${variant} message with a title.`}
        </Alert>
      ))}
      <Alert variant="danger" data-testid="untitled">
        A danger message without a title.
      </Alert>
    </div>
  );
}

/** Colours from the tokens of the story's theme, and the measured contrast of each pair. */
async function checkVariants(canvasElement: HTMLElement) {
  const theme = storyTheme(canvasElement);
  const t = colors[theme];
  const canvas = within(canvasElement);
  const measured: string[] = [];
  for (const variant of VARIANTS) {
    const alert = canvas.getByTestId(variant);
    const status = t[STATUS[variant]];
    const style = getComputedStyle(alert);
    expect(alert.dataset.variant).toBe(variant);
    expect(alert.getAttribute('role')).toBe(variant === 'danger' ? 'alert' : 'status');
    expect(style.backgroundColor, `${variant} background`).toBe(rgb(t['bg.surface']));
    expect(style.color, `${variant} message`).toBe(rgb(t['text.default']));
    expect(style.borderLeftStyle).toBe('solid');
    expect(style.borderLeftWidth).toBe('4px');
    expect(style.borderLeftColor, `${variant} border`).toBe(rgb(status));
    // Only the inline-start border is drawn.
    for (const side of ['Top', 'Right', 'Bottom'] as const) {
      expect(style[`border${side}Width`], `${variant} ${side}`).toBe('0px');
    }
    const title = alert.querySelector('[data-slot="alert-title"]');
    if (!title) throw new Error(`${variant}: no title`);
    expect(title.textContent).toBe(TITLES[variant]);
    expect(getComputedStyle(title).color, `${variant} title`).toBe(rgb(status));
    expect(alert.querySelector('[data-slot="alert-message"]')?.textContent).toBe(
      `A ${variant} message with a title.`,
    );

    const surface = hex(t['bg.surface']);
    const titleRatio = contrast(parseColour(getComputedStyle(title).color), surface);
    const messageRatio = contrast(parseColour(style.color), surface);
    const borderRatio = contrast(parseColour(style.borderLeftColor), hex(t['bg.canvas']));
    const borderOnSurface = contrast(parseColour(style.borderLeftColor), surface);
    expect(titleRatio, `${theme} ${variant} title`).toBeGreaterThanOrEqual(4.5);
    expect(messageRatio, `${theme} ${variant} message`).toBeGreaterThanOrEqual(4.5);
    expect(borderRatio, `${theme} ${variant} border/canvas`).toBeGreaterThanOrEqual(3);
    expect(borderOnSurface, `${theme} ${variant} border/surface`).toBeGreaterThanOrEqual(3);
    measured.push(
      `${variant}: title/surface ${titleRatio.toFixed(2)}, message/surface ${messageRatio.toFixed(2)}, border/canvas ${borderRatio.toFixed(2)}, border/surface ${borderOnSurface.toFixed(2)}`,
    );
  }
  const untitled = canvas.getByTestId('untitled');
  expect(untitled.querySelector('[data-slot="alert-title"]')).toBeNull();
  expect(untitled.textContent).toBe('A danger message without a title.');
  console.log(`[alert contrast] ${theme}: ${measured.join('; ')}`);
}

/** The default: info, `role="status"`. */
export const Default: Story = {
  args: { children: 'Playback starts after the score is loaded.' },
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole('status');
    expect(alert.dataset.variant).toBe('info');
    expect(alert).toHaveTextContent('Playback starts after the score is loaded.');
    expect(alert.querySelector('[data-slot="alert-title"]')).toBeNull();
  },
};

export const Info: Story = {
  args: { variant: 'info', title: 'Import notes', children: 'Two features were not imported.' },
};

export const Success: Story = {
  args: { variant: 'success', title: 'Score loaded', children: 'Every track is ready to play.' },
};

export const Warning: Story = {
  args: {
    variant: 'warning',
    title: 'Partly imported',
    children: 'Some markings could not be imported.',
  },
};

export const Danger: Story = {
  args: { variant: 'danger', title: 'Import failed', children: 'The file could not be imported.' },
};

/** A message without a title. */
export const WithoutTitle: Story = {
  args: { variant: 'danger', children: 'The file could not be imported.' },
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole('alert');
    expect(alert.querySelector('[data-slot="alert-title"]')).toBeNull();
    expect(alert).toHaveTextContent('The file could not be imported.');
  },
};

/** All variants in the light theme (the default). */
export const VariantsLight: Story = {
  render: variantList,
  play: async ({ canvasElement }) => {
    expect(storyTheme(canvasElement)).toBe('light');
    await checkVariants(canvasElement);
  },
};

/** All variants in the dark theme (`data-theme="dark"`). */
export const VariantsDark: Story = {
  render: variantList,
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    expect(storyTheme(canvasElement)).toBe('dark');
    await checkVariants(canvasElement);
  },
};

/** Default roles: danger is an `alert`, the others are `status`; a caller's `role` replaces them. */
export const Roles: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 480 }}>
      {VARIANTS.map((variant) => (
        <Alert key={variant} variant={variant} data-testid={variant}>
          {variant}
        </Alert>
      ))}
      <Alert variant="danger" role="status" data-testid="danger-as-status">
        A danger message announced politely.
      </Alert>
      <Alert variant="info" role="alert" data-testid="info-as-alert">
        An info message announced at once.
      </Alert>
      <Alert variant="warning" role="note" data-testid="warning-as-note">
        A static note, not a live region.
      </Alert>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByTestId('info')).toHaveAttribute('role', 'status');
    expect(canvas.getByTestId('success')).toHaveAttribute('role', 'status');
    expect(canvas.getByTestId('warning')).toHaveAttribute('role', 'status');
    expect(canvas.getByTestId('danger')).toHaveAttribute('role', 'alert');
    expect(canvas.getByTestId('danger-as-status')).toHaveAttribute('role', 'status');
    expect(canvas.getByTestId('info-as-alert')).toHaveAttribute('role', 'alert');
    expect(canvas.getByTestId('warning-as-note')).toHaveAttribute('role', 'note');
    // The override keeps the variant's colours.
    expect(canvas.getByTestId('danger-as-status').dataset.variant).toBe('danger');
    // Not focusable: an Alert is not a control and adds no tab stop.
    for (const alert of canvasElement.querySelectorAll('[data-variant]')) {
      expect((alert as HTMLElement).tabIndex).toBe(-1);
    }
  },
};

/** Rich content: a link inside the message keeps working; long text wraps. */
export const RichContent: Story = {
  args: {
    variant: 'warning',
    title: 'Partly imported',
    children: (
      <>
        Some markings of this long message could not be imported and are listed in the import notes;
        see <a href="#notes">the import notes</a> for every feature that was skipped.
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole('status');
    const link = within(alert).getByRole('link', { name: 'the import notes' });
    expect(link).toHaveAttribute('href', '#notes');
    expect(alert.scrollWidth).toBeLessThanOrEqual(alert.clientWidth + 1);
  },
};

/** A caller's className is merged (tailwind-merge with the ui: prefix). */
export const ClassNameOverride: Story = {
  args: { className: 'ui:px-3', children: 'Narrow padding.' },
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole('status');
    expect(alert.className).toContain('ui:px-3');
    expect(alert.className).not.toContain('ui:px-4');
  },
};
