// The package-owned alphaTab asset copy (owner decisions O3, O4; ADR-0004): exactly the listed
// files of the pinned alphaTab, into `<out>/1.9.0/`, repeatable, failing before any write when a
// source file or the version is wrong. The paths must be the ones `browserSettings` configures.
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALPHATAB_ASSETS,
  ALPHATAB_COPIED_FILES,
  ALPHATAB_LICENSE_FILES,
  ALPHATAB_MODIFICATIONS_FILE,
  ALPHATAB_PATCH,
  EXPECTED_ALPHATAB_VERSION,
  copyAlphaTabAssets,
  resolveAlphaTab,
} from '../../scripts/copy-alphatab-assets.mjs';
import { browserSettings } from './setup.js';

const SCRIPT = path.join(import.meta.dirname, '../../scripts/copy-alphatab-assets.mjs');
const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'musichub-alphatab-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Every file below `dir`, relative, sorted. */
function files(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      const full = path.join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(path.relative(dir, full).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

describe('copy-alphatab-assets', () => {
  it('resolves the pinned alphaTab from music-engine', () => {
    const { dist, version } = resolveAlphaTab();
    expect(version).toBe(EXPECTED_ALPHATAB_VERSION);
    expect(version).toBe('1.9.0');
    expect(dist).toMatch(/@coderline[/\\]alphatab[/\\]dist$/);
  });

  it('copies exactly the listed files, byte for byte, into <out>/1.9.0/', () => {
    const out = tempDir();
    const { dist, version } = resolveAlphaTab();
    const target = copyAlphaTabAssets({ dist, version, outDir: out });
    expect(target).toBe(path.join(out, '1.9.0'));
    expect(files(out)).toEqual(ALPHATAB_COPIED_FILES.map((file) => `1.9.0/${file}`).sort());
    for (const file of ALPHATAB_ASSETS) {
      expect(
        readFileSync(path.join(target, file)).equals(readFileSync(path.join(dist, file))),
        file,
      ).toBe(true);
    }
  });

  it('copies alphaTab LICENSE and LICENSE.header from the pinned package root, byte for byte (N1)', () => {
    const out = tempDir();
    const { dist, root, version } = resolveAlphaTab();
    expect(root).toBe(path.dirname(dist));
    expect(ALPHATAB_LICENSE_FILES).toEqual(['LICENSE', 'LICENSE.header']);
    const target = copyAlphaTabAssets({ dist, version, outDir: out });
    for (const file of ALPHATAB_LICENSE_FILES) {
      const copied = readFileSync(path.join(target, file));
      const source = readFileSync(path.join(root, file));
      expect(copied.equals(source), file).toBe(true);
      expect(copied.length, file).toBeGreaterThan(0);
    }
    // The pinned files are the ones the notices page shows (MPL-2.0 with alphaTab's notice).
    const license = readFileSync(path.join(target, 'LICENSE'), 'utf8');
    expect(license.startsWith('alphaTab is licensed under MPL-2.0.')).toBe(true);
    expect(license).toContain('Mozilla Public License Version 2.0');
    expect(readFileSync(path.join(target, 'LICENSE.header'), 'utf8')).toContain(
      'Integrated Libraries:',
    );
  });

  it('copies MusicHub’s alphaTab patch, byte for byte, and the copied core is the patched one (ADR-0009)', () => {
    const out = tempDir();
    const { dist, version } = resolveAlphaTab();
    const target = copyAlphaTabAssets({ dist, version, outDir: out });
    expect(
      readFileSync(path.join(target, ALPHATAB_MODIFICATIONS_FILE)).equals(
        readFileSync(ALPHATAB_PATCH),
      ),
    ).toBe(true);
    const patch = readFileSync(ALPHATAB_PATCH, 'utf8');
    expect(patch).toContain('diff --git a/dist/alphaTab.core.mjs b/dist/alphaTab.core.mjs');
    expect(readFileSync(path.join(target, 'alphaTab.core.mjs'), 'utf8')).toContain(
      'MusicHub patch (D-2',
    );
  });

  it('fails before writing when the patch is missing', () => {
    const out = tempDir();
    const { dist, version } = resolveAlphaTab();
    const patch = path.join(tempDir(), 'missing.patch');
    expect(() => copyAlphaTabAssets({ dist, version, outDir: out, patch })).toThrow(
      `MusicHub's alphaTab patch is missing: ${patch}`,
    );
    expect(files(out)).toEqual([]);
  });

  it('copies every notice file /legal/notices needs (alphaTab, Bravura, SONiVOX)', () => {
    for (const file of [
      'LICENSE',
      'LICENSE.header',
      'MUSICHUB-MODIFICATIONS.patch',
      'font/Bravura-OFL.txt',
      'soundfont/LICENSE',
    ]) {
      expect(ALPHATAB_COPIED_FILES).toContain(file);
    }
  });

  it.each(['LICENSE', 'LICENSE.header'])(
    'fails before writing when the licence file %s is missing from the package root',
    (missing) => {
      const out = tempDir();
      const root = tempDir();
      const { dist, version } = resolveAlphaTab();
      for (const file of ALPHATAB_LICENSE_FILES) {
        if (file !== missing) writeFileSync(path.join(root, file), 'licence');
      }
      expect(() => copyAlphaTabAssets({ dist, root, version, outDir: out })).toThrow(
        `alphaTab licence files missing in ${root}: ${missing}`,
      );
      expect(files(out)).toEqual([]);
    },
  );

  it('serves the files browserSettings points at (relative to the asset base URL)', () => {
    const settings = browserSettings('/alphatab/1.9.0/');
    const relative = (url: string | null | undefined) =>
      (url ?? '').replace('/alphatab/1.9.0/', '');
    expect(ALPHATAB_ASSETS).toContain(relative(settings.core?.scriptFile));
    expect(ALPHATAB_ASSETS).toContain('alphaTab.core.mjs'); // imported by alphaTab.mjs
    expect(ALPHATAB_ASSETS).toContain(relative(settings.player?.soundFont));
    for (const font of ['Bravura.woff2', 'Bravura.woff', 'Bravura.otf']) {
      expect(ALPHATAB_ASSETS).toContain(`${relative(settings.core?.fontDirectory)}${font}`);
    }
  });

  it('is repeatable: a second run gives the same files and removes stale ones', () => {
    const out = tempDir();
    const source = resolveAlphaTab();
    copyAlphaTabAssets({ ...source, outDir: out });
    const first = files(out);
    writeFileSync(path.join(out, '1.9.0', 'stale.txt'), 'old');
    copyAlphaTabAssets({ ...source, outDir: out });
    expect(files(out)).toEqual(first);
  });

  it('fails before writing when a source file is missing', () => {
    const dist = tempDir();
    const out = tempDir();
    mkdirSync(path.join(dist, 'font'));
    writeFileSync(path.join(dist, 'alphaTab.mjs'), '');
    expect(() => copyAlphaTabAssets({ dist, version: '1.9.0', outDir: out })).toThrow(
      /alphaTab assets missing in .*: alphaTab\.core\.mjs, font\/Bravura\.woff2/,
    );
    expect(files(out)).toEqual([]);
  });

  it('fails before writing for another alphaTab version', () => {
    const out = tempDir();
    const { dist } = resolveAlphaTab();
    expect(() => copyAlphaTabAssets({ dist, version: '1.9.1', outDir: out })).toThrow(
      'alphaTab 1.9.1 found, but 1.9.0 is pinned',
    );
    expect(files(out)).toEqual([]);
  });

  it('runs as a command: copies into the argument, and fails with usage without one', () => {
    const out = tempDir();
    execFileSync(process.execPath, [SCRIPT, out], { stdio: 'pipe' });
    expect(files(out)).toEqual(ALPHATAB_COPIED_FILES.map((file) => `1.9.0/${file}`).sort());
    expect(() => execFileSync(process.execPath, [SCRIPT], { stdio: 'pipe' })).toThrow(
      /Usage: musichub-copy-alphatab-assets <out-dir>/,
    );
  });
});
