// Node checks of the built package (owner decisions U4, U8 and the package boundaries). Turbo
// builds dist before the tests (packages/ui/turbo.json).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cssVariables } from '@musichub/design-tokens';
import { describe, expect, it } from 'vitest';
import { alertTitleVariants, alertVariants } from './components/alert.js';
import { buttonVariants } from './components/button.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

describe('compiled CSS (dist/styles.css, dist/theme.css)', () => {
  const styles = read('dist/styles.css');
  const theme = read('dist/theme.css');

  it('is plain CSS: no Tailwind directives remain', () => {
    expect(styles).not.toMatch(/@tailwind|@apply|@theme|@source|@import|@reference/);
    expect(theme).not.toMatch(/@tailwind|@apply|@theme|@source|@import/);
  });

  it('defines no colour of its own: only token variables (and transparent)', () => {
    for (const raw of [styles, theme]) {
      // Feature queries are conditions, not colours (Tailwind's @property fallback tests
      // `color: rgb(from red r g b)`); comments are not styles either.
      const css = raw.replace(/@supports[^{]*\{/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
      const literals =
        css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(|\boklab\(/g) ?? [];
      expect(literals.filter((literal) => literal !== '#0000')).toEqual([]);
    }
  });

  it('maps every shadcn colour name onto an existing design-token variable', () => {
    const known = new Set<string>(Object.values(cssVariables));
    const mappings = [...theme.matchAll(/--([a-z-]+): var\((--mh-color-[a-z0-9-]+)\);/g)];
    expect(mappings.map(([, name]) => name)).toEqual([
      'background',
      'foreground',
      'card',
      'card-foreground',
      'popover',
      'popover-foreground',
      'primary',
      'primary-foreground',
      'secondary',
      'secondary-foreground',
      'muted',
      'muted-foreground',
      'accent',
      'accent-foreground',
      'destructive',
      'destructive-foreground',
      'border',
      'input',
      'ring',
      'info',
      'success',
      'warning',
    ]);
    for (const [, , variable] of mappings) expect(known.has(variable ?? '')).toBe(true);
    expect(theme).toMatch(/:root,\s*\[data-theme\]\s*\{/);
  });

  it('has a rule for every class the Button and the Alert use, and nothing outside the ui: prefix', () => {
    const classes = new Set<string>();
    for (const variant of ['primary', 'secondary', 'ghost', 'danger'] as const) {
      for (const size of ['sm', 'md'] as const) {
        for (const name of buttonVariants({ variant, size }).split(' ')) classes.add(name);
      }
    }
    for (const variant of ['info', 'success', 'warning', 'danger'] as const) {
      for (const name of alertVariants({ variant }).split(' ')) classes.add(name);
      for (const name of alertTitleVariants({ variant }).split(' ')) classes.add(name);
    }
    const escape = (name: string) => name.replace(/[:[\](),.]/g, (c) => `\\${c}`);
    for (const name of classes) {
      expect(name.startsWith('ui:'), name).toBe(true);
      expect(styles, name).toContain(`.${escape(name)}`);
    }
    const selectors = [...styles.matchAll(/^\s*\.([^\s{,]+)/gm)].map(([, selector]) => selector);
    for (const selector of selectors) expect(selector?.startsWith('ui\\:'), selector).toBe(true);
  });

  it('declares the layer order theme, base, components, utilities (consumers style in base)', () => {
    // Layer order is the order of first appearance (statement or block). Without `base` before
    // `utilities`, a consumer's `@layer base` would be created after `utilities` and win over it.
    const order: string[] = [];
    for (const [, names] of styles.matchAll(/@layer\s+([\w\s,-]+?)\s*[{;]/g)) {
      for (const name of (names ?? '').split(',').map((part) => part.trim())) {
        if (name && !order.includes(name)) order.push(name);
      }
    }
    expect(order).toEqual(['properties', 'theme', 'base', 'components', 'utilities']);
    // The package puts nothing in base or components: it never styles the consumer's elements.
    expect(styles).not.toMatch(/@layer\s+(base|components)\s*\{/);
  });

  it('has no Tailwind preflight (no base reset of the consumer page)', () => {
    // Preflight would style html, body, headings, lists, buttons… The only universal rule allowed
    // is Tailwind's fallback that initialises its own --tw-* properties without @property support.
    expect(styles).not.toMatch(/(^|[\s,}])(html|body|h1|ul|button|img)\s*[,{]/m);
    expect(styles).not.toMatch(/box-sizing/);
    const universal = [...styles.matchAll(/\*,[^{]*\{([^}]*)\}/g)].map(([, body]) => body ?? '');
    expect(universal.length).toBeGreaterThan(0);
    for (const body of universal) {
      const properties = body
        .split(';')
        .map((line) => line.trim())
        .filter(Boolean);
      for (const property of properties) expect(property.startsWith('--tw-'), property).toBe(true);
    }
  });
});

describe('package boundaries', () => {
  it('depends only on design-tokens among workspace packages, never on next or alphaTab', () => {
    const manifest = JSON.parse(read('package.json')) as Record<string, Record<string, string>>;
    const all = {
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.devDependencies,
    };
    const workspace = Object.keys(all).filter((name) => name.startsWith('@musichub/'));
    expect(workspace.sort()).toEqual(['@musichub/config', '@musichub/design-tokens']);
    for (const forbidden of ['next', '@coderline/alphatab', '@musichub/music-engine']) {
      expect(Object.keys(all)).not.toContain(forbidden);
    }
  });

  it('public declarations and code name no next, alphaTab or music-engine', () => {
    for (const file of [
      'dist/index.d.ts',
      'dist/index.js',
      'dist/components/button.js',
      'dist/components/button.d.ts',
    ]) {
      const text = read(file);
      expect(text, file).not.toMatch(
        /from ['"](next|@coderline\/alphatab|@musichub\/music-engine)/,
      );
    }
  });
});
