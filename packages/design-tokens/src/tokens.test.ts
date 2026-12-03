// Token-level checks of the approved decisions T1–T5 (DESIGN_SYSTEM.md §2, §4; PROJECT_SPEC.md §7).
// They validate the token values only; they do not establish WCAG compliance of any UI, and passing
// contrast checks does not make the track colours distinguishable under colour-vision deficiencies.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  colorTokenNames,
  colorTokenTiers,
  colorValue,
  colors,
  cssVar,
  cssVariables,
  themeNames,
  trackPalette,
  type ColorTokenName,
  type ThemeName,
} from './index.js';
import {
  CSS_PREFIX,
  PATHS,
  collectTokens,
  emittedTokens,
  generate,
} from '../scripts/generate-tokens.mjs';
import { contrastRatio, VISIONS, visionDistance } from './test-support/color.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const source = () => JSON.parse(readFileSync(PATHS.source, 'utf8')) as unknown;
const THEMES: readonly ThemeName[] = ['light', 'dark'];
const round2 = (value: number) => Math.round(value * 100) / 100;
const round1 = (value: number) => Math.round(value * 10) / 10;

// The approved values (owner decisions T1–T4, 2026-12-03), restated here so that a change to
// tokens.json or to DESIGN_SYSTEM.md alone fails.
const APPROVED: Record<string, [string, string]> = {
  'accent.default': ['#4B4FD8', '#9A9DFF'],
  'bg.canvas': ['#FFFFFF', '#0E1014'],
  'bg.surface': ['#F6F7F9', '#171A21'],
  'bg.raised': ['#FFFFFF', '#1F232C'],
  'border.subtle': ['#E1E4EA', '#2B303B'],
  'border.strong': ['#7F8797', '#6B7385'],
  'text.default': ['#16191F', '#E8EBF0'],
  'text.muted': ['#5A6272', '#9AA3B2'],
  'status.success': ['#1A7F37', '#4AC26B'],
  'status.warning': ['#8A5A00', '#E3B341'],
  'status.danger': ['#C4302B', '#FF7B72'],
  'status.info': ['#4B4FD8', '#9A9DFF'],
  'notation.paper': ['#FFFFFF', '#FFFFFF'],
  'notation.ink': ['#16191F', '#16191F'],
  'notation.inkMuted': ['#5A6272', '#5A6272'],
  'notation.staffLine': ['#8C929C', '#8C929C'],
};
const APPROVED_TRACKS: [string, string, string][] = [
  ['Bluish green', '#007A5E', '#3CC9A0'],
  ['Purple', '#A43C8C', '#E08AC8'],
  ['Gold', '#7A6200', '#E8D44D'],
  ['Navy', '#23306B', '#A9B6FF'],
  ['Slate', '#4A5568', '#C7CEDB'],
  ['Brown', '#6E4320', '#D2A37A'],
  ['Blue', '#0B5FB0', '#5AA9F0'],
  ['Vermillion', '#C23B0E', '#FF7F5C'],
  ['Teal', '#00646E', '#8FE3EE'],
  ['Orange', '#B35900', '#F2A33A'],
  ['Violet', '#6440B8', '#B79CFF'],
  ['Olive', '#4C6B12', '#B5D76A'],
];

const value = (theme: ThemeName, name: string) => colorValue(theme, name as ColorTokenName);

