// Storybook 10.6 for @musichub/ui (owner decisions U2, U3): stories next to their components,
// the React + Vite framework, Tailwind v4 through its Vite plugin (the same source CSS the package
// compiles), and the Vitest addon that runs the stories as browser tests. No telemetry.
import tailwindcss from '@tailwindcss/vite';
import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-vitest'],
  framework: { name: '@storybook/react-vite', options: {} },
  core: { disableTelemetry: true },
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: [...(viteConfig.plugins ?? []), tailwindcss()],
  }),
};

export default config;
