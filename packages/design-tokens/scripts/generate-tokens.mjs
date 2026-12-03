#!/usr/bin/env node
// Generates the design-token outputs from the canonical `tokens.json` (owner decision T5;
// DESIGN_SYSTEM.md §2): `generated/tokens.css` (CSS custom properties, `--mh-color-…`) and
// `src/generated/tokens.ts` (plain values and types). Both are committed and never edited by hand;
// `pnpm --filter @musichub/design-tokens generate` rewrites them, and the package tests fail when
// they differ from a fresh generation.
//
// Format: W3C Design Tokens Community Group JSON. A token is an object with `$value`; `$type`
// is inherited from the nearest group. The light-theme value is `$value`; a dark-theme value is
// `$extensions.musichub.dark` (otherwise the light value applies in both themes). A value is a
// `#RRGGBB` colour or an alias `{tier.path.to.token}`, resolved in the same theme. Tiers:
// `primitive` (internal raw values, not emitted), `semantic`, `music`, `component`.
//
// No dependencies: Node built-ins only. Output order is the order of `tokens.json`.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const TIERS = Object.freeze(['primitive', 'semantic', 'music', 'component']);
export const EMITTED_TIERS = Object.freeze(['semantic', 'music', 'component']);
export const THEMES = Object.freeze(['light', 'dark']);
export const CSS_PREFIX = '--mh-color-';
const HEX = /^#[0-9A-F]{6}$/;
const ALIAS = /^\{([A-Za-z0-9.]+)\}$/;

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PATHS = Object.freeze({
  source: path.join(packageRoot, 'tokens.json'),
  css: path.join(packageRoot, 'generated', 'tokens.css'),
  ts: path.join(packageRoot, 'src', 'generated', 'tokens.ts'),
});

/** Every token of the file in document order: `{ path, tier, type, light, dark, name, description }`. */
export function collectTokens(document) {
  if (typeof document !== 'object' || document === null)
    throw new Error('tokens.json is not an object');
  const tiers = Object.keys(document).filter((key) => !key.startsWith('$'));
  if (tiers.join() !== TIERS.join()) {
    throw new Error(
      `tokens.json must have the tiers ${TIERS.join(', ')} in this order, found ${tiers.join(', ')}`,
    );
  }
  const tokens = [];
  const walk = (node, trail, inheritedType) => {
    const type = typeof node.$type === 'string' ? node.$type : inheritedType;
    if ('$value' in node) {
      if (type !== 'color') throw new Error(`${trail.join('.')}: only colour tokens are supported`);
      const musichub = node.$extensions?.musichub ?? {};
      tokens.push({
        path: trail.join('.'),
        tier: trail[0],
        type,
        light: node.$value,
        dark: musichub.dark ?? node.$value,
        name: musichub.name,
        description: node.$description,
      });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$')) continue;
      if (!/^[A-Za-z0-9]+$/.test(key))
        throw new Error(`${[...trail, key].join('.')}: invalid name`);
      if (typeof child !== 'object' || child === null) {
        throw new Error(`${[...trail, key].join('.')}: expected a group or a token`);
      }
      walk(child, [...trail, key], type);
    }
  };
  for (const tier of TIERS) walk(document[tier], [tier], undefined);
  return tokens;
}

/** Resolves every token's light and dark value to `#RRGGBB` (aliases followed in the same theme). */
export function resolveTokens(tokens) {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  const resolve = (token, theme, seen) => {
    const raw = token[theme];
    if (typeof raw !== 'string') throw new Error(`${token.path}: ${theme} value is not a string`);
    if (HEX.test(raw)) return raw;
    const alias = ALIAS.exec(raw);
    if (!alias)
      throw new Error(`${token.path}: "${raw}" is neither #RRGGBB (upper case) nor an alias`);
    const target = byPath.get(alias[1]);
    if (!target) throw new Error(`${token.path}: alias ${raw} does not exist`);
    if (seen.has(target.path)) throw new Error(`${token.path}: alias cycle through ${target.path}`);
    return resolve(target, theme, new Set([...seen, target.path]));
  };
  return tokens.map((token) => ({
    ...token,
    values: Object.fromEntries(
      THEMES.map((theme) => [theme, resolve(token, theme, new Set([token.path]))]),
    ),
  }));
}

