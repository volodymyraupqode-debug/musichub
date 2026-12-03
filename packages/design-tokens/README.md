# @musichub/design-tokens

MusicHub's colour tokens: the owner decisions T1–T5 of DESIGN_SYSTEM.md §2 and §4 as data. One source, two generated outputs, no runtime dependencies. Pure TypeScript: no DOM, no alphaTab, no other workspace package (enforced by dependency-cruiser, `design-tokens-is-a-leaf`).

## Files

| File | Role |
|---|---|
| `tokens.json` | **Canonical source** (W3C Design Tokens Community Group format). Edit only this file. |
| `generated/tokens.css` | Generated: CSS custom properties `--mh-color-…` for `:root` / `[data-theme='light']` and `[data-theme='dark']`. |
| `src/generated/tokens.ts` | Generated: the same tokens as typed `#RRGGBB` values per theme, the CSS variable names and the track palette. |
| `scripts/generate-tokens.mjs` | The generator (Node built-ins only). |

Never edit the generated files; the tests fail when they differ from a fresh generation.

## Tiers

- **primitive** — raw values shared by several tokens (`primitive.color.neutral.975`, …). Internal: not emitted.
- **semantic** — UI roles: `bg.canvas`, `bg.surface`, `bg.raised`, `border.subtle`, `border.strong`, `text.default`, `text.muted`, `accent.default` (provisional, T1), `status.success|warning|danger|info`.
- **music** — `track.1` … `track.12` (T2) and `notation.paper|ink|inkMuted|staffLine` (T4).
- **component** — roles derived from semantic tokens only: `button.primary.bg|fg`, `link.default`, `focus.ring`.

A token's `$value` is its light-theme value; `$extensions.musichub.dark` overrides it for the dark theme. Aliases (`{semantic.color.accent.default}`) resolve in the same theme. Not defined yet (no approved values): cursor and selection opacities, spacing, radius and typography tokens, and the Phase 2 `hand.*`, `key.*` and `practice.*` colours.

## Commands

```bash
pnpm --filter @musichub/design-tokens generate   # tokens.json → generated files
pnpm --filter @musichub/design-tokens test       # values, docs, outputs, contrast, CVD baselines, boundaries
pnpm --filter @musichub/design-tokens build      # tsc → dist
```

## Use

CSS (web app, `packages/ui`):

```css
@import '@musichub/design-tokens/tokens.css';

.panel {
  background: var(--mh-color-bg-surface);
  color: var(--mh-color-text-default);
}
```

TypeScript (canvas renderers, music-engine's future theme adapter):

```ts
import { colorValue, cssVar, trackPalette } from '@musichub/design-tokens';

colorValue('dark', 'track.3'); // '#E8D44D'; MHD stores 'track.3' in track.color
cssVar('notation.staffLine'); // 'var(--mh-color-notation-staff-line)'
```

Consumers read values from this package and never copy them: a copied value silently diverges when a decision changes.

## The staff line and the alphaTab attribution

alphaTab 1.9.0 paints its "♪ alphaTab.net" attribution and the staff lines of the bar that carries it as one path in the staff-line colour. `notation.staffLine` (`#8C929C`, ≥ 3:1 on `notation.paper`, tested) is therefore also the attribution's colour. A theme adapter sets it **only** through the global `display.resources.staffLineColor`, never through per-bar `BarStyle` colours and never by post-processing the rendered output (PROJECT_SPEC.md §7 colour exception; DESIGN_SYSTEM.md §4.4).

## What the tests do and do not show

They check token values against the decisions and DESIGN_SYSTEM.md, the generated files, WCAG 2.x contrast ratios of the token pairs, and the track palette's CIEDE2000 colour-vision baselines recorded by the audit. They do not establish WCAG compliance of any UI, and the baselines do not make the 12 track colours distinguishable under every colour-vision deficiency (track identity always needs a non-colour cue).
