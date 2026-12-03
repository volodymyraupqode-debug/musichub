// The application theme (DESIGN_SYSTEM.md §1.2, §2; owner decisions T1–T5). The colours come from
// `@musichub/design-tokens/tokens.css`: `:root` and `[data-theme='light']` hold the light values,
// `[data-theme='dark']` the dark ones. The root layout renders `data-theme` on <html> on the
// server, so the first paint already has the right colours and hydration sees the same attribute.
//
// Which theme a visitor gets is not decided yet: the product stores the theme as a user setting
// (DATABASE.md §3, `users.settings`, Phase 4) and documents no default or system-preference rule.
// Until the owner decides, every page renders the light theme; nothing reads `prefers-color-scheme`,
// stores a choice or offers a toggle.

export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** The theme every page renders until a selection policy is decided. */
export const DEFAULT_THEME: Theme = 'light';
