// Types of generate-tokens.mjs for the package's own tests.
export type Theme = 'light' | 'dark';
export type CollectedToken = {
  path: string;
  tier: string;
  type: string;
  light: string;
  dark: string;
  name?: string;
  description?: string;
};
export type ResolvedToken = CollectedToken & { values: Record<Theme, string> };
export type EmittedToken = ResolvedToken & { slotName?: string };
export declare const TIERS: readonly string[];
export declare const EMITTED_TIERS: readonly string[];
export declare const THEMES: readonly Theme[];
export declare const CSS_PREFIX: string;
export declare const PATHS: { readonly source: string; readonly css: string; readonly ts: string };
export declare function collectTokens(document: unknown): CollectedToken[];
export declare function resolveTokens(tokens: CollectedToken[]): ResolvedToken[];
export declare function publicName(tokenPath: string): string;
export declare function cssVariable(name: string): string;
export declare function emittedTokens(document: unknown): EmittedToken[];
export declare function renderCss(emitted: EmittedToken[]): string;
export declare function renderTs(emitted: EmittedToken[]): string;
export declare function generate(document: unknown): { css: string; ts: string };
