// Round trips and determinism of the MHD writer and reader (MUSIC_ENGINE.md §3.4b): the canonical
// fixtures (committed canonical goldens), all 16 templates, seeded generated documents, and one
// check per owner decision M1–M16 that the file layer can observe.
import { describe, expect, it } from 'vitest';
import type { MhdDocument, Staff } from '../schema/document.js';
import {
  FIXTURE_DOCUMENTS,
  TEMPLATE_IDS,
  allIds,
  fixture,
  generatedDocuments,
  random,
  shuffleKeys,
  templateDocument,
} from '../test-support/file-cases.js';
import { ISSUE_CODES } from '../validate/issues.js';
import { validateDocument } from '../validate/validate-document.js';
import {
  MHD_FILE_EXTENSION,
  MHD_FILE_EXTENSIONS,
  MHD_MAX_FILE_BYTES,
  MHD_MEDIA_TYPE,
  hasMhdFileExtension,
  isMhdContentCandidate,
} from './format.js';
import { parseDocument, type ParseResult } from './parse.js';
import { serializeDocument, type SerializeResult } from './serialize.js';
import { encodeUtf8 } from './utf8.js';

const write = (doc: unknown): string => {
  const result: SerializeResult = serializeDocument(doc as MhdDocument);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.text;
};
const read = (input: string | Uint8Array): MhdDocument => {
  const result: ParseResult = parseDocument(input);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.document;
};
const errorCodes = (doc: unknown) => {
  const result = serializeDocument(doc as MhdDocument);
  return result.ok ? [] : (result.error.issues ?? []).map((issue) => issue.code);
};

/** Both directions: read(write(doc)) equals the validated doc; write(read(text)) equals text. */
function expectRoundTrip(doc: unknown): string {
  const text = write(doc);
  const back = read(text);
  expect(back).toEqual(validateDocument(doc).document);
  expect(write(back)).toBe(text);
  expect(write(read(encodeUtf8(text) as Uint8Array))).toBe(text);
  return text;
}

describe.each(Object.keys(FIXTURE_DOCUMENTS))('fixture %s', (name) => {
  it('matches its committed canonical file and round-trips byte for byte', async () => {
    const text = expectRoundTrip(fixture(name));
    await expect(text).toMatchFileSnapshot(`../../fixtures/v1/canonical/${name}.mhd.json`);
  });

  it('keeps the content of the Prettier-formatted fixture (only the bytes differ)', () => {
    const doc = fixture(name);
    expect(read(write(doc))).toEqual(doc);
  });
});

describe.each(TEMPLATE_IDS)('template %s', (id) => {
  it('round-trips and is deterministic', () => {
    const text = expectRoundTrip(templateDocument(id));
    expect(write(templateDocument(id))).toBe(text);
    expect(allIds(read(text))).toEqual(allIds(templateDocument(id)));
  });
});

describe('generated documents (seeded: extensions, velocities, Unicode text)', () => {
  const cases = generatedDocuments(120);

  it.each(cases.map((doc, index) => [index, doc] as const))('case %i round-trips', (_i, doc) => {
    const text = expectRoundTrip(doc);
    // Extensions, velocities and ids survive.
    const back = read(text);
    expect(back.extensions).toEqual(doc.extensions);
    expect(allIds(back)).toEqual(allIds(doc));
    // Any key insertion order gives the same bytes.
    expect(write(shuffleKeys(doc, random(text.length)))).toBe(text);
  });

  it('is reproducible: the same seed gives the same texts', () => {
    const again = generatedDocuments(120).map(write);
    expect(again).toEqual(cases.map(write));
  });
});

