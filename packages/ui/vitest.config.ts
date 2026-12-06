// Vitest for @musichub/ui (owner decision U6): browser tests in Playwright Chromium and WebKit
// (Vitest Browser), plus Node checks of the compiled package.
// - storybook: every story's play function, rendered with the Storybook preview and the package's
//   source CSS compiled by Tailwind (the same build as Storybook).
// - consumer: a separate consumer without Tailwind that imports the built package (dist) and its
//   compiled CSS, as an app would.
// - node: static checks of the compiled CSS, the public declarations and the package boundaries.
// Turbo builds dist before `test` (packages/ui/turbo.json); run `pnpm build` first when calling vitest directly.
import { fileURLToPath } from 'node:url';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// A fresh object per project: Vitest names the instances in place ("<project> (chromium)").
const browser = () => ({
  enabled: true,
  headless: true,
  provider: playwright(),
  instances: [{ browser: 'chromium' as const }, { browser: 'webkit' as const }],
});

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          storybookTest({ configDir: fileURLToPath(new URL('./.storybook', import.meta.url)) }),
          tailwindcss(),
        ],
        test: {
          name: 'storybook',
          browser: browser(),
          setupFiles: ['./.storybook/vitest.setup.ts'],
        },
      },
      {
        test: {
          name: 'consumer',
          include: ['consumer/**/*.browser.test.tsx'],
          browser: browser(),
        },
      },
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts', 'consumer/**/*.node.test.ts'],
        },
      },
    ],
  },
});
