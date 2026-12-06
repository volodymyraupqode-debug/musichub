// The built Alert with the compiled CSS in a consumer without Tailwind (owner decision U4; UI audit
// 2026-12-07 §7): this Vitest project has no Tailwind plugin and imports dist exactly as an app
// would. The computed styles prove that the plain CSS draws the Alert on its own, in both themes.
import '@musichub/design-tokens/tokens.css';
import '../dist/styles.css';
import { colors } from '@musichub/design-tokens';
import { createRoot } from 'react-dom/client';
import { expect, test } from 'vitest';
import { Alert } from '../dist/index.js';

const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

const STATUS = {
  info: 'status.info',
  success: 'status.success',
  warning: 'status.warning',
  danger: 'status.danger',
} as const;

for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: the built Alert with the compiled CSS takes the theme's token colours`, async () => {
    const host = document.createElement('div');
    host.setAttribute('data-theme', theme);
    document.body.append(host);
    createRoot(host).render(
      <>
        {(['info', 'success', 'warning', 'danger'] as const).map((variant) => (
          <Alert key={variant} variant={variant} title={`${variant} title`}>
            {`${variant} message`}
          </Alert>
        ))}
      </>,
    );
    await expect.poll(() => host.querySelectorAll('[data-variant]').length).toBe(4);
    const t = colors[theme];
    for (const alert of host.querySelectorAll<HTMLElement>('[data-variant]')) {
      const variant = alert.dataset.variant as keyof typeof STATUS;
      const style = getComputedStyle(alert);
      expect(alert.getAttribute('role')).toBe(variant === 'danger' ? 'alert' : 'status');
      expect(style.backgroundColor).toBe(rgb(t['bg.surface']));
      expect(style.color).toBe(rgb(t['text.default']));
      expect(style.borderLeftWidth).toBe('4px');
      expect(style.borderLeftColor).toBe(rgb(t[STATUS[variant]]));
      const title = alert.querySelector('[data-slot="alert-title"]');
      expect(title && getComputedStyle(title).color).toBe(rgb(t[STATUS[variant]]));
    }
    host.remove();
  });
}
