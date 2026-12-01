// alphaTab's built-in percussion articulations: the id table is verified against alphaTab 1.9.0,
// and no conversion ever shares or changes alphaTab's global built-in objects (they are global:
// alphaTex hands the same objects to every Score). These tests also pass in shuffled order.
import * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { percussionDocument } from '../test-support/render-synthetic.js';
import {
  BUILT_IN_ARTICULATION_IDS,
  builtInArticulations,
  percussionMapping,
} from './articulations.js';
import { toAlphaTab } from './to-alphatab.js';

const SILENT = (() => {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return settings;
})();

/** alphaTab's global built-in articulation for an id, as alphaTex hands it out (or undefined). */
function globalArticulation(id: number): alphaTab.model.InstrumentArticulation | undefined {
  try {
    const tex = `\\track "D" { instrument percussion }\n\\staff { score }\n(${id}).4`;
    return alphaTab.importer.ScoreLoader.loadAlphaTex(tex, SILENT).tracks[0]
      ?.percussionArticulations[0];
  } catch {
    return undefined;
  }
}

function render() {
  const result = toAlphaTab(percussionDocument());
  if (!result.ok) throw new Error('conversion failed');
  return result.score;
}

describe('built-in articulation table', () => {
  it('lists exactly the ids alphaTab 1.9.0 knows between 0 and 255', () => {
    const known = Array.from({ length: 256 }, (_, id) => id).filter(
      (id) => globalArticulation(id)?.id === id,
    );
    expect(known).toEqual([...BUILT_IN_ARTICULATION_IDS]);
  });

  it('keeps value snapshots only (frozen plain objects, never alphaTab instances)', () => {
    for (const spec of builtInArticulations().values()) {
      expect(spec).not.toBeInstanceOf(alphaTab.model.InstrumentArticulation);
      expect(Object.isFrozen(spec)).toBe(true);
    }
    expect(builtInArticulations().get(59)).toMatchObject({
      outputMidiNumber: 59,
      elementType: 'Ride Cymbal 2',
    });
  });

  it('maps every MHD technique pair and plain key deterministically', () => {
    expect(percussionMapping(42, 'halfOpen').kind).toBe('half-open-42');
    expect(percussionMapping(46, 'halfOpen')).toMatchObject({ kind: 'exact', spec: { id: 92 } });
    expect(percussionMapping(59, 'edge')).toMatchObject({ kind: 'exact', spec: { id: 59 } });
    expect(percussionMapping(59)).toMatchObject({ kind: 'exact', spec: { id: 126 } });
    expect(percussionMapping(40, 'rimshot')).toMatchObject({
      kind: 'technique-lost',
      mapping: { kind: 'exact', spec: { id: 40 } },
    });
    expect(percussionMapping(91)).toMatchObject({
      kind: 'custom',
      spec: { id: 91, outputMidiNumber: 91 },
    });
    expect(percussionMapping(0)).toMatchObject({ kind: 'custom', spec: { outputMidiNumber: 0 } });
  });
});

describe('global built-in objects are never shared or changed', () => {
  it('registers fresh copies, not alphaTab global objects', () => {
    const score = render();
    const globals = new Set(
      BUILT_IN_ARTICULATION_IDS.map(globalArticulation).filter((a) => a !== undefined),
    );
    for (const articulation of score.tracks[0]?.percussionArticulations ?? []) {
      expect(globals.has(articulation)).toBe(false);
      expect(articulation).toBeInstanceOf(alphaTab.model.InstrumentArticulation);
    }
  });

  it('a change to one Render Score articulation leaks into no other Score and no global object', () => {
    const before = JSON.stringify(globalArticulation(92));
    const first = render();
    const changed = first.tracks[0]?.percussionArticulations.find((a) => a.id === 92);
    if (!changed) throw new Error('articulation 92 missing');
    changed.outputMidiNumber = 200;
    changed.staffLine = 99;
    const second = render();
    expect(
      second.tracks[0]?.percussionArticulations.find((a) => a.id === 92)?.outputMidiNumber,
    ).toBe(46);
    expect(JSON.stringify(globalArticulation(92))).toBe(before);
    expect(builtInArticulations().get(92)?.outputMidiNumber).toBe(46);
  });

  it('a change to a global built-in object does not reach the snapshot table or later Scores', () => {
    const global = globalArticulation(93);
    if (!global) throw new Error('articulation 93 missing');
    const original = global.outputMidiNumber;
    try {
      global.outputMidiNumber = 77;
      const score = render();
      expect(
        score.tracks[0]?.percussionArticulations.find((a) => a.id === 93)?.outputMidiNumber,
      ).toBe(51);
    } finally {
      global.outputMidiNumber = original;
    }
  });
});
