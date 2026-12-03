/**
 * @musichub/design-tokens — MusicHub colour tokens (DESIGN_SYSTEM.md §2, §4; owner decisions T1–T5).
 * Pure TypeScript, no DOM: plain `#RRGGBB` values per theme for canvas renderers and adapters,
 * and the names of the CSS custom properties in `@musichub/design-tokens/tokens.css`. The values
 * are generated from `tokens.json`; consumers never copy them.
 */
import {
  colorTokenNames,
  colorTokenTiers,
  colors,
  cssVariables,
  themeNames,
  trackPalette,
} from './generated/tokens.js';

export { colorTokenNames, colorTokenTiers, colors, cssVariables, themeNames, trackPalette };

/** `light` or `dark`. */
export type ThemeName = (typeof themeNames)[number];
/** A public colour token, e.g. `bg.surface`, `track.3`, `notation.staffLine`. */
export type ColorTokenName = (typeof colorTokenNames)[number];
/** `semantic`, `music` or `component`. */
export type ColorTokenTier = (typeof colorTokenTiers)[ColorTokenName];
/** One of the 12 stable track slots. */
export type TrackSlot = (typeof trackPalette)[number];
/** `track.1` … `track.12`, the values MHD stores in `track.color`. */
export type TrackColorId = TrackSlot['id'];

/** The `#RRGGBB` value of a token in a theme. */
export function colorValue(theme: ThemeName, name: ColorTokenName): string {
  return colors[theme][name];
}

/** `var(--mh-color-…)` for a token, for inline styles that must follow the active theme. */
export function cssVar(name: ColorTokenName): string {
  return `var(${cssVariables[name]})`;
}
