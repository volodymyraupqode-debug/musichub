// Types of copy-alphatab-assets.mjs for the package's own tests.
export declare const EXPECTED_ALPHATAB_VERSION: string;
export declare const ALPHATAB_ASSETS: readonly string[];
export declare const ALPHATAB_LICENSE_FILES: readonly string[];
export declare const ALPHATAB_COPIED_FILES: readonly string[];
export declare function resolveAlphaTab(): { dist: string; root: string; version: string };
export declare function copyAlphaTabAssets(options: {
  dist: string;
  root?: string;
  version: string;
  outDir: string;
}): string;
