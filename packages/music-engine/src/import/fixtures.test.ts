// The 14 S4 MusicXML fixtures (A26 K12): provenance, exact golden outputs, determinism.
// Regenerate the goldens deliberately with `UPDATE_GOLDEN=1 pnpm vitest run src/import/fixtures.test.ts`
// and review the diff; the test never rewrites them otherwise.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { validateDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_ID,
  EXPECTED_DIR,
  FIXTURES,
  FIXTURE_DIR,
  MUSICXML_DIR,
  fixtureBytes,
  fixtureName,
  sequentialIds,
} from '../test-support/fixtures.js';
import { stripIds } from '../test-support/strip-ids.js';
import { importScore } from './index.js';

const UPDATE = process.env['UPDATE_GOLDEN'] === '1';

function importFixture(file: string, prefix = 'IM') {
  return importScore(fixtureBytes(file), {
    documentId: DOCUMENT_ID,
    generateId: sequentialIds(prefix),
  });
}

describe('fixture provenance (SOURCES.md)', () => {
  const sources = readFileSync(path.join(FIXTURE_DIR, 'SOURCES.md'), 'utf8');
  const rows = [...sources.matchAll(/\| `musicxml\/([^`]+)` \| `([0-9a-f]{64})` \|/g)];

  it('lists exactly the 14 fixture files, and nothing else is in the folder', () => {
    expect(rows.map(([, file]) => file).sort()).toEqual([...FIXTURES].sort());
    expect(readdirSync(MUSICXML_DIR).sort()).toEqual([...FIXTURES].sort());
  });

  it.each(rows.map(([, file, hash]) => [file as string, hash as string]))(
    '%s matches its recorded SHA-256',
    (file, hash) => {
      const actual = createHash('sha256')
        .update(readFileSync(path.join(MUSICXML_DIR, file)))
        .digest('hex');
      expect(actual).toBe(hash);
    },
  );

  it('keeps the provenance and licence statements', () => {
    expect(sources).toContain('MusicHub project (own work)');
    expect(sources).toContain('synthetic test content, not real-world third-party scores');
  });
});

describe.each(FIXTURES)('golden import of %s', (file) => {
  const result = importFixture(file);
  const goldenPath = path.join(EXPECTED_DIR, `${fixtureName(file)}.json`);
  if (UPDATE) {
    mkdirSync(EXPECTED_DIR, { recursive: true });
    writeFileSync(goldenPath, `${JSON.stringify(result, null, 2)}\n`);
  }

  it('imports a valid MHD v1 document without validation issues', () => {
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.issues).toEqual([]);
    expect(validateDocument(result.document)).toMatchObject({ valid: true, issues: [] });
  });

  it('matches the committed golden output exactly (document, diagnostics, issues)', () => {
    const golden: unknown = JSON.parse(readFileSync(goldenPath, 'utf8'));
    expect(JSON.parse(JSON.stringify(result))).toEqual(golden);
  });

  it('is deterministic for the same id sequence and independent of the ids otherwise', () => {
    expect(JSON.stringify(importFixture(file))).toBe(JSON.stringify(result));
    const other = importFixture(file, 'XY');
    expect(stripIds(other)).toEqual(stripIds(result));
  });

  it('does not change the input bytes', () => {
    const bytes = fixtureBytes(file);
    const copy = bytes.slice();
    importScore(bytes, { documentId: DOCUMENT_ID, generateId: sequentialIds() });
    expect(bytes).toEqual(copy);
  });
});

describe('golden folder', () => {
  it('holds one golden per fixture and nothing else', () => {
    expect(readdirSync(EXPECTED_DIR).sort()).toEqual(
      FIXTURES.map((f) => `${fixtureName(f)}.json`).sort(),
    );
  });

  it('compressed .mxl and its uncompressed source give the same document', () => {
    const plain = importFixture('mx01-notes-rests.musicxml');
    const compressed = importFixture('mx14-compressed.mxl');
    expect(stripIds(compressed)).toEqual(stripIds(plain));
  });
});
