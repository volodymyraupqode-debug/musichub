// The application theme (DESIGN_SYSTEM.md §1.2, §2; owner decisions T1–T5). The colours come from
// `@musichub/design-tokens/tokens.css`: `:root` and `[data-theme='light']` hold the light values,
// `[data-theme='dark']` the dark ones. The root layout renders `data-theme` on <html> on the
// server, so the first paint already has the right colours and hydration sees the same attribute.
//
// Theme selection (owner decision 2026-12-03): the light theme is the default. The app does not
// follow `prefers-color-scheme`, stores no choice and has no toggle (the theme becomes a user setting
// with accounts, DATABASE.md §3, Phase 4). The dark theme is available through `data-theme="dark"`
// for explicit use and testing. Without JavaScript the server-rendered light theme applies as well.

export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** The theme every page renders (owner decision 2026-12-03: light by default). */
export const DEFAULT_THEME: Theme = 'light';
