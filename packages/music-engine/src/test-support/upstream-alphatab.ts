// Test support: alphaTab 1.9.0 exactly as published, for guards that pin upstream behaviour
// (ADR-0009). The installed alphaTab carries MusicHub's pnpm patch
// (`patches/@coderline__alphatab@1.9.0.patch`); this rebuilds the published `alphaTab.core.mjs` by
// reversing the patch's hunks in memory, checks it against the published file's SHA-256, and
// imports it from a temporary file. `alphaTab.core.mjs` has no imports of its own. Not part of the
// build.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type * as AlphaTab from '@coderline/alphatab';

export const ALPHATAB_PATCH = path.resolve(
  import.meta.dirname,
  '../../../../patches/@coderline__alphatab@1.9.0.patch',
);

/**
 * SHA-256 of `dist/alphaTab.core.mjs` in the published `@coderline/alphatab` 1.9.0 package (the
 * reversed patch was compared byte for byte with the file pnpm downloaded, 2026-12-17).
 */
export const UPSTREAM_CORE_SHA256 =
  '7d5e9412c6d0a692c569f4b8a1afda0ef76be044f2538e6f8f43e907a2cf588e';

/** The installed (patched) `alphaTab.core.mjs` with every hunk of the patch for it reversed. */
export function upstreamCoreSource(): string {
  const require = createRequire(import.meta.url);
  const core = path.join(path.dirname(require.resolve('@coderline/alphatab')), 'alphaTab.core.mjs');
  let source = readFileSync(core, 'utf8');
  const section = readFileSync(ALPHATAB_PATCH, 'utf8')
    .split(/^diff --git /m)
    .find((part) => part.startsWith('a/dist/alphaTab.core.mjs '));
  if (!section) throw new Error('the patch has no section for dist/alphaTab.core.mjs');
  const hunks = section.split(/^@@[^\n]*\n/m).slice(1);
  for (const hunk of hunks) {
    const lines = hunk.split('\n');
    if (lines.at(-1) === '') lines.pop();
    const side = (keep: string) =>
      lines
        .filter((line) => line[0] === ' ' || line[0] === keep)
        .map((line) => `${line.slice(1)}\n`)
        .join('');
    const patched = side('+');
    const original = side('-');
    if (source.split(patched).length !== 2) {
      throw new Error('a hunk of the patch is not found exactly once in the installed alphaTab');
    }
    source = source.replace(patched, () => original);
  }
  return source;
}

let loaded: Promise<typeof AlphaTab> | undefined;

/** alphaTab 1.9.0 as published, imported once per test file. */
export function upstreamAlphaTab(): Promise<typeof AlphaTab> {
  loaded ??= (async () => {
    const source = upstreamCoreSource();
    const sha = createHash('sha256').update(source).digest('hex');
    if (sha !== UPSTREAM_CORE_SHA256) {
      throw new Error(`reversed alphaTab.core.mjs is not the published file (sha256 ${sha})`);
    }
    const dir = mkdtempSync(path.join(tmpdir(), 'musichub-alphatab-upstream-'));
    const file = path.join(dir, 'core.mjs');
    writeFileSync(file, source);
    try {
      return (await import(pathToFileURL(file).href)) as typeof AlphaTab;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  })();
  return loaded;
}
