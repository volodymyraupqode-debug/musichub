import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DocumentIdSchema,
  MHD_MAX_FILE_BYTES,
  parseDocument,
  serializeDocument,
  type MhdDocument,
} from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { exportFileName } from './gp-export';
import {
  IMPORT_FAILED,
  MHD_TOO_LARGE,
  SIZE_CHECK_PREFIX_BYTES,
  describeParseError,
  mhdDownload,
  mhdDownloadNote,
  mhdDownloadTitle,
  openLocalFile,
  refuseBeforeReading,
} from './mhd-file';

const MODEL_FIXTURES = path.resolve(
  import.meta.dirname,
  '../../../../packages/music-model/fixtures/v1',
);
const MUSICXML = path.resolve(
  import.meta.dirname,
  '../../../../packages/music-engine/fixtures/import/musicxml/mx09-multiple-parts.musicxml',
);
const bytesOf = (file: string) => new Uint8Array(readFileSync(file));
const text = (value: string) => new TextEncoder().encode(value);
const fixtureText = (name: string) =>
  readFileSync(path.join(MODEL_FIXTURES, `${name}.mhd.json`), 'utf8');
const fixtureDoc = (name: string) => JSON.parse(fixtureText(name)) as MhdDocument;

const NEW_ID = '0195f2a4-7c3e-7a10-9b2d-0000000c0b1e';
const IMPORT_ID = '0195f2a4-7c3e-7a10-9b2d-00000000000a';

/** Every id of a document, the document id first. */
function ids(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) for (const item of value) ids(item, out);
  else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'extensions') continue;
      if (key === 'id' && typeof item === 'string') out.push(item);
      else ids(item, out);
    }
  }
  return out;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}

/** A fixture with extensions and an authored velocity on every note. */
function richDocument(): MhdDocument {
  const doc = fixtureDoc('guitar-basic');
  let velocity = 10;
  for (const track of doc.tracks)
    for (const staff of track.staves)
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats)
            for (const note of beat.notes) note.velocity = (velocity += 7) % 127 || 1;
  doc.extensions = JSON.parse(
    '{"zeta.view-state":{"b":2,"a":[1,null]},"acme.data":{"__proto__":{"x":1}}}',
  ) as MhdDocument['extensions'];
  return doc;
}

