// "Save as copy" (MUSIC_ENGINE.md §3.4b; M10): a new document id, every element id, extension and
// authored value kept, the input untouched and no shared objects.
import { describe, expect, it } from 'vitest';
import { DOCUMENT_ID_PATTERN, type MhdDocument } from '../schema/document.js';
import {
  TEMPLATE_IDS,
  allIds,
  fixture,
  generatedDocuments,
  random,
  templateDocument,
  withVelocities,
} from '../test-support/file-cases.js';
import { copyDocumentWithNewId } from './copy.js';
import { parseDocument } from './parse.js';
import { serializeDocument } from './serialize.js';

const NEW_ID = '0195f2a4-7c3e-7a10-9b2d-0000000c0b1e';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}

function copied(doc: MhdDocument, id = NEW_ID): MhdDocument {
  const result = copyDocumentWithNewId(doc, id);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.document;
}

/** Every object and array reachable from `value`. */
function objectsOf(value: unknown, out = new Set<object>()): Set<object> {
  if (typeof value === 'object' && value !== null) {
    out.add(value);
    for (const item of Object.values(value)) objectsOf(item, out);
  }
  return out;
}

describe('copyDocumentWithNewId', () => {
  it('gives the new document id and keeps everything else, element ids included', () => {
    const doc = fixture('band-repeats');
    const copy = copied(doc);
    expect(copy.id).toBe(NEW_ID);
    expect({ ...copy, id: doc.id }).toEqual(doc);
    expect(allIds(copy).slice(1)).toEqual(allIds(doc).slice(1));
  });

  it('writes the same canonical file except for the document id', () => {
    const doc = fixture('notation-semantics');
    const original = serializeDocument(doc);
    const copy = serializeDocument(copied(doc));
    if (!original.ok || !copy.ok) throw new Error('not written');
    expect(copy.text).toBe(original.text.replace(`"id":"${doc.id}"`, `"id":"${NEW_ID}"`));
  });

  it.each(TEMPLATE_IDS)('copies the %s template', (id) => {
    const doc = templateDocument(id);
    const copy = copied(doc);
    expect({ ...copy, id: doc.id }).toEqual(doc);
  });

  it('keeps extensions (own "__proto__" keys included) and authored velocity', () => {
    const doc = withVelocities(fixture('guitar-basic'), random(7));
    doc.extensions = JSON.parse(
      '{"acme.data":{"__proto__":{"x":1},"list":[1,"two",null]},"zeta.view-state":true}',
    ) as MhdDocument['extensions'];
    const copy = copied(doc);
    expect(copy.extensions).toEqual(doc.extensions);
    expect(Object.keys((copy.extensions as Record<string, object>)['acme.data'] ?? {})).toEqual([
      '__proto__',
      'list',
    ]);
    const velocities = (d: MhdDocument) =>
      d.tracks
        .flatMap((t) =>
          t.staves.flatMap((s) =>
            s.bars.flatMap((b) => b.voices.flatMap((v) => v.beats.flatMap((x) => x.notes))),
          ),
        )
        .map((n) => n.velocity);
    expect(velocities(copy)).toEqual(velocities(doc));
    expect(velocities(copy).every((v) => v !== undefined)).toBe(true);
  });

  it('never mutates the input and shares no objects with it', () => {
    const doc = deepFreeze(fixture('piano-grand-staff'));
    const before = JSON.stringify(doc);
    const copy = copied(doc);
    expect(JSON.stringify(doc)).toBe(before);
    const original = objectsOf(doc);
    for (const object of objectsOf(copy)) expect(original.has(object)).toBe(false);
  });

  it('round-trips the copy through its canonical file', () => {
    for (const doc of generatedDocuments(12, 99)) {
      const copy = copied(doc);
      const written = serializeDocument(copy);
      if (!written.ok) throw new Error('not written');
      const read = parseDocument(written.text);
      expect(read.ok && read.document).toEqual(copy);
    }
  });

  it('generates a fresh UUIDv7 by default, different every time', () => {
    const doc = fixture('guitar-basic');
    const first = copyDocumentWithNewId(doc);
    const second = copyDocumentWithNewId(doc);
    if (!first.ok || !second.ok) throw new Error('not copied');
    expect(first.document.id).toMatch(new RegExp(DOCUMENT_ID_PATTERN));
    expect(first.document.id).not.toBe(doc.id);
    expect(second.document.id).not.toBe(first.document.id);
  });

  it.each([
    ['not a UUID', 'invalid-document-id'],
    ['0195F2A4-7C3E-7A10-9B2D-0000000C0B1E', 'invalid-document-id'], // uppercase
    ['0195f2a4-7c3e-4a10-9b2d-0000000c0b1e', 'invalid-document-id'], // UUIDv4
  ])('refuses the document id %j', (id, code) => {
    const result = copyDocumentWithNewId(fixture('guitar-basic'), id);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.code).toBe(code);
  });

  it("refuses the original's own id", () => {
    const doc = fixture('guitar-basic');
    const result = copyDocumentWithNewId(doc, doc.id);
    expect(!result.ok && result.error.code).toBe('same-document-id');
  });

  it('refuses a document that does not validate, with the issues', () => {
    const doc = fixture('guitar-basic');
    const broken = { ...doc, masterBars: [] } as MhdDocument;
    const result = copyDocumentWithNewId(broken, NEW_ID);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('invalid-document');
    expect(result.error.message).toBe(
      'The document is not a valid MusicHub document and cannot be copied.',
    );
    expect(result.error.issues?.some((issue) => issue.severity === 'error')).toBe(true);
  });
});
