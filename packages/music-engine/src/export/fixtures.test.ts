// Committed GP7 export fixtures (ADR-0002 A44–A48, owner decision D8): `.gp` files written by the
// production `exportGp7`, with their diagnostics, for owner checks in Guitar Pro 7/8 or another
// application (fixtures/export/gp7/README.md). The test proves they are this code's output: a
// fresh export must equal each committed file byte for byte.
// Regenerate deliberately with `UPDATE_GOLDEN=1 pnpm vitest run src/export/fixtures.test.ts`,
// format the JSON with Prettier and review the diff; the test never rewrites them otherwise.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import {
  bandDocument,
  gp7FeatureDocument,
  gp7VariantsDocument,
  guitarEndingsDocument,
  manyGuitarsDocument,
  percussionKitDocument,
  staffTranspositionDocument,
  unstrungDocument,
} from '../test-support/export-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { exportGp7 } from './gp7.js';

const UPDATE = process.env['UPDATE_GOLDEN'] === '1';
export const GP7_FIXTURE_DIR = path.resolve(import.meta.dirname, '../../fixtures/export/gp7');

const fromRenderInputs = (name: string) => () => {
  const input = RENDER_INPUTS.find((entry) => entry.name === name);
  if (!input) throw new Error(`no Render Score input ${name}`);
  return input.load();
};

/** The fixtures: what each one is for is listed in fixtures/export/gp7/README.md. */
const FIXTURES: readonly { name: string; load: () => MhdDocument }[] = [
  { name: 'band', load: bandDocument },
  { name: 'many-guitars-16', load: () => manyGuitarsDocument(16, [25, 26]) },
  { name: 'guitar-endings-31', load: () => guitarEndingsDocument(31) },
  { name: 'gp7-features', load: gp7FeatureDocument },
  { name: 'gp7-variants', load: gp7VariantsDocument },
  { name: 'staff-transposition', load: staffTranspositionDocument },
  { name: 'percussion-kit', load: () => percussionKitDocument() },
  { name: 'mhd-guitar-basic', load: fromRenderInputs('mhd-guitar-basic') },
  { name: 'mhd-band-repeats', load: fromRenderInputs('mhd-band-repeats') },
  { name: 'mhd-notation-semantics', load: fromRenderInputs('mhd-notation-semantics') },
  { name: 'synthetic-finished', load: fromRenderInputs('synthetic-finished') },
  { name: 'synthetic-percussion', load: fromRenderInputs('synthetic-percussion') },
  { name: 'synthetic-fingering', load: fromRenderInputs('synthetic-fingering') },
  { name: 'musicxml-mx08-guitar-tab', load: fromRenderInputs('musicxml-mx08-guitar-tab') },
  { name: 'musicxml-mx11-percussion', load: fromRenderInputs('musicxml-mx11-percussion') },
  // Failures: no file, the diagnostics only.
  { name: 'mhd-piano-grand-staff', load: fromRenderInputs('mhd-piano-grand-staff') },
  { name: 'unstrung', load: unstrungDocument },
  { name: 'guitar-endings-32', load: () => guitarEndingsDocument(32) },
];

describe.each(FIXTURES)('GP7 export fixture: $name', ({ name, load }) => {
  const result = exportGp7(load());
  const gp = path.join(GP7_FIXTURE_DIR, `${name}.gp`);
  const json = path.join(GP7_FIXTURE_DIR, `${name}.json`);
  const summary = {
    ok: result.ok,
    diagnostics: result.diagnostics,
    issues: result.issues,
    ...(result.ok ? { bytes: result.bytes.length } : {}),
  };
  if (UPDATE) {
    mkdirSync(GP7_FIXTURE_DIR, { recursive: true });
    writeFileSync(json, `${JSON.stringify(summary, null, 2)}\n`);
    if (result.ok) writeFileSync(gp, result.bytes);
    else rmSync(gp, { force: true });
  }

  it('matches the committed diagnostics and issues exactly', () => {
    expect(JSON.parse(JSON.stringify(summary))).toEqual(JSON.parse(readFileSync(json, 'utf8')));
  });

  it(result.ok ? 'equals the committed .gp file byte for byte' : 'has no .gp file', () => {
    if (!result.ok) {
      expect(existsSync(gp)).toBe(false);
      return;
    }
    expect(new Uint8Array(readFileSync(gp))).toEqual(result.bytes);
  });
});
