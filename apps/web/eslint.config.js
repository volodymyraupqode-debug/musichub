import next from '@musichub/config/eslint/next';
import { defineConfig } from 'eslint/config';

export default defineConfig(
  next,
  { settings: { next: { rootDir: import.meta.dirname } } },
  // Copied alphaTab runtime, generated at dev/build time (musichub-copy-alphatab-assets).
  { ignores: ['public/alphatab/**'] },
);