describe('openLocalFile: content decides the reader', () => {
  it.each(['band-repeats', 'guitar-basic', 'notation-semantics', 'piano-grand-staff'])(
    'opens the %s MHD fixture with the MHD reader and keeps every id',
    (name) => {
      const opened = openLocalFile(text(fixtureText(name)), () => {
        throw new Error('an MHD file never gets a new document id');
      });
      if (!opened.ok) throw new Error(opened.error);
      expect(opened.kind).toBe('mhd');
      expect(opened.document).toEqual(fixtureDoc(name));
      expect(ids(opened.document)).toEqual(ids(fixtureDoc(name)));
    },
  );

  it('opens the canonical golden file and a file with a byte order mark', () => {
    const canonical = bytesOf(path.join(MODEL_FIXTURES, 'canonical/guitar-basic.mhd.json'));
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...canonical]);
    for (const bytes of [canonical, withBom]) {
      const opened = openLocalFile(bytes);
      expect(opened.ok && opened.kind === 'mhd' && opened.document.id).toBe(
        fixtureDoc('guitar-basic').id,
      );
    }
  });

  it('keeps extensions (own "__proto__" keys) and authored velocity', () => {
    const doc = richDocument();
    const written = serializeDocument(doc);
    if (!written.ok) throw new Error('not written');
    const opened = openLocalFile(text(written.text));
    if (!opened.ok) throw new Error(opened.error);
    expect(opened.document).toEqual(doc);
    expect(opened.document.extensions).toEqual(doc.extensions);
  });

  it('imports a foreign score exactly as before: the importer, a new document id', () => {
    const opened = openLocalFile(bytesOf(MUSICXML), () => IMPORT_ID);
    if (!opened.ok) throw new Error(opened.error);
    expect(opened.kind).toBe('import');
    expect(opened.document.id).toBe(IMPORT_ID);
    expect(opened.document.tracks.map((t) => t.name)).toEqual(['Flute', 'Cello']);
  });

  it('never routes arbitrary JSON objects into a successful open, nor to the importer', () => {
    for (const json of ['{}', '{"a":1}', '{"format":"other","schemaVersion":1}', '  \n{"x":[]}']) {
      const opened = openLocalFile(text(json));
      expect(opened).toEqual({
        ok: false,
        kind: 'mhd',
        error: 'This file is not a MusicHub document.',
        messages: [],
      });
    }
  });

  it('sends other content (a JSON array, plain text, an empty file) to the importer', () => {
    for (const content of ['[1,2]', 'not a score', '', '   ']) {
      const opened = openLocalFile(text(content));
      expect(opened.ok).toBe(false);
      expect(!opened.ok && opened.kind).toBe('import');
      expect(!opened.ok && opened.error).toBe(IMPORT_FAILED);
    }
  });

  it.each([
    ['malformed JSON', text('{"format": "musichub", '), 'The file is not valid JSON.'],
    [
      'invalid UTF-8',
      new Uint8Array([0x7b, 0x22, 0xff, 0x22, 0x7d]),
      'The file is not valid UTF-8 text.',
    ],
    [
      'a document without a schema version',
      text('{"format":"musichub"}'),
      'The document has no valid schema version.',
    ],
    [
      'a duplicate member name (S-1)',
      text('{"format":"musichub","format":"musichub","schemaVersion":1}'),
      'The file names the same field twice in one object, so it cannot be read unambiguously.',
    ],
    [
      'nesting deeper than 512 (S-6)',
      text(`{"a":${'['.repeat(600)}${']'.repeat(600)}}`),
      'The file is nested more than 512 levels deep and cannot be opened.',
    ],
  ])('refuses %s with the reader message', (_name, bytes, message) => {
    const opened = openLocalFile(bytes);
    expect(opened.ok).toBe(false);
    expect(!opened.ok && opened.kind).toBe('mhd');
    expect(!opened.ok && opened.error).toBe(message);
  });

  it('refuses an unsafe integer in an extension (S-5) with the issue as a note', () => {
    const doc = { ...fixtureDoc('guitar-basic'), extensions: { 'acme.n': 1 } };
    const raw = JSON.stringify(doc).replace('"acme.n":1', '"acme.n":9007199254740993');
    const opened = openLocalFile(text(raw));
    expect(opened.ok).toBe(false);
    if (opened.ok) return;
    expect(opened.error).toBe('The document is not a valid MusicHub document.');
    expect(opened.messages.some((m) => m.startsWith('error extension-number-unsafe'))).toBe(true);
  });

  it('says that a newer schema version is not supported, with both versions', () => {
    const doc = { ...fixtureDoc('guitar-basic'), schemaVersion: 2 };
    const opened = openLocalFile(text(JSON.stringify(doc)));
    expect(!opened.ok && opened.error).toBe(
      'This document was created by a newer version of MusicHub. Update MusicHub to open it. The file is MusicHub document version 2; this version of MusicHub opens version 1.',
    );
  });

  it('refuses a document that fails validation, with the issues as notes', () => {
    const doc = { ...fixtureDoc('guitar-basic'), masterBars: [] };
    const opened = openLocalFile(text(JSON.stringify(doc)));
    expect(opened.ok).toBe(false);
    if (opened.ok) return;
    expect(opened.error).toBe('The document is not a valid MusicHub document.');
    expect(opened.messages.length).toBeGreaterThan(0);
    expect(opened.messages[0]).toMatch(/^error /);
  });

  it('never leaks parser internals into the message', () => {
    const opened = openLocalFile(text('{"format":"musichub",,}'));
    expect(!opened.ok && opened.error).toBe('The file is not valid JSON.');
  });
});

describe('describeParseError', () => {
  it('passes other reader messages through unchanged', () => {
    expect(describeParseError({ code: 'empty-file', message: 'The file is empty.' })).toBe(
      'The file is empty.',
    );
  });
});

describe('refuseBeforeReading: the 50 MB limit before the file is read', () => {
  it('refuses a JSON object above the limit with the reader’s own size message', () => {
    const refused = refuseBeforeReading(MHD_MAX_FILE_BYTES + 1, text('﻿  {"format":"m'));
    expect(refused).toEqual({ ok: false, kind: 'mhd', error: MHD_TOO_LARGE, messages: [] });
    const read = parseDocument(new Uint8Array(MHD_MAX_FILE_BYTES + 1));
    expect(!read.ok && read.error.message).toBe(MHD_TOO_LARGE);
    expect(MHD_TOO_LARGE).toContain('50 MB');
  }, 60_000);

  it('reads files at the limit, and large files of other formats as before', () => {
    expect(refuseBeforeReading(MHD_MAX_FILE_BYTES, text('{'))).toBeNull();
    expect(refuseBeforeReading(MHD_MAX_FILE_BYTES + 1, text('PK\u0003\u0004'))).toBeNull();
    expect(refuseBeforeReading(MHD_MAX_FILE_BYTES + 1, text('<?xml'))).toBeNull();
    expect(SIZE_CHECK_PREFIX_BYTES).toBeGreaterThanOrEqual(4096);
  });
});

