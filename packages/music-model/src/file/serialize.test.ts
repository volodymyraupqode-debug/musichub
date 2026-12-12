// The canonical MHD writer (MUSIC_ENGINE.md §3.4b, owner decision M2): exact bytes, key order,
// extension sorting, layout, refusals, size limit and purity.
import { describe, expect, it } from 'vitest';
import type { MhdDocument } from '../schema/document.js';
import { deepFreeze } from '../test-support/builders.js';
import { fixture, random, shuffleKeys } from '../test-support/file-cases.js';
import { ISSUE_CODES } from '../validate/issues.js';
import { MHD_MAX_FILE_BYTES } from './format.js';
import { serializeDocument, type SerializeResult } from './serialize.js';
import { encodeUtf8 } from './utf8.js';

/** A small document written with every object's keys out of schema order. */
function scrambled(): MhdDocument {
  return {
    extensions: { 'acme.z': 'x', 'acme.a': { '2': null, '10': [{ b: 1, a: 2 }], '1': true } },
    tracks: [
      {
        staves: [
          {
            bars: [
              {
                voices: [
                  {
                    beats: [
                      {
                        notes: [{ velocity: 90, fret: 0, string: 1, id: 'NO0000000001' }],
                        rest: false,
                        duration: { dots: 0, value: 1 },
                        id: 'BE0000000001',
                      },
                    ],
                    id: 'VO0000000001',
                  },
                ],
                id: 'BA0000000001',
              },
            ],
            transpositionPitch: -12,
            stringed: { fretCount: 24, capo: 0, tuning: [64, 59, 55, 50, 45, 40] },
            display: { numbered: false, slash: false, tab: true, standard: true },
            id: 'ST0000000001',
          },
        ],
        mixer: { solo: false, mute: false, pan: -0.25, volume: 0.8 },
        instrument: { percussion: false, midiProgram: 25, family: 'guitar' },
        color: 'track.1',
        name: 'Guitar',
        id: 'TR0000000001',
      },
    ],
    masterBars: [
      {
        tempoChanges: [{ bpm: 120, position: [0, 1] }],
        keySignature: { mode: 'major', fifths: 0 },
        timeSignature: { denominator: 4, numerator: 4 },
        id: 'MB0000000001',
      },
    ],
    meta: { artist: 'Test', title: 'Étude ♯1' },
    id: '0195f2a4-7c3e-7a10-9b2d-000000000001',
    schemaVersion: 1,
    format: 'musichub',
  } as MhdDocument;
}

const CANONICAL =
  '{"format":"musichub","schemaVersion":1,"id":"0195f2a4-7c3e-7a10-9b2d-000000000001",' +
  '"meta":{"title":"Étude ♯1","artist":"Test"},' +
  '"masterBars":[{"id":"MB0000000001","timeSignature":{"numerator":4,"denominator":4},' +
  '"keySignature":{"fifths":0,"mode":"major"},"tempoChanges":[{"position":[0,1],"bpm":120}]}],' +
  '"tracks":[{"id":"TR0000000001","name":"Guitar","color":"track.1",' +
  '"instrument":{"family":"guitar","midiProgram":25,"percussion":false},' +
  '"mixer":{"volume":0.8,"pan":-0.25,"mute":false,"solo":false},' +
  '"staves":[{"id":"ST0000000001","display":{"standard":true,"tab":true,"slash":false,"numbered":false},' +
  '"stringed":{"tuning":[64,59,55,50,45,40],"capo":0,"fretCount":24},"transpositionPitch":-12,' +
  '"bars":[{"id":"BA0000000001","voices":[{"id":"VO0000000001","beats":[{"id":"BE0000000001",' +
  '"duration":{"value":1,"dots":0},"rest":false,' +
  '"notes":[{"id":"NO0000000001","string":1,"fret":0,"velocity":90}]}]}]}]}]}],' +
  '"extensions":{"acme.a":{"1":true,"10":[{"a":2,"b":1}],"2":null},"acme.z":"x"}}\n';

function text(result: SerializeResult): string {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.text;
}

