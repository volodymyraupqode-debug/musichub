// Exact goldens of the Render Score (ADR-0002 A1, A27): the complete serialized alphaTab model
// with generated alphaTab ids removed, the conversion diagnostics and the validation issues, for
// the synthetic documents, the four MHD v1 fixtures and the 14 imported MusicXML fixtures.
// Regenerate deliberately with `UPDATE_GOLDEN=1 pnpm vitest run src/render/fixtures.test.ts`,
// format with Prettier and review the diff; the test never rewrites them otherwise.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializeScore } from '../test-support/alphatab-json.js';
import { RENDER_EXPECTED_DIR, RENDER_INPUTS } from '../test-support/render-inputs.js';
import { toAlphaTab } from './to-alphatab.js';

const UPDATE = process.env['UPDATE_GOLDEN'] === '1';

function golden(load: () => unknown) {
  const result = toAlphaTab(load());
  if (!result.ok) return { ok: false, diagnostics: result.diagnostics, issues: result.issues };
  return {
    ok: true,
    diagnostics: result.diagnostics,
    issues: result.issues,
    score: serializeScore(result.score),
  };
}

describe.each(RENDER_INPUTS)('Render Score golden: $name', ({ name, load }) => {
  const actual = golden(load);
  const file = path.join(RENDER_EXPECTED_DIR, `${name}.json`);
  if (UPDATE) {
    mkdirSync(RENDER_EXPECTED_DIR, { recursive: true });
    writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
  }

  it('converts', () => {
    expect(actual.ok).toBe(true);
  });

  it('matches the committed golden exactly (Score, diagnostics, issues)', () => {
    const expected: unknown = JSON.parse(readFileSync(file, 'utf8'));
    expect(JSON.parse(JSON.stringify(actual))).toEqual(expected);
  });

  it('is deterministic: a second conversion gives the same model and diagnostics', () => {
    expect(JSON.stringify(golden(load))).toBe(JSON.stringify(actual));
  });
});

describe('Render Score golden folder', () => {
  it('holds one golden per input and nothing else', () => {
    expect(readdirSync(RENDER_EXPECTED_DIR).sort()).toEqual(
      RENDER_INPUTS.map(({ name }) => `${name}.json`).sort(),
    );
  });

  it('covers the 10 synthetic documents, the 4 MHD fixtures and the 14 MusicXML fixtures', () => {
    const kinds = RENDER_INPUTS.map(({ kind }) => kind);
    expect(kinds.filter((kind) => kind === 'synthetic')).toHaveLength(10);
    expect(kinds.filter((kind) => kind === 'mhd')).toHaveLength(4);
    expect(kinds.filter((kind) => kind === 'musicxml')).toHaveLength(14);
  });
});
