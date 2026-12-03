// The application theme (DESIGN_SYSTEM.md §1.2, §2; owner decisions T1–T5). The colours come from
// `@musichub/design-tokens/tokens.css`: `:root` and `[data-theme='light']` hold the light values,
// `[data-theme='dark']` the dark ones.
//
// Theme selection (owner decision 2026-12-03): follow the system setting (`prefers-color-scheme`)
// until the theme becomes a user setting (DATABASE.md §3, `users.settings`, Phase 4). Nothing is
// stored and there is no toggle.
// - The server renders `<html data-theme="light">` (the fallback without JavaScript).
// - THEME_SCRIPT runs in <head> before the body is parsed and painted: it sets `data-theme` from the
//   system setting, so a dark system gets the dark theme on the first paint, and it follows later
//   system changes. The root layout marks <html> `suppressHydrationWarning` because this attribute
//   may legitimately differ from the server HTML.

export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** The theme the server renders, and the theme without JavaScript. */
export const DEFAULT_THEME: Theme = 'light';

/** The media query of the system setting. */
export const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * The inline script that applies the system theme to <html> before the first paint and on every
 * system change. Plain ES5-safe JavaScript; no dependency on the app bundle.
 */
export const THEME_SCRIPT = `(function () {
  var root = document.documentElement;
  if (typeof window.matchMedia !== 'function') return;
  var query = window.matchMedia('${DARK_QUERY}');
  var apply = function () {
    root.setAttribute('data-theme', query.matches ? 'dark' : 'light');
  };
  apply();
  if (typeof query.addEventListener === 'function') query.addEventListener('change', apply);
})();`;
