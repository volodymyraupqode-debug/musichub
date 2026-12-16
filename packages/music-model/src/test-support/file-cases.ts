// Test-only inputs for the MHD writer and reader (excluded from the build): the canonical fixtures,
// every template, and seeded generated variants with extension data, velocities and Unicode text.
import band from '../../fixtures/v1/band-repeats.mhd.json' with { type: 'json' };
import guitar from '../../fixtures/v1/guitar-basic.mhd.json' with { type: 'json' };
import notation from '../../fixtures/v1/notation-semantics.mhd.json' with { type: 'json' };
import piano from '../../fixtures/v1/piano-grand-staff.mhd.json' with { type: 'json' };
import type { MhdDocument } from '../schema/document.js';
import { COMPOSITION_TEMPLATES } from '../templates/catalog.js';
import { createDocumentFromTemplate } from '../templates/create.js';

export const FIXTURE_DOCUMENTS: Readonly<Record<string, unknown>> = {
  'band-repeats': band,
  'guitar-basic': guitar,
  'notation-semantics': notation,
  'piano-grand-staff': piano,
};

/** A fresh deep copy of a fixture, typed (fixtures validate with zero issues). */
export const fixture = (name: keyof typeof FIXTURE_DOCUMENTS & string): MhdDocument =>
  JSON.parse(JSON.stringify(FIXTURE_DOCUMENTS[name])) as MhdDocument;

/** Deterministic ids for template documents. */
function sequence(prefix: string): () => string {
  let n = 0;
  return () => `${prefix}${String(++n).padStart(12 - prefix.length, '0')}`;
}

export function templateDocument(id: string): MhdDocument {
  const created = createDocumentFromTemplate(id, {
    documentId: '0195f2a4-7c3e-7a10-9b2d-00000000ffff',
    generateId: sequence('TP'),
  });
  if (!created.ok) throw new Error(`template ${id}: ${created.error.code}`);
  return created.document;
}

export const TEMPLATE_IDS = COMPOSITION_TEMPLATES.map((template) => template.id);

/** mulberry32: a small seeded PRNG, so generated cases are reproducible. */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rand: () => number, items: readonly T[]): T =>
  items[Math.floor(rand() * items.length)] as T;

/** Strings covering escapes, controls, non-ASCII, astral characters, U+2028 and both NFC forms. */
const TEXTS = [
  '',
  'plain',
  'quote " and \\ backslash',
  'tab\tnew\nline\r',
  '\u0000\u0001\u001f\u007f',
  'é (NFC)',
  'e\u0301 (NFD)',
  '♯♭𝄞🎸',
  'line\u2028separator\u2029',
  '日本語の歌詞',
  '\ufeffleading BOM character',
];
const KEYS = [
  'a',
  'b',
  'Z',
  '1',
  '10',
  '2',
  '__proto__',
  'é',
  '𝄞',
  'key with space',
  '',
  'constructor',
];
// Every number is a valid extension value: finite, and an integer only within ±(2^53 − 1) (S-5).
const NUMBERS = [
  0,
  1,
  -1,
  0.5,
  -0.25,
  1.5e-300,
  1e-7,
  123456789.125,
  Number.MAX_SAFE_INTEGER,
  -Number.MAX_SAFE_INTEGER,
];

/** Random JSON data for an extension value. */
export function randomJson(rand: () => number, depth = 0): unknown {
  const kind = depth >= 4 ? Math.floor(rand() * 4) : Math.floor(rand() * 6);
  switch (kind) {
    case 0:
      return null;
    case 1:
      return rand() < 0.5;
    case 2:
      return pick(rand, NUMBERS);
    case 3:
      return pick(rand, TEXTS);
    case 4:
      return Array.from({ length: Math.floor(rand() * 4) }, () => randomJson(rand, depth + 1));
    default: {
      const entries: [string, unknown][] = [];
      for (let i = Math.floor(rand() * 5); i > 0; i--) {
        entries.push([pick(rand, KEYS), randomJson(rand, depth + 1)]);
      }
      return Object.fromEntries(entries);
    }
  }
}

/** Random top-level extensions with valid `vendor.name` keys (never `musichub.*`). */
export function randomExtensions(rand: () => number): Record<string, unknown> {
  const names = ['acme.data', 'acme.Z', 'zeta.view-state', 'beta.x_1', 'acme.a.b', 'org-x.Name'];
  const entries: [string, unknown][] = [];
  for (let i = 1 + Math.floor(rand() * 4); i > 0; i--) {
    entries.push([pick(rand, names), randomJson(rand)]);
  }
  return Object.fromEntries(entries);
}

/** Recreates every object with its keys inserted in a random order (array order unchanged). */
export function shuffleKeys(value: unknown, rand: () => number): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => shuffleKeys(item, rand));
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value);
    for (let i = entries.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [entries[i], entries[j]] = [entries[j] as [string, unknown], entries[i] as [string, unknown]];
    }
    return Object.fromEntries(entries.map(([key, item]) => [key, shuffleKeys(item, rand)]));
  }
  return value;
}

/** Gives every note a random authored velocity (1–127), returning the document changed in place. */
export function withVelocities(document: MhdDocument, rand: () => number): MhdDocument {
  for (const track of document.tracks) {
    for (const staff of track.staves) {
      for (const bar of staff.bars) {
        for (const voice of bar.voices) {
          for (const beat of voice.beats) {
            for (const note of beat.notes) note.velocity = 1 + Math.floor(rand() * 127);
          }
        }
      }
    }
  }
  return document;
}

/** Every id in a document (document id first), in document order. */
export function allIds(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) for (const item of value) allIds(item, out);
  else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'extensions') continue;
      if (key === 'id' && typeof item === 'string') out.push(item);
      else allIds(item, out);
    }
  }
  return out;
}

/** The seeded generated cases: a base document with extensions, velocities and Unicode text. */
export function generatedDocuments(count: number, seed = 20261212): MhdDocument[] {
  const rand = random(seed);
  const bases = [
    ...Object.keys(FIXTURE_DOCUMENTS).map((name) => () => fixture(name)),
    ...TEMPLATE_IDS.map((id) => () => templateDocument(id)),
  ];
  return Array.from({ length: count }, () => {
    const document = withVelocities(pick(rand, bases)(), rand);
    document.extensions = randomExtensions(rand) as MhdDocument['extensions'];
    const text = pick(
      rand,
      TEXTS.filter((t) => /\S/.test(t)),
    );
    document.meta = { ...document.meta, title: text.slice(0, 200) };
    if (rand() < 0.5)
      document.meta.notes = pick(
        rand,
        TEXTS.filter((t) => t !== ''),
      );
    return document;
  });
}
