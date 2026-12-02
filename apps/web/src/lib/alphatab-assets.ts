// The alphaTab runtime assets served by this app (owner decisions O3, O4, N1; ADR-0004 Addendum 4):
// music-engine's `musichub-copy-alphatab-assets public/alphatab` writes them at predev/prebuild.

/** The pinned alphaTab version; the asset directory is named after it. */
export const ALPHATAB_VERSION = '1.9.0';

/** URL of the asset directory (`createBrowserPlayback`'s `assetBaseUrl`). */
export const ALPHATAB_ASSET_BASE_URL = `/alphatab/${ALPHATAB_VERSION}/`;
