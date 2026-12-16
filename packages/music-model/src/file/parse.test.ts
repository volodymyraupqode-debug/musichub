// The MHD reader (MUSIC_ENGINE.md §3.4b; M1, M10, M13, M16): input forms, every error in its order,
// the size limit before decoding, identity and extension preservation, purity.
import { describe, expect, it } from 'vitest';
import { migrate } from '../migrations/index.js';
import type { MhdDocument } from '../schema/document.js';
import { allIds, fixture } from '../test-support/file-cases.js';
import { ISSUE_CODES } from '../validate/issues.js';
import { validateDocument } from '../validate/validate-document.js';
import { MHD_MAX_FILE_BYTES } from './format.js';
import { parseDocument, type ParseErrorCode, type ParseResult } from './parse.js';
import { serializeDocument } from './serialize.js';
import { encodeUtf8 } from './utf8.js';

const canonical = (doc: MhdDocument): string => {
  const result = serializeDocument(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.text;
};
const utf8 = (text: string): Uint8Array => {
  const bytes = encodeUtf8(text);
  if (!bytes) throw new Error('not well-formed');
  return bytes;
};
const document = (result: ParseResult): MhdDocument => {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.document;
};
const codeOf = (result: ParseResult): ParseErrorCode | undefined =>
  result.ok ? undefined : result.error.code;

describe('parseDocument: input forms', () => {
  const doc = fixture('guitar-basic');
  const text = canonical(doc);

  it('reads canonical text and its UTF-8 bytes to the same validated document', () => {
    const fromText = parseDocument(text);
    const fromBytes = parseDocument(utf8(text));
    expect(fromText).toEqual({
      ok: true,
      document: validateDocument(doc).document,
      fromVersion: 1,
      appliedSteps: [],
      issues: [],
    });
    expect(fromBytes).toEqual(fromText);
  });

  it('ignores one leading byte order mark in bytes and in text', () => {
    expect(parseDocument(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8(text)]))).toEqual(
      parseDocument(text),
    );
    expect(parseDocument(`\ufeff${text}`)).toEqual(parseDocument(text));
  });

  it('reads non-canonical JSON too (indented, any key order)', () => {
    expect(document(parseDocument(JSON.stringify(doc, null, 2)))).toEqual(
      document(parseDocument(text)),
    );
  });

  it('returns warnings with the document', () => {
    const incomplete = fixture('guitar-basic');
    const voice = incomplete.tracks[0]?.staves[0]?.bars[0]?.voices[0];
    if (!voice) throw new Error('fixture changed');
    voice.beats = voice.beats.slice(0, 1);
    const result = parseDocument(JSON.stringify(incomplete));
    expect(result.ok && result.issues.map((i) => i.code)).toContain(ISSUE_CODES.voiceIncomplete);
  });

  it('is the same as migrate(JSON.parse(text)): migrate() is the only loading path (A25, M16)', () => {
    const result = parseDocument(text);
    expect(result).toEqual(migrate(JSON.parse(text)));
  });
});

