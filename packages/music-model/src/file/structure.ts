// The structure rules a file must meet before `JSON.parse` (MUSIC_ENGINE.md §3.4b; owner decisions
// S-1 and S-6 of 2026-12-16, ADR-0002 A57): no repeated member name in one object, and a nesting
// depth of at most `MHD_MAX_NESTING_DEPTH`. One pass over decoded text; no recursion, so a deeply
// nested file never reaches anything that depends on a JavaScript engine's stack size.

/**
 * The deepest nesting an MHD document may have, counted as PHP's `json_decode` counts its `depth`
 * (owner decision S-6): every array or object is one level and the values inside the deepest one
 * are one more, so `{}` and `{"a":1}` have depth 2. A document may therefore nest at most 511
 * arrays and objects, the root object included — and every document MusicHub accepts decodes with
 * `json_decode`'s default depth of 512.
 */
export const MHD_MAX_NESTING_DEPTH = 512;

/** The most arrays and objects that may be open at once (`MHD_MAX_NESTING_DEPTH` − 1). */
export const MHD_MAX_OPEN_CONTAINERS = MHD_MAX_NESTING_DEPTH - 1;

export type StructureScan = {
  /** More than `MHD_MAX_OPEN_CONTAINERS` arrays and objects were open at once (scan stopped). */
  tooDeep: boolean;
  /**
   * The first member name repeated in one object, decoded (`"a"` and `"a"` are the same
   * name, as for `JSON.parse`). Meaningful only when the text is valid JSON.
   */
  duplicate: string | null;
};

const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
};

/**
 * Scans `text` once: the nesting depth (stopping as soon as it is too deep) and the first repeated
 * member name. Strings are skipped correctly, so brackets, quotes and commas inside them never
 * count. Designed to run before `JSON.parse`: on malformed text it still terminates, and its
 * `duplicate` result is then meaningless (the caller reports the syntax error instead).
 */
export function scanStructure(text: string): StructureScan {
  // Per open container: the member names seen so far (objects) or null (arrays), and whether the
  // next string in an object is a member name.
  const names: (Set<string> | null)[] = [];
  const expectName: boolean[] = [];
  let duplicate: string | null = null;
  const n = text.length;
  let i = 0;

  /** Reads the string starting at text[i] === '"'; returns it decoded only when `decode`. */
  const readString = (decode: boolean): string => {
    let out = '';
    let start = ++i;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === QUOTE) {
        if (decode) out += text.slice(start, i);
        i++;
        return out;
      }
      if (c === BACKSLASH) {
        if (decode) out += text.slice(start, i);
        const e = text[i + 1] ?? '';
        if (e === 'u') {
          if (decode) out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          i += 6;
        } else {
          if (decode) out += ESCAPES[e] ?? e;
          i += 2;
        }
        start = i;
      } else {
        i++;
      }
    }
    return out; // unterminated: malformed JSON, reported by JSON.parse
  };

  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 0x7b /* { */ || c === 0x5b /* [ */) {
      if (names.length >= MHD_MAX_OPEN_CONTAINERS) return { tooDeep: true, duplicate };
      names.push(c === 0x7b ? new Set() : null);
      expectName.push(c === 0x7b);
      i++;
    } else if (c === 0x7d /* } */ || c === 0x5d /* ] */) {
      names.pop();
      expectName.pop();
      i++;
    } else if (c === QUOTE) {
      const top = names.length - 1;
      const seen = names[top];
      const isName = seen !== null && seen !== undefined && expectName[top] === true;
      const value = readString(isName && duplicate === null);
      if (isName) {
        if (duplicate === null) {
          if (seen.has(value)) duplicate = value;
          else seen.add(value);
        }
        expectName[top] = false;
      }
    } else if (c === 0x2c /* , */) {
      const top = names.length - 1;
      if (names[top]) expectName[top] = true;
      i++;
    } else {
      i++;
    }
  }
  return { tooDeep: false, duplicate };
}
