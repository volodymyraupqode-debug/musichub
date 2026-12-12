// Strict UTF-8 (MUSIC_ENGINE.md §3.4b): known vectors, every malformed class of the WHATWG fatal
// decoder, and round trips across the code point range.
import { describe, expect, it } from 'vitest';
import { decodeUtf8, encodeUtf8, utf8ByteLength } from './utf8.js';

const bytes = (...values: number[]) => Uint8Array.from(values);

describe('encodeUtf8 and utf8ByteLength', () => {
  it.each([
    ['A', [0x41]],
    ['é', [0xc3, 0xa9]],
    ['♯', [0xe2, 0x99, 0xaf]],
    ['𝄞', [0xf0, 0x9d, 0x84, 0x9e]],
    ['\u0000', [0x00]],
    ['߿ࠀ\uffff', [0xdf, 0xbf, 0xe0, 0xa0, 0x80, 0xef, 0xbf, 0xbf]],
    ['\u{10ffff}', [0xf4, 0x8f, 0xbf, 0xbf]],
  ])('encodes %j', (text, expected) => {
    expect([...(encodeUtf8(text) ?? [])]).toEqual(expected);
    expect(utf8ByteLength(text)).toBe(expected.length);
  });

  it('writes no byte order mark', () => {
    expect([...(encodeUtf8('{}') ?? [])]).toEqual([0x7b, 0x7d]);
  });

  it.each(['\ud800', '\udc00', 'a\ud800b', '\udc00\ud800', 'x\ud83d'])(
    'refuses the lone surrogate in %j',
    (text) => {
      expect(encodeUtf8(text)).toBeUndefined();
      expect(utf8ByteLength(text)).toBeUndefined();
    },
  );
});

describe('decodeUtf8', () => {
  it('decodes valid sequences of every length', () => {
    expect(decodeUtf8(bytes(0x41, 0xc3, 0xa9, 0xe2, 0x99, 0xaf, 0xf0, 0x9d, 0x84, 0x9e))).toBe(
      'Aé♯𝄞',
    );
  });

  it('starts at the given offset and keeps a byte order mark otherwise', () => {
    const withBom = bytes(0xef, 0xbb, 0xbf, 0x7b, 0x7d);
    expect(decodeUtf8(withBom, 3)).toBe('{}');
    expect(decodeUtf8(withBom)).toBe('\ufeff{}');
  });

  it.each([
    ['a lone continuation byte', [0x80]],
    ['C0 (overlong lead)', [0xc0, 0x80]],
    ['C1 (overlong lead)', [0xc1, 0xbf]],
    ['an overlong three-byte form', [0xe0, 0x80, 0x80]],
    ['an overlong four-byte form', [0xf0, 0x80, 0x80, 0x80]],
    ['a surrogate code point (U+D800)', [0xed, 0xa0, 0x80]],
    ['a surrogate code point (U+DFFF)', [0xed, 0xbf, 0xbf]],
    ['a code point above U+10FFFF', [0xf4, 0x90, 0x80, 0x80]],
    ['an F5 lead byte', [0xf5, 0x80, 0x80, 0x80]],
    ['an FF byte', [0xff]],
    ['a truncated two-byte sequence', [0x41, 0xc3]],
    ['a truncated four-byte sequence', [0xf0, 0x9d, 0x84]],
    ['a missing continuation', [0xe2, 0x41, 0x41]],
  ])('refuses %s', (_name, values) => {
    expect(decodeUtf8(bytes(...values))).toBeUndefined();
  });

  it('round-trips code points across the whole range, in long runs', () => {
    const points: number[] = [];
    for (let cp = 0; cp <= 0x10ffff; cp += cp < 0x3000 ? 1 : 97) {
      if (cp < 0xd800 || cp > 0xdfff) points.push(cp);
    }
    const text = String.fromCodePoint(...points.slice(0, 60_000)) + 'x'.repeat(20_000);
    const encoded = encodeUtf8(text);
    expect(encoded).toBeDefined();
    expect(decodeUtf8(encoded as Uint8Array)).toBe(text);
    const rest = String.fromCodePoint(...points.slice(60_000));
    expect(decodeUtf8(encodeUtf8(rest) as Uint8Array)).toBe(rest);
  });
});
