// Committed MIDI export fixtures (ADR-0002 A50–A55): `.mid` files written by the production
// `exportMidi`, with their diagnostics (`<name>.json`) and their intended events
// (`<name>.expected.json`, from the export projection) for the independent reader check and for
// owner checks in other applications (fixtures/export/midi/README.md). The test proves the files
// are this code's output: a fresh export must equal each committed file byte for byte.
// Regenerate deliberately with `UPDATE_GOLDEN=1 pnpm vitest run src/export/midi-fixtures.test.ts`,
// format the JSON with Prettier and review the diff; the test never rewrites them otherwise.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { bandDocument } from '../test-support/export-synthetic.js';
import { expectedMidi } from '../test-support/midi-expected.js';
import {
  midiFeatureDocument,
  midiGuitarDocument,
  midiManyTracksDocument,
} from '../test-support/midi-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { exportMidi } from './midi.js';
import { projectMidi } from './midi-projection.js';

const UPDATE = process.env['UPDATE_GOLDEN'] === '1';
export const MIDI_FIXTURE_DIR = path.resolve(import.meta.dirname, '../../fixtures/export/midi');

const fromRenderInputs = (name: string) => () => {
  const input = RENDER_INPUTS.find((entry) => entry.name === name);
  if (!input) throw new Error(`no Render Score input ${name}`);
  return input.load();
};

/** The fixtures: what each one is for is listed in fixtures/export/midi/README.md. */
const FIXTURES: readonly { name: string; load: () => unknown }[] = [
  { name: 'midi-guitar', load: midiGuitarDocument },
  { name: 'midi-features', load: midiFeatureDocument },
  { name: 'many-tracks-17', load: () => midiManyTracksDocument(17, [0, 1]) },
  { name: 'export-band', load: bandDocument },
  { name: 'mhd-guitar-basic', load: fromRenderInputs('mhd-guitar-basic') },
  { name: 'mhd-band-repeats', load: fromRenderInputs('mhd-band-repeats') },
  { name: 'mhd-piano-grand-staff', load: fromRenderInputs('mhd-piano-grand-staff') },
  { name: 'mhd-notation-semantics', load: fromRenderInputs('mhd-notation-semantics') },
  { name: 'synthetic-transposing', load: fromRenderInputs('synthetic-transposing') },
  { name: 'synthetic-dynamics', load: fromRenderInputs('synthetic-dynamics') },
  { name: 'synthetic-percussion', load: fromRenderInputs('synthetic-percussion') },
  { name: 'synthetic-finished', load: fromRenderInputs('synthetic-finished') },
  { name: 'musicxml-mx03-ties-tuplets', load: fromRenderInputs('musicxml-mx03-ties-tuplets') },
  { name: 'musicxml-mx10-grace-notes', load: fromRenderInputs('musicxml-mx10-grace-notes') },
  // Failures: no file, the diagnostics and issues only.
  { name: 'invalid-document', load: () => ({ format: 'musichub', schemaVersion: 1 }) },
  {
    name: 'channel-exhaustion',
    load: () =>
      midiManyTracksDocument(
        17,
        Array.from({ length: 17 }, (_, i) => i),
      ),
  },
];

describe.each(FIXTURES)('MIDI export fixture: $name', ({ name, load }) => {
  const input = load();
  const result = exportMidi(input);
  const mid = path.join(MIDI_FIXTURE_DIR, `${name}.mid`);
  const json = path.join(MIDI_FIXTURE_DIR, `${name}.json`);
  const events = path.join(MIDI_FIXTURE_DIR, `${name}.expected.json`);
  const summary = {
    ok: result.ok,
    diagnostics: result.diagnostics,
    issues: result.issues,
    ...(result.ok ? { bytes: result.bytes.length } : {}),
  };
  const projection = result.ok ? projectMidi(input as MhdDocument) : undefined;
  const expected = projection?.ok ? expectedMidi(projection.file) : undefined;
  if (UPDATE) {
    mkdirSync(MIDI_FIXTURE_DIR, { recursive: true });
    writeFileSync(json, `${JSON.stringify(summary, null, 2)}\n`);
    if (result.ok) {
      writeFileSync(mid, result.bytes);
      writeFileSync(events, `${JSON.stringify(expected, null, 2)}\n`);
    } else {
      rmSync(mid, { force: true });
      rmSync(events, { force: true });
    }
  }

  it('matches the committed diagnostics and issues exactly', () => {
    expect(JSON.parse(JSON.stringify(summary))).toEqual(JSON.parse(readFileSync(json, 'utf8')));
  });

  it(result.ok ? 'equals the committed .mid file byte for byte' : 'has no .mid file', () => {
    if (!result.ok) {
      expect(existsSync(mid)).toBe(false);
      expect(existsSync(events)).toBe(false);
      return;
    }
    expect(new Uint8Array(readFileSync(mid))).toEqual(result.bytes);
    expect(JSON.parse(JSON.stringify(expected))).toEqual(JSON.parse(readFileSync(events, 'utf8')));
  });
});
