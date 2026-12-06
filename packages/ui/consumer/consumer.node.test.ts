// Production build of a consumer without Tailwind (owner decision U4): Vite bundles
// consumer/app (the built package, its compiled CSS, the design tokens) with no Tailwind plugin.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { afterAll, expect, test } from 'vitest';

const outDir = mkdtempSync(path.join(tmpdir(), 'musichub-ui-consumer-'));
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

test('a Vite production build of a consumer without Tailwind contains the Button, the Alert and their CSS', async () => {
  await build({
    root: path.join(import.meta.dirname, 'app'),
    configFile: false,
    logLevel: 'silent',
    oxc: { jsx: { runtime: 'automatic' } },
    build: { outDir, emptyOutDir: true },
  });
  const assets = readdirSync(path.join(outDir, 'assets'));
  const css = assets
    .filter((file) => file.endsWith('.css'))
    .map((file) => readFileSync(path.join(outDir, 'assets', file), 'utf8'))
    .join('\n');
  const js = assets
    .filter((file) => file.endsWith('.js'))
    .map((file) => readFileSync(path.join(outDir, 'assets', file), 'utf8'))
    .join('\n');
  expect(css).toContain('--mh-color-bg-canvas'); // the design tokens
  expect(css).toContain('--destructive:'); // the theme mapping
  expect(css).toMatch(/\.ui\\:bg-destructive\{background-color:var\(--destructive\)\}/);
  expect(css).toContain('--warning:'); // the status mapping of the Alert
  expect(css).toMatch(/\.ui\\:border-warning\{border-color:var\(--warning\)\}/);
  expect(css).not.toMatch(/@tailwind|@apply|@theme|@source/);
  expect(js).toContain('data-variant');
  expect(js).toContain('Consumer');
  expect(js).toContain('Consumer alert');
});
