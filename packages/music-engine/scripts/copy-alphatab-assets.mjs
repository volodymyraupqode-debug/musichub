#!/usr/bin/env node
// Copies the alphaTab runtime assets that a browser page loads by URL into a versioned directory
// (owner decisions O3, O4, 2026-12-02; ADR-0004): `<out>/<alphaTab version>/`. Turbopack bundles
// alphaTab's render workers into the page; the audio worklet (`alphaTab.mjs`, which imports
// `alphaTab.core.mjs`), the Bravura font (alphaTab's default sources: woff2, woff, otf) and the
// SoundFont are fetched from `createBrowserPlayback`'s `assetBaseUrl`, so they are served as
// static files. Only the files listed below are copied, with their licence texts and alphaTab's
// own `LICENSE` and `LICENSE.header` from the package root (owner decision N1, `/legal/notices`).
// The installed alphaTab carries MusicHub's dependency patch (ADR-0009, `patches/`), so the copied
// `alphaTab.core.mjs` is the modified source; the patch itself is copied next to the licences as
// `MUSICHUB-MODIFICATIONS.patch` (MPL-2.0 §3.2: recipients learn what was modified and get its
// source form; `/legal/notices` shows it in full).
//
// alphaTab is resolved from this package (`@musichub/music-engine`), the only package that depends
// on it, so the app that runs the script needs no alphaTab dependency of its own.
//
// Usage: musichub-copy-alphatab-assets <out-dir>   (e.g. public/alphatab → public/alphatab/1.9.0/)
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';

/** The pinned alphaTab version (pnpm catalog); the asset directory is named after it. */
export const EXPECTED_ALPHATAB_VERSION = '1.9.0';

/** Files copied from alphaTab's `dist`, in this order (paths relative to `dist`). */
export const ALPHATAB_ASSETS = Object.freeze([
  'alphaTab.mjs',
  'alphaTab.core.mjs',
  'font/Bravura.woff2',
  'font/Bravura.woff',
  'font/Bravura.otf',
  'font/Bravura-OFL.txt',
  'soundfont/sonivox.sf2',
  'soundfont/LICENSE',
]);

/**
 * alphaTab's own licence files, copied from the package root (next to `dist`) into the root of the
 * asset directory (owner decision N1): the MPL-2.0 `LICENSE` with alphaTab's copyright notice and
 * `LICENSE.header` (integrated libraries, attribution). `/legal/notices` renders them.
 */
export const ALPHATAB_LICENSE_FILES = Object.freeze(['LICENSE', 'LICENSE.header']);

/** The name MusicHub's alphaTab modification is served under (ADR-0009). */
export const ALPHATAB_MODIFICATIONS_FILE = 'MUSICHUB-MODIFICATIONS.patch';

/** The repository's pnpm patch of the pinned alphaTab (`pnpm-workspace.yaml` `patchedDependencies`). */
export const ALPHATAB_PATCH = fileURLToPath(
  new URL(
    `../../../patches/@coderline__alphatab@${EXPECTED_ALPHATAB_VERSION}.patch`,
    import.meta.url,
  ),
);

/** Every file the script writes, relative to `<outDir>/<version>/`. */
export const ALPHATAB_COPIED_FILES = Object.freeze([
  ...ALPHATAB_ASSETS,
  ...ALPHATAB_LICENSE_FILES,
  ALPHATAB_MODIFICATIONS_FILE,
]);

/** alphaTab's `dist` directory, package root and version as resolved from this package. */
export function resolveAlphaTab() {
  const require = createRequire(import.meta.url);
  const dist = path.dirname(require.resolve('@coderline/alphatab'));
  const root = path.dirname(dist);
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  return { dist, root, version: manifest.version };
}

/**
 * Copies `ALPHATAB_ASSETS` from `dist`, `ALPHATAB_LICENSE_FILES` from the package `root` (by
 * default the parent of `dist`) and the repository's alphaTab `patch` (as
 * `ALPHATAB_MODIFICATIONS_FILE`) into `<outDir>/<version>/`, replacing that directory, and returns
 * it. Fails before writing anything when the version is not the pinned one or a source file is
 * missing.
 */
export function copyAlphaTabAssets({
  dist,
  root = path.dirname(dist),
  version,
  outDir,
  patch = ALPHATAB_PATCH,
}) {
  if (version !== EXPECTED_ALPHATAB_VERSION) {
    throw new Error(
      `alphaTab ${String(version)} found, but ${EXPECTED_ALPHATAB_VERSION} is pinned (ADR-0004)`,
    );
  }
  const missing = ALPHATAB_ASSETS.filter((file) => !existsSync(path.join(dist, file)));
  if (missing.length > 0) {
    throw new Error(`alphaTab assets missing in ${dist}: ${missing.join(', ')}`);
  }
  const missingLicenses = ALPHATAB_LICENSE_FILES.filter(
    (file) => !existsSync(path.join(root, file)),
  );
  if (missingLicenses.length > 0) {
    throw new Error(`alphaTab licence files missing in ${root}: ${missingLicenses.join(', ')}`);
  }
  if (!existsSync(patch)) {
    throw new Error(`MusicHub's alphaTab patch is missing: ${patch} (ADR-0009)`);
  }
  const target = path.join(outDir, version);
  rmSync(target, { recursive: true, force: true });
  for (const file of ALPHATAB_ASSETS) {
    const destination = path.join(target, file);
    mkdirSync(path.dirname(destination), { recursive: true });
    copyFileSync(path.join(dist, file), destination);
  }
  for (const file of ALPHATAB_LICENSE_FILES) {
    copyFileSync(path.join(root, file), path.join(target, file));
  }
  copyFileSync(patch, path.join(target, ALPHATAB_MODIFICATIONS_FILE));
  return target;
}

function main(argv) {
  const outDir = argv[0];
  if (!outDir || argv.length !== 1) {
    throw new Error('Usage: musichub-copy-alphatab-assets <out-dir>');
  }
  const target = copyAlphaTabAssets({ ...resolveAlphaTab(), outDir: path.resolve(outDir) });
  process.stdout.write(`alphaTab assets → ${path.relative(process.cwd(), target) || '.'}\n`);
}

// Run as a command (directly or through the package bin symlink), not when imported by tests.
function invokedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

const isMain = invokedDirectly();
if (isMain) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(
      `copy-alphatab-assets: ${error instanceof Error ? error.message : String(error)}
`,
    );
    process.exitCode = 1;
  }
}