describe('parseDocument: errors', () => {
  it.each<[string, string | Uint8Array]>([
    ['zero bytes', new Uint8Array(0)],
    ['an empty string', ''],
    ['JSON whitespace only', ' \n\t\r '],
    ['a byte order mark only', Uint8Array.from([0xef, 0xbb, 0xbf])],
    ['a byte order mark and whitespace', '\ufeff  \n'],
  ])('%s → empty-file', (_name, input) => {
    expect(parseDocument(input)).toEqual({
      ok: false,
      error: { code: 'empty-file', message: 'The file is empty.' },
    });
  });

  it.each<[string, string | Uint8Array]>([
    ['an invalid UTF-8 byte', Uint8Array.from([0x7b, 0xff, 0x7d])],
    ['an overlong form', Uint8Array.from([0x7b, 0xc0, 0x80, 0x7d])],
    ['an encoded surrogate', Uint8Array.from([0x22, 0xed, 0xa0, 0x80, 0x22])],
    ['a truncated sequence at the end', Uint8Array.from([0x7b, 0x7d, 0xe2, 0x99])],
    ['UTF-16 LE with its byte order mark', Uint8Array.from([0xff, 0xfe, 0x7b, 0x00, 0x7d, 0x00])],
    ['a raw lone surrogate in text', '{"format":"musichub","x":"\ud800"}'],
    [
      'a Guitar Pro 7 file (ZIP) named .mhd.json',
      Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x08, 0x08, 0xe3, 0x9c]),
    ],
  ])('%s → invalid-encoding', (_name, input) => {
    expect(parseDocument(input)).toEqual({
      ok: false,
      error: { code: 'invalid-encoding', message: 'The file is not valid UTF-8 text.' },
    });
  });

  it.each([
    ['a truncated object', '{"format":"musichub"'],
    ['a trailing comma', '{"format":"musichub",}'],
    ['single quotes', "{'format':'musichub'}"],
    ['NaN', '{"x":NaN}'],
    ['a comment', '// MHD\n{}'],
    ['two values', '{} {}'],
    ['MusicXML', '<?xml version="1.0"?><score-partwise/>'],
    ['alphaTex', '\\title "Song"\n.\n:4 0.6 1.6 |'],
    ['the GP7 magic as text', 'PK\u0003\u0004'],
  ])('%s → invalid-json', (_name, input) => {
    expect(parseDocument(input)).toEqual({
      ok: false,
      error: { code: 'invalid-json', message: 'The file is not valid JSON.' },
    });
  });

  it.each(['[]', '"musichub"', '42', 'null', '{}', '{"format":"MusicHub","schemaVersion":1}'])(
    '%s → not-an-mhd-document',
    (input) => {
      expect(codeOf(parseDocument(input))).toBe('not-an-mhd-document');
    },
  );

  it.each([
    '{"format":"musichub"}',
    '{"format":"musichub","schemaVersion":"1"}',
    '{"format":"musichub","schemaVersion":1.5}',
    '{"format":"musichub","schemaVersion":0}',
  ])('%s → invalid-schema-version', (input) => {
    expect(codeOf(parseDocument(input))).toBe('invalid-schema-version');
  });

  it('a newer schema version → unsupported-schema-version with the version (update prompt)', () => {
    const newer = JSON.stringify({ ...fixture('guitar-basic'), schemaVersion: 2, future: true });
    expect(parseDocument(newer)).toEqual({
      ok: false,
      error: {
        code: 'unsupported-schema-version',
        message:
          'This document was created by a newer version of MusicHub. Update MusicHub to open it.',
        schemaVersion: 2,
      },
    });
  });

  it.each<[string, (doc: MhdDocument) => void, string]>([
    ['an unknown key', (d) => Object.assign(d, { extra: 1 }), 'schema.unrecognized_keys'],
    [
      'an escaped lone surrogate in the title',
      (d) => (d.meta.title = 'a\ud800'),
      ISSUE_CODES.textNotWellFormed,
    ],
    [
      'a reserved extension key',
      (d) => (d.extensions = { 'musichub.x': 1 }),
      ISSUE_CODES.extensionNamespaceReserved,
    ],
    [
      'a duplicated id',
      (d) => {
        const [first, second] = d.masterBars;
        if (first && second) second.id = first.id;
      },
      ISSUE_CODES.duplicateId,
    ],
  ])('%s → invalid-document with the validator issues', (_name, change, code) => {
    const doc = fixture('guitar-basic');
    change(doc);
    const result = parseDocument(JSON.stringify(doc));
    expect(codeOf(result)).toBe('invalid-document');
    if (result.ok) return;
    expect(result.error.message).toBe('The document is not a valid MusicHub document.');
    expect(result.error.schemaVersion).toBe(1);
    expect(result.error.issues?.map((issue) => issue.code)).toContain(code);
  });

  it('never leaks parser positions or exception text', () => {
    const result = parseDocument('{"format": musichub}');
    expect(result.ok || result.error.message).toBe('The file is not valid JSON.');
    expect(JSON.stringify(result)).not.toMatch(/position|line|column|Unexpected|SyntaxError/i);
  });
});

