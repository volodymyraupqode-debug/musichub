// Compiles the package CSS (owner decision U4): src/styles.css → dist/styles.css (Tailwind v4,
// utilities of the components plus the theme mapping) and src/theme.css → dist/theme.css. The
// output is plain CSS; consumers do not need Tailwind.
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [tailwindcss()],
  logLevel: 'warn',
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    cssMinify: false,
    rollupOptions: {
      input: { styles: file('./src/styles.css'), theme: file('./src/theme.css') },
      output: { assetFileNames: '[name][extname]', entryFileNames: '.vite-[name].js' },
    },
  },
});
