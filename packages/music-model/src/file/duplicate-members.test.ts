// Duplicate JSON member names are refused (owner decision S-1 of 2026-12-16, ADR-0002 A57;
// MUSIC_ENGINE.md §3.4b): a member name repeated in one object, at any depth and however it is
// escaped, makes the file ambiguous — readers that keep the first value and readers that keep the
// last would read different documents — so `parseDocument` refuses it with `duplicate-member`.
// The canonical writer never writes duplicates. These cases replace the 2026-12-16 characterization
// of the earlier last-wins behaviour (docs/audits/2026-12-16-mhd-v1-stability-readiness.md §3).
import { describe, expect, it } from 'vitest';
import type { MhdDocument } from '../schema/document.js';
import { fixture } from '../test-support/file-cases.js';
import { parseDocument } from './parse.js';
import { serializeDocument } from './serialize.js';
import { encodeUtf8 } from './utf8.js';

const canonicalOf = (doc: MhdDocument): string => {
  const written = serializeDocument(doc);
  if (!written.ok) throw new Error(written.error.message);
  return written.text;
};
const BASE = canonicalOf(fixture('guitar-basic'));
const ORIGINAL = fixture('guitar-basic');
const MESSAGE =
  'The file names the same field twice in one object, so it cannot be read unambiguously.';

/** `text` with `from` replaced once (the edit must apply). */
function edited(from: string, to: string, text = BASE): string {
  expect(text.includes(from), `fixture contains ${from}`).toBe(true);
  return text.replace(from, to);
}
function expectRefused(text: string) {
  for (const input of [text, encodeUtf8(text) as Uint8Array]) {
    const result = parseDocument(input);
    expect(result).toEqual({ ok: false, error: { code: 'duplicate-member', message: MESSAGE } });
  }
}

describe('duplicate member names are refused (S-1)', () => {
  it.each([
    [
      'the document id, either order',
      '{"format":"musichub"',
      '{"id":"0195f2a4-7c3e-7a10-9b2d-0000000000ff","format":"musichub"',
    ],
    ['schemaVersion 2 then 1', '"schemaVersion":1', '"schemaVersion":2,"schemaVersion":1'],
    ['schemaVersion 1 then 2', '"schemaVersion":1', '"schemaVersion":1,"schemaVersion":2'],
    ['format', '{"format":"musichub"', '{"format":"other","format":"musichub"'],
    ['a nested note field', '"string":3,"fret":2', '"string":3,"fret":9,"fret":2'],
    ['an invalid first value', '"meta":{', '"meta":{"title":"",'],
    [
      'an escaped spelling of the same name',
      '"meta":{"title":',
      '"meta":{"\\u0074itle":"Hidden","title":',
    ],
    [
      'a name escaped both times',
      '"meta":{"title":',
      '"meta":{"\\u0074itle":"A","\\u0074\\u0069tle":',
    ],
  ])('%s', (_name, from, to) => {
    expectRefused(edited(from, to));
  });

  it('inside extensions, at every depth, "__proto__" included', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = JSON.parse(
      '{"acme.data":{"__proto__":{"v":2},"list":[{"k":1}]}}',
    ) as MhdDocument['extensions'];
    const text = canonicalOf(doc);
    expectRefused(edited('"acme.data":{', '"acme.data":{"__proto__":1,', text));
    expectRefused(edited('{"k":1}', '{"k":0,"k":1}', text));
    expectRefused(edited('"extensions":{', '"extensions":{"acme.data":null,', text));
  });

  it('refuses a duplicate in a pretty-printed file and one after a byte order mark', () => {
    const pretty = JSON.stringify(JSON.parse(BASE), null, 2).replace(
      '"meta": {',
      '"meta": {\n    "title": "First",',
    );
    expectRefused(pretty);
    expectRefused(`\ufeff${edited('"meta":{', '"meta":{"title":"X",')}`);
  });

  it('accepts the same name in different objects, and names equal to values', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = JSON.parse(
      '{"acme.a":{"id":"id","title":{"title":"title"}},"acme.b":[{"x":1},{"x":1}]}',
    ) as MhdDocument['extensions'];
    const result = parseDocument(canonicalOf(doc));
    expect(result.ok && result.document).toEqual(doc);
    expect(parseDocument(BASE).ok && parseDocument(BASE)).toMatchObject({ document: ORIGINAL });
  });

  it('a syntax error is still reported as invalid JSON, not as a duplicate', () => {
    const result = parseDocument('{"a":1,"a":2');
    expect(!result.ok && result.error.code).toBe('invalid-json');
  });

  it('a file that is not an MHD document but has duplicates is refused as a duplicate', () => {
    const result = parseDocument('{"a":1,"a":2}');
    expect(!result.ok && result.error.code).toBe('duplicate-member');
  });
});