describe('owner decisions M1–M16 at the file layer', () => {
  it('M1: writes .mhd.json; reads .mhd.json, .mhd and .json by content; application/json', () => {
    expect(MHD_FILE_EXTENSION).toBe('.mhd.json');
    expect(MHD_FILE_EXTENSIONS).toEqual(['.mhd.json', '.mhd', '.json']);
    expect(MHD_MEDIA_TYPE).toBe('application/json');
    expect(['Song.mhd.json', 'SONG.MHD', 'a.json'].map(hasMhdFileExtension)).toEqual([
      true,
      true,
      true,
    ]);
    expect(['song.gp', 'song.mhd.json.gz', 'song.xml', 'mhd'].map(hasMhdFileExtension)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('M1: content decides, not the name or type: the routing pre-check and the reader', () => {
    const text = write(fixture('guitar-basic'));
    expect(isMhdContentCandidate(text)).toBe(true);
    expect(isMhdContentCandidate(encodeUtf8(`\ufeff \n\t${text}`) as Uint8Array)).toBe(true);
    expect(isMhdContentCandidate(`\ufeff\r\n${text}`)).toBe(true);
    // Foreign formats go to the importer, whatever their name: GP7 (ZIP), GP3–5, MusicXML, alphaTex.
    for (const other of [
      Uint8Array.from([0x50, 0x4b, 0x03, 0x04]),
      Uint8Array.from([0x18, 0x46, 0x49, 0x43, 0x48, 0x54]),
      encodeUtf8('<?xml version="1.0"?>') as Uint8Array,
      '\\title "x" . :4 0.6 |',
      '[{"format":"musichub"}]',
      '\u00a0{}', // NBSP is not JSON whitespace
      '',
    ]) {
      expect(isMhdContentCandidate(other)).toBe(false);
    }
    // Any JSON object is a candidate; the reader then decides.
    expect(isMhdContentCandidate('{"format":"other"}')).toBe(true);
    const other = parseDocument('{"format":"other"}');
    expect(other.ok || other.error.code).toBe('not-an-mhd-document');
  });

  it('M2: canonical text has no BOM, is compact and ends with one newline', () => {
    const text = write(fixture('band-repeats'));
    expect(text.startsWith('{"format":"musichub","schemaVersion":1,"id":')).toBe(true);
    expect(text).toBe(`${JSON.stringify(JSON.parse(text))}\n`);
  });

  it('M2: only a document that validates without errors has a canonical form', () => {
    const doc = fixture('guitar-basic');
    const beat = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0];
    if (!beat) throw new Error('fixture changed');
    beat.rest = !beat.rest;
    expect(errorCodes(doc).length).toBeGreaterThan(0);
  });

  it('M3: refuses lone surrogates and blank titles; keeps text unnormalised', () => {
    const lone = fixture('guitar-basic');
    lone.meta.artist = '\udc00';
    expect(errorCodes(lone)).toContain(ISSUE_CODES.textNotWellFormed);
    const blank = fixture('guitar-basic');
    const track = blank.tracks[0];
    if (!track) throw new Error('fixture changed');
    track.name = '\t';
    expect(errorCodes(blank)).toContain(ISSUE_CODES.textBlank);
    const nfd = fixture('guitar-basic');
    nfd.meta.title = 'Cafe\u0301';
    expect(read(write(nfd)).meta.title).toBe('Cafe\u0301');
  });

  it('M4: a spelling that does not spell its pitch is neither written nor read', () => {
    const doc = fixture('notation-semantics');
    const note = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats.find((b) => !b.rest)?.notes[0];
    if (!note?.spelling) throw new Error('fixture changed');
    note.spelling = { ...note.spelling, step: note.spelling.step === 'C' ? 'D' : 'C' };
    expect(errorCodes(doc)).toContain(ISSUE_CODES.spellingPitchMismatch);
    const result = parseDocument(JSON.stringify(doc));
    expect(result.ok || result.error.code).toBe('invalid-document');
  });

  it('M5: repeating the current clef is valid and round-trips (stateful values)', () => {
    const doc = fixture('piano-grand-staff');
    const staff = doc.tracks[0]?.staves[0];
    const clef = staff?.bars[0]?.clef ?? 'G2';
    const second = staff?.bars[1];
    if (!second) throw new Error('fixture changed');
    second.clef = clef;
    expect(read(write(doc)).tracks[0]?.staves[0]?.bars[1]?.clef).toBe(clef);
  });

  it('M6: a staff with every display option off round-trips; a stringed percussion staff is refused', () => {
    const off = fixture('piano-grand-staff');
    const staff = off.tracks[0]?.staves[0] as Staff;
    staff.display = { standard: false, tab: false, slash: false, numbered: false };
    expect(read(write(off)).tracks[0]?.staves[0]?.display).toEqual(staff.display);
    const drums = fixture('band-repeats');
    const drumStaff = drums.tracks.find((t) => t.instrument.percussion)?.staves[0];
    if (!drumStaff) throw new Error('fixture changed');
    drumStaff.stringed = { tuning: [64, 59, 55, 50, 45, 40], capo: 0, fretCount: 24 };
    expect(errorCodes(drums)).toContain(ISSUE_CODES.percussionStaffStringed);
  });

  it('M7, M14: string numbers and every array keep their order', () => {
    const doc = fixture('band-repeats');
    doc.tracks.reverse();
    const back = read(write(doc));
    expect(back.tracks.map((t) => t.id)).toEqual(doc.tracks.map((t) => t.id));
    expect(back.tracks.map((t) => t.staves[0]?.stringed?.tuning)).toEqual(
      doc.tracks.map((t) => t.staves[0]?.stringed?.tuning),
    );
  });

  it('M8: the ending bar that opens the next repeat is refused', () => {
    const doc = fixture('band-repeats');
    const ending = doc.masterBars.find((b) => b.alternateEndings && !b.repeatEnd);
    if (!ending) throw new Error('fixture changed');
    ending.repeatStart = true;
    expect(errorCodes(doc)).toContain(ISSUE_CODES.alternateEndingOpensRepeat);
  });

  it('M9: authored velocities survive exactly', () => {
    const [doc] = generatedDocuments(1, 99);
    const velocities = (d: MhdDocument) =>
      d.tracks.flatMap((t) =>
        t.staves.flatMap((s) =>
          s.bars.flatMap((b) =>
            b.voices.flatMap((v) => v.beats.flatMap((x) => x.notes.map((n) => n.velocity))),
          ),
        ),
      );
    if (!doc) throw new Error('no case');
    expect(velocities(read(write(doc)))).toEqual(velocities(doc));
  });

  it('M10: opening keeps the document id and every element id', () => {
    for (const name of Object.keys(FIXTURE_DOCUMENTS)) {
      const doc = fixture(name);
      const back = read(write(doc));
      expect(back.id).toBe(doc.id);
      expect(allIds(back)).toEqual(allIds(doc));
    }
  });

  it('M12: extensions survive; musichub.* is reserved', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = { 'acme.state': { b: [1, 2], a: { z: null } } } as MhdDocument['extensions'];
    expect(read(write(doc)).extensions).toEqual(doc.extensions);
    doc.extensions = { 'musichub.state': 1 };
    expect(errorCodes(doc)).toContain(ISSUE_CODES.extensionNamespaceReserved);
  });

  it('M13: the limit is 50 MB of UTF-8 (50 000 000 bytes)', () => {
    expect(MHD_MAX_FILE_BYTES).toBe(50_000_000);
  });

  it('M15: a degenerate tuplet is refused', () => {
    const doc = fixture('guitar-basic');
    const beat = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0];
    if (!beat) throw new Error('fixture changed');
    beat.duration = { ...beat.duration, tuplet: { actual: 3, normal: 3 } };
    expect(errorCodes(doc)).toContain(ISSUE_CODES.tupletDegenerate);
  });

  it('M16: a newer schema version is not downgraded (update prompt); v1 runs no migration step', () => {
    const newer = parseDocument(JSON.stringify({ ...fixture('guitar-basic'), schemaVersion: 3 }));
    expect(newer.ok || newer.error).toMatchObject({
      code: 'unsupported-schema-version',
      schemaVersion: 3,
    });
    const v1 = parseDocument(write(fixture('guitar-basic')));
    expect(v1.ok && [v1.fromVersion, v1.appliedSteps]).toEqual([1, []]);
  });
});
