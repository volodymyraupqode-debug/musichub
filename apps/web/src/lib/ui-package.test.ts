import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// apps/web consumes @musichub/ui as a built package (DESIGN_SYSTEM.md §6): the compiled CSS through
// the `./styles.css` export and the components from `dist`. The app has no Tailwind, no PostCSS
// setup and does not compile the package's sources. The served CSS of the production build is
// checked by e2e/ui-button.spec.ts.
const WEB = path.resolve(import.meta.dirname, '../..');
const UI = path.resolve(WEB, '../../packages/ui');
const read = (file: string) => readFileSync(file, 'utf8');
const manifest = (dir: string) =>
  JSON.parse(read(path.join(dir, 'package.json'))) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    exports?: Record<string, unknown>;
  };

describe('@musichub/ui in apps/web', () => {
  it('is a workspace dependency, and the app has no Tailwind or PostCSS tooling', () => {
    const web = manifest(WEB);
    expect(web.dependencies?.['@musichub/ui']).toBe('workspace:*');
    const names = Object.keys({ ...web.dependencies, ...web.devDependencies });
    expect(names.filter((name) => /tailwind|postcss/.test(name))).toEqual([]);
    expect(readdirSync(WEB).filter((file) => /^(postcss|tailwind)\.config\./.test(file))).toEqual(
      [],
    );
  });

  it('is not compiled from source by Next.js', () => {
    expect(read(path.join(WEB, 'next.config.ts'))).not.toMatch(/transpilePackages|@musichub\/ui/);
  });

  it('imports the compiled stylesheet once, after the tokens and before the app styles', () => {
    const layout = read(path.join(WEB, 'src/app/layout.tsx'));
    const imports = [...layout.matchAll(/^import '([^']+\.css)';$/gm)].map((match) => match[1]);
    expect(imports).toEqual([
      '@musichub/design-tokens/tokens.css',
      '@musichub/ui/styles.css',
      './globals.css',
    ]);
  });

  it('resolves the stylesheet export to the built, plain CSS in dist', () => {
    expect(manifest(UI).exports?.['./styles.css']).toBe('./dist/styles.css');
    const built = path.join(UI, 'dist/styles.css');
    expect(existsSync(built)).toBe(true);
    const css = read(built);
    expect(css).toContain('.ui\\:bg-primary');
    expect(css).not.toMatch(/@tailwind|@apply|@theme|@source|@import\s+["']tailwindcss/);
  });

  it('imports components only from the package entry, never its sources', () => {
    const sources = readdirSync(path.join(WEB, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.test.ts'))
      .map((file) => read(path.join(WEB, 'src', file)));
    const specifiers = sources.flatMap((source) =>
      [...source.matchAll(/from '(@musichub\/ui[^']*)'/g)].map((match) => match[1]),
    );
    // Every import site uses the package entry (more than one file may import it).
    expect(specifiers.length).toBeGreaterThan(0);
    expect(new Set(specifiers)).toEqual(new Set(['@musichub/ui']));
    for (const source of sources) expect(source).not.toMatch(/packages\/ui\/src/);
  });
});