describe('serializeDocument: the canonical form (M2)', () => {
  it('writes the exact canonical text: schema key order, sorted extensions, compact, one newline', () => {
    const result = serializeDocument(scrambled());
    expect(result).toEqual({
      ok: true,
      text: CANONICAL,
      byteLength: encodeUtf8(CANONICAL)?.length,
      issues: [],
    });
  });

  it('counts the size in UTF-8 bytes, not UTF-16 code units', () => {
    const result = serializeDocument(scrambled());
    expect(result.ok && result.byteLength).toBe(CANONICAL.length + 3); // É (+1) and ♯ (+2)
  });

  it('writes no byte order mark and ends with exactly one newline', () => {
    const out = text(serializeDocument(fixture('guitar-basic')));
    expect(out.charCodeAt(0)).toBe(0x7b);
    expect(encodeUtf8(out)?.[0]).toBe(0x7b);
    expect(out.endsWith('}\n')).toBe(true);
    expect(out.indexOf('\n')).toBe(out.length - 1);
  });

  it('has no insignificant whitespace and writes values as JSON.stringify does', () => {
    for (const name of [
      'guitar-basic',
      'piano-grand-staff',
      'band-repeats',
      'notation-semantics',
    ]) {
      const out = text(serializeDocument(fixture(name)));
      // No extensions in the fixtures: JSON.stringify of the parsed text keeps its member order.
      expect(`${JSON.stringify(JSON.parse(out))}\n`).toBe(out);
    }
  });

  it('gives the same text whatever the key insertion order', () => {
    const rand = random(7);
    const reference = text(serializeDocument(fixture('notation-semantics')));
    for (let i = 0; i < 20; i++) {
      const shuffled = shuffleKeys(fixture('notation-semantics'), rand) as MhdDocument;
      expect(text(serializeDocument(shuffled))).toBe(reference);
    }
  });

  it('sorts extension keys by UTF-16 code units at every depth and keeps array order', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = {
      'zeta.b': { y: [3, { d: 1, c: [{ f: 0, e: 0 }] }, 1], x: 'é' },
      'acme.u': { '\uff21': 4, '𝄞': 3, é: 2, Z: 1, a: 0 },
      'acme.Z': 2,
    } as MhdDocument['extensions'];
    const out = text(serializeDocument(doc));
    // U+FF21 sorts after U+1D11E (𝄞, surrogates D834 DD1E) in UTF-16 code-unit order.
    expect(out.slice(out.indexOf('"extensions"'))).toBe(
      '"extensions":{"acme.Z":2,"acme.u":{"Z":1,"a":0,"é":2,"𝄞":3,"\uff21":4},' +
        '"zeta.b":{"x":"é","y":[3,{"c":[{"e":0,"f":0}],"d":1},1]}}}\n',
    );
  });

  it('writes own "__proto__" extension keys as data, at any depth', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = JSON.parse(
      '{"acme.p":{"__proto__":{"__proto__":[1]},"a":0}}',
    ) as MhdDocument['extensions'];
    const out = text(serializeDocument(doc));
    expect(out).toContain('"extensions":{"acme.p":{"__proto__":{"__proto__":[1]},"a":0}}');
  });

  it('keeps every MHD array in its order (tracks, notes, bars)', () => {
    const doc = fixture('band-repeats');
    const reversed = fixture('band-repeats');
    reversed.tracks.reverse();
    const a = JSON.parse(text(serializeDocument(doc))) as MhdDocument;
    const b = JSON.parse(text(serializeDocument(reversed))) as MhdDocument;
    expect(b.tracks.map((t) => t.id)).toEqual(a.tracks.map((t) => t.id).reverse());
  });

  it('writes a negative zero as 0 (the shortest JSON form; numerically equal)', () => {
    const doc = fixture('guitar-basic');
    const track = doc.tracks[0];
    if (!track) throw new Error('fixture changed');
    track.mixer.pan = -0;
    expect(text(serializeDocument(doc))).toContain('"pan":0,');
  });

  it('treats a property set to undefined as absent, like JSON.stringify', () => {
    const doc = fixture('guitar-basic');
    const withUndefined = { ...doc, extensions: undefined } as unknown as MhdDocument;
    expect(text(serializeDocument(withUndefined))).toBe(text(serializeDocument(doc)));
  });

  it('keeps authored velocity values exactly (M9)', () => {
    const out = text(serializeDocument(scrambled()));
    expect(out).toContain('"velocity":90');
  });

  it('returns validation warnings with the text', () => {
    const doc = fixture('guitar-basic');
    const voice = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0];
    if (!voice) throw new Error('fixture changed');
    voice.beats = voice.beats.slice(0, 1);
    const result = serializeDocument(doc);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.issues.map((i) => i.code)).toContain(ISSUE_CODES.voiceIncomplete);
    expect(result.issues.every((i) => i.severity === 'warning')).toBe(true);
  });
});