describe('parseDocument: the 50 MB limit before decoding (M13)', () => {
  it('refuses bytes over the limit before decoding them (invalid UTF-8 is not reached)', () => {
    const bytes = new Uint8Array(MHD_MAX_FILE_BYTES + 1).fill(0xff);
    expect(parseDocument(bytes)).toEqual({
      ok: false,
      error: { code: 'too-large', message: 'The file is larger than 50 MB and cannot be opened.' },
    });
  }, 60_000);

  it('refuses text whose length alone is over the limit, before checking or parsing it', () => {
    expect(codeOf(parseDocument('\ud800'.repeat(MHD_MAX_FILE_BYTES + 1)))).toBe('too-large');
  }, 60_000);

  it('counts text in UTF-8 bytes: fewer code units than the limit can still be too large', () => {
    const text = 'é'.repeat(MHD_MAX_FILE_BYTES / 2 + 1); // 25 000 001 units, 50 000 002 bytes
    expect(text.length).toBeLessThan(MHD_MAX_FILE_BYTES);
    expect(codeOf(parseDocument(text))).toBe('too-large');
  }, 60_000);

  it('opens a file of exactly MHD_MAX_FILE_BYTES, as bytes and as text', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = { 'acme.pad': '' };
    const base = utf8(canonical(doc)).length;
    doc.extensions = { 'acme.pad': 'a'.repeat(MHD_MAX_FILE_BYTES - base) };
    const text = canonical(doc);
    expect(utf8(text).length).toBe(MHD_MAX_FILE_BYTES);
    expect(parseDocument(text).ok).toBe(true);
    expect(parseDocument(utf8(text)).ok).toBe(true);
    expect(codeOf(parseDocument(`${text} `))).toBe('too-large');
    // Four full passes over 50 MB in pure TypeScript: about 2.5 s alone, but over 60 s when every
    // package's tests and builds run in parallel (measured 66–67 s at a load average of ~70 on 12
    // cores). The limit is for a hung run, not a performance assertion.
  }, 180_000);
});

describe('parseDocument: identity and preservation (M10, M12, M9)', () => {
  it('keeps the document id and every element id, in order', () => {
    for (const name of [
      'guitar-basic',
      'piano-grand-staff',
      'band-repeats',
      'notation-semantics',
    ]) {
      const doc = fixture(name);
      expect(allIds(document(parseDocument(canonical(doc))))).toEqual(allIds(doc));
    }
  });

  it('keeps extensions verbatim, own "__proto__" keys and nested data included', () => {
    const text =
      canonical(fixture('guitar-basic')).slice(0, -2) +
      ',"extensions":{"acme.p":{"10":"a","2":"b","__proto__":{"x":[1,{"__proto__":null}]}}}}\n';
    const doc = document(parseDocument(text));
    const data = doc.extensions?.['acme.p'] as Record<string, unknown>;
    expect(Object.getPrototypeOf(data)).toBe(Object.prototype);
    expect(Object.keys(data).sort()).toEqual(['10', '2', '__proto__']);
    expect(JSON.stringify(data['__proto__'])).toBe('{"x":[1,{"__proto__":null}]}');
    expect(canonical(doc)).toBe(text);
  });

  it('keeps authored velocity values exactly', () => {
    const doc = fixture('guitar-basic');
    const note = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats.find((b) => !b.rest)?.notes[0];
    if (!note) throw new Error('fixture changed');
    note.velocity = 1;
    const read = document(parseDocument(canonical(doc)));
    expect(JSON.stringify(read)).toContain('"velocity":1');
    expect(read).toEqual(validateDocument(doc).document);
  });

  it('does not normalise text: NFC and NFD stay distinct', () => {
    const nfc = fixture('guitar-basic');
    nfc.meta.title = 'Café';
    const nfd = fixture('guitar-basic');
    nfd.meta.title = 'Cafe\u0301';
    expect(document(parseDocument(canonical(nfc))).meta.title).toBe('Café');
    expect(document(parseDocument(canonical(nfd))).meta.title).toBe('Cafe\u0301');
  });

  it('refuses duplicate JSON member names (owner decision S-1; more in duplicate-members.test.ts)', () => {
    const text = canonical(fixture('guitar-basic')).replace('"meta":{', '"meta":{"title":"First",');
    const result = parseDocument(text);
    expect(!result.ok && result.error.code).toBe('duplicate-member');
  });
});

describe('parseDocument: purity and determinism', () => {
  it('does not change its input bytes and gives equal results on every call', () => {
    const bytes = utf8(canonical(fixture('band-repeats')));
    const copy = bytes.slice();
    const first = parseDocument(bytes);
    for (let i = 0; i < 3; i++) expect(parseDocument(bytes)).toEqual(first);
    expect(bytes).toEqual(copy);
  });

  it('returns a new document each time (nothing shared between reads)', () => {
    const text = canonical(fixture('band-repeats'));
    const a = document(parseDocument(text));
    const b = document(parseDocument(text));
    expect(a).not.toBe(b);
    expect(a.tracks).not.toBe(b.tracks);
  });
});
