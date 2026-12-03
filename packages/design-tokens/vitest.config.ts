import preset from '@musichub/config/vitest/node';
import { defineConfig, mergeConfig } from 'vitest/config';

// The generated values are the product: keep the package fully covered.
export default mergeConfig(
  preset,
  defineConfig({
    test: {
      coverage: {
        exclude: ['src/**/*.test.ts', 'src/test-support/**'],
        thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
      },
    },
  }),
);
