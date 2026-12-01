// Test support: the inputs of the Render Score golden and property tests: the hand-written
// synthetic documents, the four canonical MHD v1 fixtures of music-model and the 14 S4 MusicXML
// fixtures imported with the production importer. Not part of the build.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { MhdDocument } from '@musichub/music-model';
import { importScore } from '../import/index.js';
import { DOCUMENT_ID, FIXTURES, fixtureBytes, fixtureName, sequentialIds } from './fixtures.js';
import { RENDER_SYNTHETIC } from './render-synthetic.js';

export const MHD_FIXTURE_DIR = path.resolve(
  import.meta.dirname,
  '../../../music-model/fixtures/v1',
);
export const RENDER_EXPECTED_DIR = path.resolve(
  import.meta.dirname,
  '../../fixtures/render/expected',
);

export const MHD_FIXTURES = [
  'band-repeats',
  'guitar-basic',
  'notation-semantics',
  'piano-grand-staff',
] as const;

export type RenderInput = {
  name: string;
  kind: 'synthetic' | 'mhd' | 'musicxml';
  load: () => MhdDocument;
};

function importedDocument(file: string): MhdDocument {
  const result = importScore(fixtureBytes(file), {
    documentId: DOCUMENT_ID,
    generateId: sequentialIds('IM'),
  });
  if (!result.ok) throw new Error(`${file} does not import: ${JSON.stringify(result.diagnostics)}`);
  return result.document;
}

export const RENDER_INPUTS: readonly RenderInput[] = [
  ...Object.entries(RENDER_SYNTHETIC).map(([name, load]): RenderInput => ({
    name: `synthetic-${name}`,
    kind: 'synthetic',
    load,
  })),
  ...MHD_FIXTURES.map((name): RenderInput => ({
    name: `mhd-${name}`,
    kind: 'mhd',
    load: () =>
      JSON.parse(
        readFileSync(path.join(MHD_FIXTURE_DIR, `${name}.mhd.json`), 'utf8'),
      ) as MhdDocument,
  })),
  ...FIXTURES.map((file): RenderInput => ({
    name: `musicxml-${fixtureName(file)}`,
    kind: 'musicxml',
    load: () => importedDocument(file),
  })),
];
