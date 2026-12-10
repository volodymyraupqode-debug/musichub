// Fixtures of the S3 browser load benchmark (docs/audits/2026-12-10-s3-edit-loop-latency.md §16).
// The documents are the S3 audit's own generators (`s3-documents.ts`), passed to the browser as MHD
// JSON: no importable file format carries them unchanged (a GP7 round trip of `performanceDocument`
// keeps 4 of its 8 tracks; §16.2). Their dimensions are verified here on every test run; with
// `S3_BROWSER_FIXTURES=1` the files and a manifest are written to `apps/web/e2e/.generated/s3-load/`
// (git-ignored), which the Playwright benchmark reads.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { validateDocument, type MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { buildNoteEvents } from '../playback/note-events.js';
import {
  performanceDocument,
  smallDocument,
  SPIKE_PERFORMANCE_SHA256,
} from '../test-support/s3-documents.js';

export type S3LoadFixture = {
  name: string;
  generator: string;
  bars: number;
  tracks: number;
  staves: number;
  beats: number;
  notes: number;
  /** Sounding notes along the playback order (`buildNoteEvents`): what the score plays. */
  noteEvents: number;
  sha256: string;
  jsonBytes: number;
};

const SCENARIOS: [name: string, generator: string, make: () => MhdDocument][] = [
  ['small', 'smallDocument() (music-model fixtures/v1/band-repeats.mhd.json)', smallDocument],
  ['typical', 'performanceDocument(50)', () => performanceDocument(50)],
  ['large', 'performanceDocument(300)', () => performanceDocument(300)],
  ['stress-400', 'performanceDocument(400)', () => performanceDocument(400)],
  ['stress-600', 'performanceDocument(600)', () => performanceDocument(600)],
];

/** Expected dimensions: the benchmark labels must match the documents (no silent substitution). */
const EXPECTED: Record<string, { bars: number; tracks: number }> = {
  small: { bars: 8, tracks: 4 },
  typical: { bars: 50, tracks: 8 },
  large: { bars: 300, tracks: 8 },
  'stress-400': { bars: 400, tracks: 8 },
  'stress-600': { bars: 600, tracks: 8 },
};

function describeFixture(name: string, generator: string, doc: MhdDocument): S3LoadFixture {
  let staves = 0;
  let beats = 0;
  let notes = 0;
  for (const track of doc.tracks)
    for (const staff of track.staves) {
      staves++;
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats) {
            beats++;
            if ('notes' in beat && Array.isArray(beat.notes)) notes += beat.notes.length;
          }
    }
  const events = buildNoteEvents(doc);
  if (!events.ok) throw new Error(`${name}: NoteEvents failed`);
  const json = JSON.stringify(doc);
  return {
    name,
    generator,
    bars: doc.masterBars.length,
    tracks: doc.tracks.length,
    staves,
    beats,
    notes,
    noteEvents: events.events.length,
    sha256: createHash('sha256').update(json).digest('hex'),
    jsonBytes: json.length,
  };
}

describe('S3 browser load fixtures', () => {
  it.each(SCENARIOS)(
    '%s: valid, with the dimensions its label claims',
    (name, generator, make) => {
      const doc = make();
      expect(validateDocument(doc).valid).toBe(true);
      const fixture = describeFixture(name, generator, doc);
      expect({ bars: fixture.bars, tracks: fixture.tracks }).toEqual(EXPECTED[name]);
      expect(fixture.notes).toBeGreaterThan(0);
    },
    120_000,
  );

  it('the 50- and 300-bar documents are the S2 spike reference documents', () => {
    const hash = (doc: MhdDocument) =>
      createHash('sha256').update(JSON.stringify(doc)).digest('hex');
    expect(hash(performanceDocument(50))).toBe(SPIKE_PERFORMANCE_SHA256[50]);
    expect(hash(performanceDocument(300))).toBe(SPIKE_PERFORMANCE_SHA256[300]);
  }, 120_000);

  it.runIf(process.env.S3_BROWSER_FIXTURES === '1')(
    'writes the fixtures and the manifest',
    () => {
      const dir = path.resolve(import.meta.dirname, '../../../../apps/web/e2e/.generated/s3-load');
      mkdirSync(dir, { recursive: true });
      const manifest = SCENARIOS.map(([name, generator, make]) => {
        const doc = make();
        writeFileSync(path.join(dir, `${name}.mhd.json`), JSON.stringify(doc));
        return describeFixture(name, generator, doc);
      });
      writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
      expect(manifest).toHaveLength(SCENARIOS.length);
    },
    300_000,
  );
});
