// MHD file contract constants and content recognition (MUSIC_ENGINE.md §3.4b; owner decisions M1,
// M13, ADR-0002 A56). Format level only: no file picker, Blob or browser API.

/** The extension MusicHub writes (M1). */
export const MHD_FILE_EXTENSION = '.mhd.json';

/**
 * File names a picker may offer for MHD (M1). Names never decide the format: an opened file is
 * recognised by its content (`isMhdContentCandidate`, then `parseDocument`).
 */
export const MHD_FILE_EXTENSIONS: readonly string[] = Object.freeze(['.mhd.json', '.mhd', '.json']);

/** The media type of a downloaded MHD file (M1). No registered or vendor type exists yet. */
export const MHD_MEDIA_TYPE = 'application/json';

/**
 * The largest MHD file, in bytes of UTF-8 (M13: 50 MB uncompressed). Counted in SI megabytes
 * (50 × 10⁶ bytes), the stricter reading of "50 MB", so that every file MusicHub writes is within
 * the API's limit whichever reading the server uses.
 */
export const MHD_MAX_FILE_BYTES = 50_000_000;

/** True when `name` ends with one of `MHD_FILE_EXTENSIONS` (ASCII case-insensitive). */
export function hasMhdFileExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return MHD_FILE_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

const BOM_BYTES = [0xef, 0xbb, 0xbf] as const;

/** True when `bytes` start with the UTF-8 byte order mark. */
export function startsWithUtf8Bom(bytes: Uint8Array): boolean {
  return BOM_BYTES.every((byte, index) => bytes[index] === byte);
}

const isJsonWhitespace = (unit: number) =>
  unit === 0x20 || unit === 0x09 || unit === 0x0a || unit === 0x0d;

/**
 * Routing pre-check for an opened file (M1): true when its content, after an optional UTF-8 byte
 * order mark and JSON whitespace, begins with `{` — a JSON object, the only shape an MHD file has.
 * Such a file goes to `parseDocument`, which decides definitively (`format: "musichub"`, else
 * `not-an-mhd-document`); every other file goes to the foreign-format importer. The file's name
 * and media type are not used, so a misleading extension or type changes nothing. Reads at most
 * the leading whitespace; never parses.
 */
export function isMhdContentCandidate(content: string | Uint8Array): boolean {
  if (typeof content === 'string') {
    let i = content.charCodeAt(0) === 0xfeff ? 1 : 0;
    while (i < content.length && isJsonWhitespace(content.charCodeAt(i))) i++;
    return content.charCodeAt(i) === 0x7b;
  }
  let i = startsWithUtf8Bom(content) ? 3 : 0;
  while (i < content.length && isJsonWhitespace(content[i] as number)) i++;
  return content[i] === 0x7b;
}