describe('serializeDocument: refusals', () => {
  it.each<[string, (doc: MhdDocument) => unknown, string]>([
    ['an unknown key', (d) => ({ ...d, extra: 1 }), 'schema.unrecognized_keys'],
    ['a missing title', (d) => ({ ...d, meta: {} }), 'schema.invalid_type'],
    [
      'a newer schema version',
      (d) => ({ ...d, schemaVersion: 2 }),
      ISSUE_CODES.unsupportedSchemaVersion,
    ],
    [
      'a non-finite number',
      (d) => ({ ...d, extensions: { 'acme.n': Number.NaN } }),
      'schema.invalid_union',
    ],
    [
      'a reserved extension key',
      (d) => ({ ...d, extensions: { 'musichub.x': 1 } }),
      ISSUE_CODES.extensionNamespaceReserved,
    ],
    [
      'a lone surrogate',
      (d) => ({ ...d, meta: { title: 'a\ud800' } }),
      ISSUE_CODES.textNotWellFormed,
    ],
    ['a blank title', (d) => ({ ...d, meta: { title: ' \u00a0' } }), ISSUE_CODES.textBlank],
  ])('refuses %s as invalid-document with the issues', (_name, change, code) => {
    const result = serializeDocument(change(fixture('guitar-basic')) as MhdDocument);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('invalid-document');
    expect(result.error.message).toBe(
      'The document is not a valid MusicHub document and cannot be saved.',
    );
    expect(result.error.issues?.map((issue) => issue.code)).toContain(code);
    expect(result).not.toHaveProperty('text');
  });

  it.each([null, undefined, 42, 'text', [], {}, { format: 'musichub' }])(
    'refuses %j without throwing',
    (input) => {
      const result = serializeDocument(input as unknown as MhdDocument);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('invalid-document');
    },
  );

  it('refuses a cyclic extension value without throwing', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    const result = serializeDocument({
      ...fixture('guitar-basic'),
      extensions: { 'acme.c': cyclic },
    } as unknown as MhdDocument);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('invalid-document');
  });
});

describe('serializeDocument: the 50 MB limit (M13)', () => {
  /** A valid document whose canonical text is exactly `bytes` long, padded in an extension. */
  function documentOfSize(bytes: number, unit = 'a'): MhdDocument {
    const doc = fixture('guitar-basic');
    doc.extensions = { 'acme.pad': '' };
    const base = text(serializeDocument(doc));
    const unitBytes = encodeUtf8(unit)?.length ?? 1;
    const missing = bytes - (encodeUtf8(base)?.length ?? 0);
    doc.extensions = {
      'acme.pad': unit.repeat(Math.floor(missing / unitBytes)) + 'a'.repeat(missing % unitBytes),
    };
    return doc;
  }

  it('writes a document of exactly MHD_MAX_FILE_BYTES and refuses one byte more', () => {
    const atLimit = serializeDocument(documentOfSize(MHD_MAX_FILE_BYTES, 'é'));
    expect(atLimit.ok && atLimit.byteLength).toBe(MHD_MAX_FILE_BYTES);
    const over = serializeDocument(documentOfSize(MHD_MAX_FILE_BYTES + 1, 'é'));
    expect(over).toEqual({
      ok: false,
      error: {
        code: 'too-large',
        message: 'The document is larger than 50 MB and cannot be saved.',
        byteLength: MHD_MAX_FILE_BYTES + 1,
      },
    });
  }, 60_000);
});

describe('serializeDocument: purity and determinism', () => {
  it('never mutates its input (deep-frozen input, unchanged JSON)', () => {
    const doc = scrambled();
    const before = JSON.stringify(doc);
    deepFreeze(doc);
    expect(text(serializeDocument(doc))).toBe(CANONICAL);
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('gives identical text on every call', () => {
    const doc = fixture('band-repeats');
    const first = text(serializeDocument(doc));
    for (let i = 0; i < 5; i++) expect(text(serializeDocument(doc))).toBe(first);
  });
});
