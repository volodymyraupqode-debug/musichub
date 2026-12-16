// Duplicate JSON member names: a characterization of the CURRENT reader behaviour (MUSIC_ENGINE.md
// §3.4b *Limitations*; docs/audits/2026-12-16-mhd-v1-stability-readiness.md §3). The policy is an
// open owner decision (last-wins vs rejection); these tests pin what MusicHub does today so that a
// later decision changes it deliberately. They are not an approval of last-wins.
//
// `parseDocument` decodes with `JSON.parse`, which keeps the LAST value of a repeated member name at
// every depth; only that value is validated, stored and written. The canonical writer never writes
// duplicates, so they appear only in files made or edited by other tools.
import { describe, expect, it } from 'vitest';
import type { MhdDocument } from '../schema/document.js';
import { fixture } from '../test-support/file-cases.js';
import { parseDocument } from './parse.js';
import { serializeDocument } from './serialize.js';

const canonicalOf = (doc: MhdDocument): string => {
  const written = serializeDocument(doc);
  if (!written.ok) throw new Error(written.error.message);
  return written.text;
};
const BASE = canonicalOf(fixture('guitar-basic'));
const ORIGINAL = fixture('guitar-basic');

/** `BASE` with `from` replaced once (the edit must apply). */
function edited(from: string, to: string, text = BASE): string {
  expect(text.includes(from), `fixture contains ${from}`).toBe(true);
  return text.replace(from, to);
}
const read = (text: string) => parseDocument(text);

describe('duplicate member names: current behaviour is last-wins (owner decision pending)', () => {
  it('the document id: the last value is the identity', () => {
    const other = '0195f2a4-7c3e-7a10-9b2d-0000000000ff';
    const otherFirst = edited('{"format":"musichub"', `{"id":"${other}","format":"musichub"`);
    const result = read(otherFirst);
    expect(result.ok && result.document.id).toBe(ORIGINAL.id);
    const otherLast = edited(`"id":"${ORIGINAL.id}"`, `"id":"${ORIGINAL.id}","id":"${other}"`);
    const second = read(otherLast);
    expect(second.ok && second.document.id).toBe(other);
  });

  it('schemaVersion: the order decides whether a file opens (a first-wins tool would disagree)', () => {
    // 2 then 1: MusicHub reads version 1 and opens it; a first-wins reader sees version 2.
    const opens = read(edited('"schemaVersion":1', '"schemaVersion":2,"schemaVersion":1'));
    expect(opens.ok).toBe(true);
    // 1 then 2: MusicHub reads version 2 and refuses it as a newer document.
    const refused = read(edited('"schemaVersion":1', '"schemaVersion":1,"schemaVersion":2'));
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.error.code).toBe('unsupported-schema-version');
  });

  it('format: the last value decides recognition', () => {
    expect(read(edited('{"format":"musichub"', '{"format":"other","format":"musichub"')).ok).toBe(
      true,
    );
    const refused = read(edited('{"format":"musichub"', '{"format":"musichub","format":"other"'));
    expect(!refused.ok && refused.error.code).toBe('not-an-mhd-document');
  });

  it('a nested member (a note field): the last value is used', () => {
    const text = edited('"string":3,"fret":2', '"string":3,"fret":9,"fret":2');
    const result = read(text);
    expect(result.ok && result.document).toEqual(ORIGINAL);
  });

  it('an earlier value is never validated: an invalid first value does not refuse the file', () => {
    // An empty title is invalid (M3); as the first of two values it is simply discarded.
    const result = read(edited('"meta":{', '"meta":{"title":"",'));
    expect(result.ok).toBe(true);
    expect(result.ok && result.document.meta.title).toBe(ORIGINAL.meta.title);
  });

  it('an escaped spelling of the same name is the same member (a pre-scan must decode escapes)', () => {
    const result = read(edited('"meta":{"title":', '"meta":{"\\u0074itle":"Hidden","title":'));
    expect(result.ok && result.document.meta.title).toBe(ORIGINAL.meta.title);
  });

  it('inside extensions, "__proto__" included: last-wins, kept as an own data key', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = JSON.parse(
      '{"acme.data":{"__proto__":{"v":2},"k":1}}',
    ) as MhdDocument['extensions'];
    const text = edited(
      '"extensions":{"acme.data":{"__proto__":{"v":2}',
      '"extensions":{"acme.data":{"__proto__":{"v":1},"__proto__":{"v":2}',
      canonicalOf(doc),
    );
    const result = read(text);
    if (!result.ok) throw new Error(result.error.message);
    const data = (result.document.extensions as Record<string, Record<string, unknown>>)[
      'acme.data'
    ];
    expect(Object.keys(data ?? {})).toEqual(['__proto__', 'k']);
    expect(Object.getOwnPropertyDescriptor(data, '__proto__')?.value).toEqual({ v: 2 });
  });

  it('re-writing drops the discarded values silently: the canonical file has no duplicates', () => {
    const text = edited('"meta":{', '"meta":{"title":"Hidden",');
    const result = read(text);
    if (!result.ok) throw new Error(result.error.message);
    const rewritten = canonicalOf(result.document);
    expect(rewritten).toBe(BASE);
    expect(rewritten.includes('Hidden')).toBe(false);
  });
});
