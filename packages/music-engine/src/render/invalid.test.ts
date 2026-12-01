// Negative cases: an invalid document is never converted (A1), a critical failure never yields a
// Score (A2), validation issues stay apart from conversion diagnostics (K7), and the public entry
// point does not expose the adapter (K1).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import * as engine from '../index.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { fermatasDocument, slursDocument } from '../test-support/render-synthetic.js';
import { toAlphaTab } from './to-alphatab.js';

function expectRejected(input: unknown, code?: string) {
  const result = toAlphaTab(input);
  expect(result.ok).toBe(false);
  expect('score' in result).toBe(false);
  expect(result.diagnostics).toEqual([
    expect.objectContaining({ code: 'invalid-document', severity: 'error', aspect: 'all' }),
  ]);
  if (code) expect(result.issues.map((issue) => issue.code)).toContain(code);
  return result;
}

function simple(): MhdDocument {
  const b = createBuilder('NG');
  return b.document([b.firstBar()], [b.track('Piano', [b.staff([b.bar([b.quarters(60)])])])]);
}

describe('invalid documents are not converted', () => {
  it.each([null, 'text', 42, [], {}])('rejects %j', (input) => {
    expectRejected(input);
  });

  it('rejects a newer schema version', () => {
    expectRejected({ ...simple(), schemaVersion: 2 }, 'unsupported-schema-version');
  });

  it.each([
    [
      'a pitch above 127',
      (doc: MhdDocument) => {
        const note = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0];
        if (note) note.pitch = 128;
      },
    ],
    [
      'an alternate ending above 99',
      (doc: MhdDocument) => {
        const first = doc.masterBars[0];
        if (first) first.alternateEndings = [100];
      },
    ],
    [
      'a fifth voice',
      (doc: MhdDocument) => {
        const bar = doc.tracks[0]?.staves[0]?.bars[0];
        if (bar) for (let v = 1; v < 5; v++) bar.voices.push({ id: `NGVOICE0000${v}`, beats: [] });
      },
    ],
    [
      'a tempo below 20 bpm',
      (doc: MhdDocument) => {
        const tempo = doc.masterBars[0]?.tempoChanges?.[0];
        if (tempo) tempo.bpm = 10;
      },
    ],
  ])('rejects %s (out of range)', (_, change) => {
    const doc = simple();
    change(doc);
    expectRejected(doc);
  });

  it('rejects an unresolved slur endpoint (invariant 16)', () => {
    const doc = slursDocument();
    const slur = doc.tracks[0]?.slurs?.[0];
    if (slur) slur.to = 'NOSUCHNOTE00';
    expectRejected(doc, 'slur-endpoint-missing');
  });

  it('rejects a slur that ends on a note of another track (invariant 16)', () => {
    const doc = slursDocument();
    const b = createBuilder('OT');
    const other = b.track('Other', [b.staff([b.bar([b.quarters(50)]), b.bar([b.quarters(50)])])]);
    doc.tracks.push(other);
    const slur = doc.tracks[0]?.slurs?.[0];
    const foreign = other.staves[0]?.bars[1]?.voices[0]?.beats[0]?.notes[0];
    if (slur && foreign) slur.to = foreign.id;
    expectRejected(doc, 'slur-endpoint-other-track');
  });

  it('returns the validation issues apart from the conversion diagnostic', () => {
    const doc = simple();
    const first = doc.masterBars[0];
    if (first) delete first.tempoChanges;
    const result = expectRejected(doc, 'first-bar-tempo-missing');
    expect(result.diagnostics.map((d) => d.code)).not.toContain('first-bar-tempo-missing');
  });
});

describe('validation warnings do not block conversion', () => {
  it('converts and returns the warnings as issues, separately from diagnostics', () => {
    const result = toAlphaTab(fermatasDocument());
    expect(result.ok).toBe(true);
    expect(result.issues.map((issue) => [issue.code, issue.severity])).toEqual([
      ['fermata-not-on-beat', 'warning'],
      ['fermata-not-on-beat', 'warning'],
    ]);
  });
});

describe('failures inside alphaTab', () => {
  it('returns a failure without a Score and without the exception text', () => {
    const broken = {} as alphaTab.Settings; // finish() reads settings.notation: it throws
    const result = toAlphaTab(simple(), { settings: broken });
    expect(result).toEqual({
      ok: false,
      diagnostics: [
        {
          code: 'unsupported',
          severity: 'error',
          aspect: 'all',
          feature: 'document',
          mhdIds: [],
          detail: 'alphaTab could not build the Render Score',
        },
      ],
      issues: [],
    });
  });

  it('never changes the Settings it is given', () => {
    const settings = new alphaTab.Settings();
    const before = JSON.stringify(
      alphaTab.model.JsonConverter.settingsToJsObject(settings),
      (_, v: unknown) => (v instanceof Map ? Object.fromEntries(v as Map<string, unknown>) : v),
    );
    toAlphaTab(simple(), { settings });
    const after = JSON.stringify(
      alphaTab.model.JsonConverter.settingsToJsObject(settings),
      (_, v: unknown) => (v instanceof Map ? Object.fromEntries(v as Map<string, unknown>) : v),
    );
    expect(after).toBe(before);
  });
});

describe('package boundary (K1, A27)', () => {
  it('does not export toAlphaTab or any Render Score type from the entry point', () => {
    expect(Object.keys(engine)).not.toContain('toAlphaTab');
    const index = readFileSync(path.join(import.meta.dirname, '..', 'index.ts'), 'utf8');
    expect(index).not.toContain('./render/');
  });
});
