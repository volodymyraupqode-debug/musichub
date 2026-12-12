// Strict UTF-8 for MHD files (MUSIC_ENGINE.md §3.4b). Pure TypeScript: the package targets ES2023
// without DOM or Node types, so it does not rely on TextEncoder/TextDecoder. Decoding follows the
// WHATWG "fatal" UTF-8 decoder: overlong forms, surrogate code points (U+D800–U+DFFF), values above
// U+10FFFF, unexpected continuation bytes and truncated sequences are errors, never replaced.

/** Byte length of `text` in UTF-8, or `undefined` when it holds a lone UTF-16 surrogate. */
export function utf8ByteLength(text: string): number | undefined {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return undefined;
      bytes += 4;
      i++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return undefined;
    else bytes += 3;
  }
  return bytes;
}

/** UTF-8 bytes of well-formed `text`, without a byte order mark; `undefined` for a lone surrogate. */
export function encodeUtf8(text: string): Uint8Array | undefined {
  const length = utf8ByteLength(text);
  if (length === undefined) return undefined;
  const out = new Uint8Array(length);
  let o = 0;
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      cp = 0x10000 + ((cp - 0xd800) << 10) + (text.charCodeAt(++i) - 0xdc00);
    }
    if (cp < 0x80) out[o++] = cp;
    else if (cp < 0x800) {
      out[o++] = 0xc0 | (cp >> 6);
      out[o++] = 0x80 | (cp & 0x3f);
    } else if (cp < 0x10000) {
      out[o++] = 0xe0 | (cp >> 12);
      out[o++] = 0x80 | ((cp >> 6) & 0x3f);
      out[o++] = 0x80 | (cp & 0x3f);
    } else {
      out[o++] = 0xf0 | (cp >> 18);
      out[o++] = 0x80 | ((cp >> 12) & 0x3f);
      out[o++] = 0x80 | ((cp >> 6) & 0x3f);
      out[o++] = 0x80 | (cp & 0x3f);
    }
  }
  return out;
}

const CHUNK = 0x2000;

/**
 * Decodes UTF-8 strictly, starting at byte `start`. Returns `undefined` for any malformed
 * sequence. A byte order mark is not treated specially here (the caller decides).
 */
export function decodeUtf8(bytes: Uint8Array, start = 0): string | undefined {
  const parts: string[] = [];
  const units: number[] = [];
  const flush = () => {
    parts.push(String.fromCharCode(...units));
    units.length = 0;
  };
  let i = start;
  while (i < bytes.length) {
    const b0 = bytes[i] as number;
    let cp: number;
    if (b0 < 0x80) {
      cp = b0;
      i += 1;
    } else {
      let need: number;
      let lower = 0x80;
      let upper = 0xbf;
      if (b0 >= 0xc2 && b0 <= 0xdf) {
        need = 1;
        cp = b0 & 0x1f;
      } else if (b0 >= 0xe0 && b0 <= 0xef) {
        need = 2;
        cp = b0 & 0x0f;
        if (b0 === 0xe0) lower = 0xa0; // overlong
        if (b0 === 0xed) upper = 0x9f; // surrogates
      } else if (b0 >= 0xf0 && b0 <= 0xf4) {
        need = 3;
        cp = b0 & 0x07;
        if (b0 === 0xf0) lower = 0x90; // overlong
        if (b0 === 0xf4) upper = 0x8f; // above U+10FFFF
      } else {
        return undefined; // continuation byte, C0, C1 or F5–FF as a lead byte
      }
      for (let k = 1; k <= need; k++) {
        const b = bytes[i + k];
        if (b === undefined) return undefined; // truncated
        if (b < (k === 1 ? lower : 0x80) || b > (k === 1 ? upper : 0xbf)) return undefined;
        cp = (cp << 6) | (b & 0x3f);
      }
      i += need + 1;
    }
    if (cp >= 0x10000) {
      cp -= 0x10000;
      units.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      units.push(cp);
    }
    if (units.length >= CHUNK) flush();
  }
  flush();
  return parts.join('');
}