/** `semantic.color.notation.inkMuted` → `notation.inkMuted` (the public token name). */
export function publicName(tokenPath) {
  const [, root, ...rest] = tokenPath.split('.');
  if (root !== 'color' || rest.length === 0)
    throw new Error(`${tokenPath}: emitted tokens live under <tier>.color`);
  return rest.join('.');
}

/** `notation.inkMuted` → `--mh-color-notation-ink-muted`. */
export function cssVariable(name) {
  return `${CSS_PREFIX}${name
    .split('.')
    .map((part) => part.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`))
    .join('-')}`;
}

/** The emitted tokens, validated: unique names and CSS variables, the 12 track slots in order. */
export function emittedTokens(document) {
  const resolved = resolveTokens(collectTokens(document));
  const emitted = resolved
    .filter((token) => EMITTED_TIERS.includes(token.tier))
    .map((token) => ({ ...token, name: publicName(token.path), slotName: token.name }));
  for (const key of ['name', 'css']) {
    const seen = new Set();
    for (const token of emitted) {
      const value = key === 'name' ? token.name : cssVariable(token.name);
      if (seen.has(value)) throw new Error(`duplicate ${key} ${value}`);
      seen.add(value);
    }
  }
  const tracks = emitted.filter((token) => token.name.startsWith('track.'));
  const expected = Array.from({ length: 12 }, (_, index) => `track.${index + 1}`);
  if (tracks.map((token) => token.name).join() !== expected.join()) {
    throw new Error(`the track palette must be ${expected.join(', ')} in this order`);
  }
  for (const track of tracks) {
    if (track.tier !== 'music' || typeof track.slotName !== 'string' || track.slotName === '') {
      throw new Error(`${track.name}: a track slot needs a name ($extensions.musichub.name)`);
    }
  }
  return emitted;
}

const HEADER = 'Generated by scripts/generate-tokens.mjs from tokens.json. Do not edit.';

export function renderCss(emitted) {
  const block = (selector, theme) =>
    `${selector} {\n${emitted.map((token) => `  ${cssVariable(token.name)}: ${token.values[theme]};`).join('\n')}\n}\n`;
  return [
    `/* ${HEADER} */\n`,
    block(":root,\n[data-theme='light']", 'light'),
    block("[data-theme='dark']", 'dark'),
  ].join('\n');
}

export function renderTs(emitted) {
  const quote = (value) => `'${String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
  const map = (theme) =>
    emitted.map((token) => `    ${quote(token.name)}: ${quote(token.values[theme])},`).join('\n');
  const tracks = emitted.filter((token) => token.name.startsWith('track.'));
  return `// ${HEADER}

/** The application themes. */
export const themeNames = ['light', 'dark'] as const;

/** Every public colour token, in tokens.json order. */
export const colorTokenNames = [
${emitted.map((token) => `  ${quote(token.name)},`).join('\n')}
] as const;

/** The tier of every public colour token. */
export const colorTokenTiers = {
${emitted.map((token) => `  ${quote(token.name)}: ${quote(token.tier)},`).join('\n')}
} as const;

/** Resolved \`#RRGGBB\` values per theme. */
export const colors = {
  light: {
${map('light')}
  },
  dark: {
${map('dark')}
  },
} as const;

/** The CSS custom property of every token (\`generated/tokens.css\`). */
export const cssVariables = {
${emitted.map((token) => `  ${quote(token.name)}: ${quote(cssVariable(token.name))},`).join('\n')}
} as const;

/** The 12 stable track slots (T2), in slot order; \`id\` is the MHD \`track.color\` value. */
export const trackPalette = [
${tracks
  .map(
    (token) =>
      `  { id: ${quote(token.name)}, name: ${quote(token.slotName)}, light: ${quote(token.values.light)}, dark: ${quote(token.values.dark)} },`,
  )
  .join('\n')}
] as const;
`;
}

/** Both outputs for a tokens.json document. */
export function generate(document) {
  const emitted = emittedTokens(document);
  return { css: renderCss(emitted), ts: renderTs(emitted) };
}

function main() {
  const { css, ts } = generate(JSON.parse(readFileSync(PATHS.source, 'utf8')));
  writeFileSync(PATHS.css, css);
  writeFileSync(PATHS.ts, ts);
  process.stdout.write(
    `design tokens → ${path.relative(process.cwd(), PATHS.css)}, ${path.relative(process.cwd(), PATHS.ts)}\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `generate-tokens: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