describe('mhdDownload', () => {
  it('export: the open document unchanged, canonical, its document id kept', () => {
    const doc = deepFreeze(richDocument());
    const before = JSON.stringify(doc);
    const written = mhdDownload(doc, 'export', () => {
      throw new Error('an export never generates an id');
    });
    if (!written.ok) throw new Error(written.title);
    const canonical = serializeDocument(doc);
    expect(canonical.ok && written.text).toBe(canonical.ok && canonical.text);
    expect(written.documentId).toBe(doc.id);
    expect(JSON.stringify(doc)).toBe(before);
    const read = parseDocument(written.text);
    expect(read.ok && read.document).toEqual(doc);
  });

  it('copy: a new document id, every element id, extension and velocity kept; the open document untouched', () => {
    const doc = deepFreeze(richDocument());
    const before = JSON.stringify(doc);
    const written = mhdDownload(doc, 'copy', () => NEW_ID);
    if (!written.ok) throw new Error(written.title);
    expect(written.documentId).toBe(NEW_ID);
    expect(JSON.stringify(doc)).toBe(before);
    const read = parseDocument(written.text);
    if (!read.ok) throw new Error(read.error.message);
    expect(read.document.id).toBe(NEW_ID);
    expect({ ...read.document, id: doc.id }).toEqual(doc);
    expect(ids(read.document).slice(1)).toEqual(ids(doc).slice(1));
  });

  it('copy: a fresh UUIDv7 by default, different for every copy', () => {
    const doc = fixtureDoc('band-repeats');
    const first = mhdDownload(doc, 'copy');
    const second = mhdDownload(doc, 'copy');
    if (!first.ok || !second.ok) throw new Error('not written');
    expect(DocumentIdSchema.safeParse(first.documentId).success).toBe(true);
    expect(first.documentId).not.toBe(doc.id);
    expect(second.documentId).not.toBe(first.documentId);
  });

  it('copy: refuses an id equal to the original', () => {
    const doc = fixtureDoc('guitar-basic');
    expect(mhdDownload(doc, 'copy', () => doc.id)).toEqual({
      ok: false,
      title: 'The copy could not be written.',
      reasons: ['A copy needs a document id different from the original.'],
    });
  });

  it('refuses an invalid document: nothing to download, the writer message and the errors', () => {
    const doc = { ...fixtureDoc('guitar-basic'), masterBars: [] } as MhdDocument;
    const written = mhdDownload(doc, 'export');
    expect(written.ok).toBe(false);
    if (written.ok) return;
    expect(written.title).toBe('The MusicHub file could not be written.');
    expect(written.reasons[0]).toBe(
      'The document is not a valid MusicHub document and cannot be saved.',
    );
    expect(written.reasons.length).toBeGreaterThan(1);
    expect(written.reasons.length).toBeLessThanOrEqual(6);
  });

  it('refuses a document above 50 MB', () => {
    const doc = fixtureDoc('guitar-basic');
    doc.extensions = { 'acme.big': 'x'.repeat(MHD_MAX_FILE_BYTES) };
    expect(mhdDownload(doc, 'export')).toEqual({
      ok: false,
      title: 'The MusicHub file could not be written.',
      reasons: ['The document is larger than 50 MB and cannot be saved.'],
    });
  }, 60_000);

  it('says what each download did', () => {
    expect(mhdDownloadTitle('export', 'Song.mhd.json')).toBe('Downloaded Song.mhd.json.');
    expect(mhdDownloadTitle('copy', 'Song (copy).mhd.json')).toBe(
      'Downloaded a copy as Song (copy).mhd.json.',
    );
    expect(mhdDownloadNote('export')).toContain('keeps this score’s document id');
    expect(mhdDownloadNote('copy')).toContain('new document id');
    expect(mhdDownloadNote('copy')).toContain('open score is unchanged');
    for (const kind of ['export', 'copy'] as const) {
      expect(mhdDownloadNote(kind)).toContain('not uploaded or saved anywhere else');
    }
  });
});

describe('MusicHub file names', () => {
  it('uses the canonical .mhd.json extension and the title', () => {
    expect(exportFileName('Guitar and piano', 'x.musicxml', 'mhd')).toBe(
      'Guitar and piano.mhd.json',
    );
    expect(exportFileName('AC/DC: "Live"', null, 'mhd')).toBe('AC-DC- -Live-.mhd.json');
    expect(exportFileName('x'.repeat(300), null, 'mhd')).toBe(`${'x'.repeat(100)}.mhd.json`);
  });

  it('adds " (copy)" for a copy, after the length limit', () => {
    expect(exportFileName('Song', null, 'mhd', ' (copy)')).toBe('Song (copy).mhd.json');
    expect(exportFileName('x'.repeat(300), null, 'mhd', ' (copy)')).toBe(
      `${'x'.repeat(100)} (copy).mhd.json`,
    );
  });

  it('strips .mhd.json as one extension from an opened file name used as the fallback', () => {
    expect(exportFileName(undefined, 'my.song.mhd.json', 'mhd')).toBe('my.song.mhd.json');
    expect(exportFileName(undefined, 'Song.MHD.JSON', 'gp')).toBe('Song.gp');
    expect(exportFileName(undefined, 'song.mhd', 'mhd')).toBe('song.mhd.json');
    expect(exportFileName(undefined, 'data.json', 'atex')).toBe('data.atex');
    expect(exportFileName(undefined, null, 'mhd')).toBe('score.mhd.json');
  });
});