describe('approved values (T1–T4)', () => {
  it.each(Object.entries(APPROVED))('%s', (name, [light, dark]) => {
    expect([value('light', name), value('dark', name)]).toEqual([light, dark]);
  });

  it('the 12 track slots: ids, order, names and values (T2)', () => {
    expect(trackPalette.map((slot) => [slot.name, slot.light, slot.dark])).toEqual(APPROVED_TRACKS);
    expect(trackPalette.map((slot) => slot.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => `track.${index + 1}`),
    );
    for (const slot of trackPalette) {
      expect(value('light', slot.id)).toBe(slot.light);
      expect(value('dark', slot.id)).toBe(slot.dark);
    }
  });

  it('component tokens are aliases of the approved semantic tokens', () => {
    for (const theme of THEMES) {
      expect(value(theme, 'button.primary.bg')).toBe(value(theme, 'accent.default'));
      expect(value(theme, 'button.primary.fg')).toBe(value(theme, 'bg.canvas'));
      expect(value(theme, 'link.default')).toBe(value(theme, 'accent.default'));
      expect(value(theme, 'focus.ring')).toBe(value(theme, 'accent.default'));
    }
  });

  it('has no token beyond the approved ones and the four component roles', () => {
    expect([...colorTokenNames].sort()).toEqual(
      [
        ...Object.keys(APPROVED),
        ...APPROVED_TRACKS.map((_, index) => `track.${index + 1}`),
        'button.primary.bg',
        'button.primary.fg',
        'link.default',
        'focus.ring',
      ].sort(),
    );
  });

  it('every token has a #RRGGBB value in both themes; notation paper is light in both (T4)', () => {
    expect(themeNames).toEqual(['light', 'dark']);
    for (const theme of THEMES) {
      expect(Object.keys(colors[theme])).toEqual([...colorTokenNames]);
      for (const name of colorTokenNames) expect(colors[theme][name]).toMatch(/^#[0-9A-F]{6}$/);
    }
    expect(colors.dark['notation.paper']).toBe(colors.light['notation.paper']);
  });

  it('tiers: semantic, music, component (primitives are internal)', () => {
    expect(new Set(Object.values(colorTokenTiers))).toEqual(
      new Set(['semantic', 'music', 'component']),
    );
    expect(colorTokenTiers['track.1']).toBe('music');
    expect(colorTokenTiers['notation.staffLine']).toBe('music');
    expect(colorTokenTiers['bg.canvas']).toBe('semantic');
    expect(colorTokenTiers['focus.ring']).toBe('component');
    const tiers = new Set(collectTokens(source()).map((token) => token.tier));
    expect(tiers).toEqual(new Set(['primitive', 'semantic', 'music', 'component']));
  });
});

/** The token tables of DESIGN_SYSTEM.md §4 (`| \`color.x\` | \`#light\` | \`#dark\` |`, …). */
function documentedTokens(): Map<string, [string, string]> {
  const text = readFileSync(path.join(ROOT, 'DESIGN_SYSTEM.md'), 'utf8');
  const documented = new Map<string, [string, string]>();
  const cell = (raw: string | undefined) => raw?.trim().replaceAll('`', '') ?? '';
  for (const line of text.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const cells = line.split('|').slice(1, -1).map(cell);
    const [id] = cells;
    if (!id || !/^(color\.|track\.)/.test(id)) continue;
    const values = cells.slice(1).filter((entry) => /^#|^color\./.test(entry));
    if (values.length === 0) continue;
    const [light = '', dark = light] = values;
    documented.set(id.replace(/^color\./, ''), [light, dark]);
  }
  for (const [name, [light, dark]] of documented) {
    const resolveDoc = (entry: string, theme: 0 | 1): string =>
      entry.startsWith('color.')
        ? (documented.get(entry.replace(/^color\./, ''))?.[theme] ?? entry)
        : entry;
    documented.set(name, [resolveDoc(light, 0), resolveDoc(dark, 1)]);
  }
  return documented;
}

describe('DESIGN_SYSTEM.md is the same decision', () => {
  it('every documented colour token equals the generated value in both themes', () => {
    const documented = documentedTokens();
    expect(documented.size).toBe(Object.keys(APPROVED).length + 12);
    for (const [name, [light, dark]] of documented) {
      expect([value('light', name), value('dark', name)], name).toEqual([light, dark]);
    }
  });
});

describe('generated outputs', () => {
  it('generated/tokens.css and src/generated/tokens.ts match a fresh generation from tokens.json', () => {
    const fresh = generate(source());
    expect(readFileSync(PATHS.css, 'utf8')).toBe(fresh.css);
    expect(readFileSync(PATHS.ts, 'utf8')).toBe(fresh.ts);
  });

  it('generation is deterministic', () => {
    const first = generate(source());
    expect(generate(source())).toEqual(first);
    expect(generate(structuredClone(source()))).toEqual(first);
  });

  it('the CSS sets every token under --mh-color- for light (:root) and dark', () => {
    const css = readFileSync(PATHS.css, 'utf8');
    const block = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      return css.slice(start, css.indexOf('}', start));
    };
    const light = block(":root,\n[data-theme='light']");
    const dark = block("[data-theme='dark']");
    for (const name of colorTokenNames) {
      const variable = cssVariables[name];
      expect(variable.startsWith(CSS_PREFIX)).toBe(true);
      expect(light).toContain(`  ${variable}: ${colors.light[name]};`);
      expect(dark).toContain(`  ${variable}: ${colors.dark[name]};`);
    }
    expect(cssVariables['notation.staffLine']).toBe('--mh-color-notation-staff-line');
    expect(cssVariables['track.12']).toBe('--mh-color-track-12');
    expect(cssVariables['bg.surface']).toBe('--mh-color-bg-surface');
    expect(new Set(Object.values(cssVariables)).size).toBe(colorTokenNames.length);
    expect(css).not.toMatch(/primitive/);
  });

  it('colorValue and cssVar', () => {
    expect(colorValue('dark', 'accent.default')).toBe('#9A9DFF');
    expect(cssVar('track.3')).toBe('var(--mh-color-track-3)');
  });
});

describe('contrast requirements (WCAG 2.x relative luminance; DESIGN_SYSTEM.md §4.4, §4.5)', () => {
  const backgrounds = ['bg.canvas', 'bg.surface', 'bg.raised'];
  const atLeast = (fg: string, bg: string, theme: ThemeName, minimum: number) => {
    const ratio = contrastRatio(value(theme, fg), value(theme, bg));
    expect(ratio, `${theme}: ${fg} on ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(minimum);
  };

  it.each(THEMES)('%s: text, accent and status colours ≥ 4.5:1 on every background', (theme) => {
    for (const fg of [
      'text.default',
      'text.muted',
      'accent.default',
      'link.default',
      'status.success',
      'status.warning',
      'status.danger',
      'status.info',
    ]) {
      for (const bg of backgrounds) atLeast(fg, bg, theme, 4.5);
    }
    atLeast('button.primary.fg', 'button.primary.bg', theme, 4.5);
  });

  it.each(THEMES)('%s: boundaries and the focus ring ≥ 3:1', (theme) => {
    for (const bg of backgrounds) {
      atLeast('border.strong', bg, theme, 3);
      atLeast('focus.ring', bg, theme, 3);
    }
  });

  it('notation: staff line (and so the alphaTab attribution) ≥ 3:1 on the paper; ink ≥ 4.5:1', () => {
    for (const theme of THEMES) {
      atLeast('notation.staffLine', 'notation.paper', theme, 3);
      atLeast('notation.ink', 'notation.paper', theme, 4.5);
      atLeast('notation.inkMuted', 'notation.paper', theme, 4.5);
    }
  });

  it.each(THEMES)('%s: every track colour ≥ 4.5:1 on its theme canvas and surface', (theme) => {
    for (const slot of trackPalette) {
      for (const bg of ['bg.canvas', 'bg.surface']) atLeast(slot.id, bg, theme, 4.5);
    }
  });

  it('reproduces the audit figures recorded in DESIGN_SYSTEM.md §4', () => {
    const ratio = (theme: ThemeName, fg: string, bg: string) =>
      round2(contrastRatio(value(theme, fg), value(theme, bg)));
    expect([
      ratio('light', 'accent.default', 'bg.canvas'),
      ratio('dark', 'accent.default', 'bg.canvas'),
    ]).toEqual([6.16, 7.83]);
    expect([
      ratio('light', 'border.strong', 'bg.surface'),
      ratio('dark', 'border.strong', 'bg.surface'),
    ]).toEqual([3.37, 3.66]);
    expect([
      ratio('light', 'text.default', 'bg.surface'),
      ratio('dark', 'text.default', 'bg.surface'),
    ]).toEqual([16.42, 14.57]);
    expect([
      ratio('light', 'text.muted', 'bg.surface'),
      ratio('dark', 'text.muted', 'bg.surface'),
    ]).toEqual([5.72, 6.84]);
    expect(ratio('light', 'notation.staffLine', 'notation.paper')).toBe(3.13);
    expect(round2(contrastRatio('#A5A5A5', '#FFFFFF'))).toBe(2.46); // alphaTab's default staff line
  });
});

describe('track palette colour-vision baselines (DESIGN_SYSTEM.md §4.2)', () => {
  // Smallest CIEDE2000 distance among the first n slots, over normal, deutan, protan and tritan
  // vision (Machado 2009, severity 1.0) and both themes. A baseline, not a separability claim.
  const BASELINES: [number, number][] = [
    [2, 17.5],
    [3, 13.9],
    [4, 10.1],
    [5, 9.3],
    [6, 7.2],
    [8, 3.5],
    [10, 1.5],
    [12, 0.9],
  ];
  const minimumDistance = (count: number) => {
    let minimum = Number.POSITIVE_INFINITY;
    const slots = trackPalette.slice(0, count);
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        for (const theme of THEMES) {
          for (const vision of VISIONS) {
            const a = slots[i]?.[theme] ?? '';
            const b = slots[j]?.[theme] ?? '';
            minimum = Math.min(minimum, visionDistance(a, b, vision));
          }
        }
      }
    }
    return minimum;
  };

  it.each(BASELINES)('first %i slots: smallest distance %f (audit, reproduced)', (count, audit) => {
    expect(round1(minimumDistance(count))).toBe(audit);
  });
});

describe('package boundaries (T5: pure, no alphaTab, no music-engine)', () => {
  const packageRoot = path.resolve(import.meta.dirname, '..');

  it('has no runtime dependencies and no workspace dependency besides the shared config', () => {
    const manifest = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(manifest.dependencies ?? {}).toEqual({});
    const workspace = Object.keys(manifest.devDependencies ?? {}).filter((name) =>
      name.startsWith('@musichub/'),
    );
    expect(workspace).toEqual(['@musichub/config']);
  });

  it('library code and the generator import nothing forbidden', () => {
    const files = ['src/index.ts', 'src/generated/tokens.ts', 'scripts/generate-tokens.mjs'].map(
      (file) => readFileSync(path.join(packageRoot, file), 'utf8'),
    );
    for (const text of files) {
      expect(text).not.toMatch(/from ['"]@coderline\/alphatab/);
      expect(text).not.toMatch(/from ['"]@musichub\/(?!config)/);
      expect(text).not.toMatch(/from ['"](react|react-dom|next)['"]/);
    }
  });
});

describe('generator validation', () => {
  const clone = () => structuredClone(source()) as Record<string, Record<string, unknown>>;
  const track = (document: Record<string, Record<string, unknown>>) =>
    (document.music?.color as Record<string, Record<string, unknown>>).track as Record<
      string,
      unknown
    >;

  it('rejects a missing or reordered tier', () => {
    const document = clone();
    delete document.component;
    expect(() => emittedTokens(document)).toThrow(/tiers primitive, semantic, music, component/);
  });

  it('rejects a value that is neither #RRGGBB nor an alias', () => {
    const document = clone();
    track(document)['1'] = { $value: '#00a' };
    expect(() => emittedTokens(document)).toThrow(/neither #RRGGBB/);
  });

  it('rejects a missing alias and an alias cycle', () => {
    const missing = clone();
    track(missing)['1'] = { $value: '{primitive.color.nothing}' };
    expect(() => emittedTokens(missing)).toThrow(/does not exist/);
    const cycle = clone();
    track(cycle)['1'] = { $value: '{music.color.track.2}' };
    track(cycle)['2'] = { $value: '{music.color.track.1}' };
    expect(() => emittedTokens(cycle)).toThrow(/alias cycle/);
  });

  it('rejects a palette that is not exactly track.1 … track.12 in order', () => {
    const document = clone();
    delete track(document)['12'];
    expect(() => emittedTokens(document)).toThrow(/track palette/);
  });

  it('rejects a track slot without a name, and a non-colour token', () => {
    const unnamed = clone();
    track(unnamed)['3'] = { $value: '#7A6200' };
    expect(() => emittedTokens(unnamed)).toThrow(/needs a name/);
    const dimension = clone();
    track(dimension)['1'] = { $value: '4px', $type: 'dimension' };
    expect(() => emittedTokens(dimension)).toThrow(/only colour tokens/);
  });

  it('rejects a duplicate public name, a duplicate CSS variable and an invalid key', () => {
    const sameName = clone();
    const component = sameName.component?.color as Record<string, unknown>;
    component.bg = { canvas: { $value: '#FFFFFF' } }; // bg.canvas is also a semantic token
    expect(() => emittedTokens(sameName)).toThrow(/duplicate name bg\.canvas/);
    const sameCss = clone();
    const button = (sameCss.component?.color as Record<string, Record<string, unknown>>).button;
    if (!button) throw new Error('setup');
    button.primaryBg = { $value: '#4B4FD8' }; // --mh-color-button-primary-bg twice
    expect(() => emittedTokens(sameCss)).toThrow(/duplicate css --mh-color-button-primary-bg/);
    const invalid = clone();
    (invalid.component?.color as Record<string, unknown>)['focus-ring'] = { $value: '#4B4FD8' };
    expect(() => emittedTokens(invalid)).toThrow(/invalid name/);
  });
});
