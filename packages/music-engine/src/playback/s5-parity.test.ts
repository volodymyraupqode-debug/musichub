// S5 timeline parity (MUSIC_ENGINE.md §10 S5: 100 % note-on parity on fixtures; §3.5; ADR-0002
// Amendment 5, A42). The oracle is the MIDI the player loads (alphaTab 1.9.0, through the
// `midiLoad` hook); the subjects are music-model's timeline with the NoteEvents and the MIDI export.
// Every difference must be one the scenario documents as intentional. See `test-support/s5-parity.ts`.
import { buildTimeline, validateDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { exportMidi } from '../export/midi.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { toPlaybackScore } from './to-playback-score.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import {
  s5CombinationScenarios,
  s5Corpus,
  s5OrderScenarios,
  s5SurfaceScenarios,
} from '../test-support/s5-corpus.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import {
  alphaTabSide,
  compareSides,
  describe as explain,
  exportSide,
  musicHubSide,
} from '../test-support/s5-parity.js';

const corpus = [
  ...s5Corpus(),
  ...s5OrderScenarios(),
  ...s5SurfaceScenarios(),
  ...s5CombinationScenarios(),
];

describe('S5 corpus: MusicHub (timeline + NoteEvents) vs the MIDI the player loads', () => {
  it.each(corpus.map((s) => [s.name, s] as const))('%s', (_name, scenario) => {
    const reference = alphaTabSide(scenario.doc);
    const report = compareSides(
      reference,
      musicHubSide(scenario.doc),
      scenario.intentional?.noteEvents,
    );
    expect(reference.channelsOk).toBe(true);
    if (scenario.intentional?.order) {
      // A29: alphaTab plays another bar order, so its notes and end differ by design; only the
      // documented orders are checked (and the Playback Score's warning, in timeline-parity.test).
      expect(report.order.equal).toBe(false);
      expect(report.order.reference.join(' ')).toBe('0 1 2 1 2 3 4 1 2 1 2 3 4 5');
      expect(report.order.subject.join(' ')).toBe('0 1 2 1 2 3 4 3 4 5');
      return;
    }
    expect(explain(report)).toBe('');
    // A declared difference must occur: a stale declaration could otherwise hide a regression.
    for (const rule of scenario.intentional?.noteEvents ?? [])
      expect(report.explained.some((e) => e.decision === rule.decision)).toBe(true);
    expect(report.end).toMatchObject({ equal: true });
    expect(report.order.equal).toBe(true);
    expect(report.tempo.equal).toBe(true);
    expect(report.exact).toBeGreaterThan(0);
  });
});

describe('S5 corpus: the MIDI export vs the MIDI the player loads', () => {
  it.each(
    corpus
      .filter((s) => !s.intentional?.order && !s.intentional?.exportFails)
      .map((s) => [s.name, s] as const),
  )('%s', (_name, scenario) => {
    const declared = scenario.intentional?.export ?? scenario.intentional?.noteEvents ?? [];
    const report = compareSides(
      alphaTabSide(scenario.doc),
      exportSide(scenario.doc),
      declared,
      'smf', // the file's units (A51): whole ticks, whole µs per quarter (140 bpm: 428 571 µs)
    );
    expect(explain(report)).toBe('');
    for (const rule of declared)
      expect(report.explained.some((e) => e.decision === rule.decision)).toBe(true);
    expect(report.tempo.equal).toBe(true);
    expect(report.end.reference.tick).toBe(report.end.subject.tick);
  });
});

describe('S5 on the Render Score inputs (29 documents: MHD fixtures, synthetic, imported MusicXML)', () => {
  it.each(RENDER_INPUTS.map((input) => [input.name, input] as const))('%s', (_name, input) => {
    const doc = input.load();
    const reference = alphaTabSide(doc);
    const report = compareSides(reference, musicHubSide(doc), [
      {
        kind: 'pitch',
        decision: 'A12',
        covers: (d) => d.reference?.key === 46 && d.subject?.key === 42,
      },
      {
        kind: 'duration',
        decision: 'P5',
        covers: (d) => (d.reference?.off ?? 0) > (d.subject?.off ?? 0),
      },
    ]);
    expect(report.order.equal ? explain(report) : '').toBe('');
    expect(report.end.equal).toBe(true);
  });
});

describe('S5 corpus: documented export failures', () => {
  it.each(corpus.filter((s) => s.intentional?.exportFails).map((s) => [s.name, s] as const))(
    '%s',
    (_name, scenario) => {
      const result = exportMidi(scenario.doc);
      expect(result.ok).toBe(false);
      expect(result.diagnostics[0]?.code).toBe('limit-exceeded');
    },
  );
});

describe('S5: structures outside the parity denominator (documented, not compared)', () => {
  const wholes = (master: Parameters<ReturnType<typeof createBuilder>['masterBar']>[0][]) => {
    const b = createBuilder('OUT');
    const masterBars = master.map((fields, index) =>
      index === 0 ? b.firstBar(fields) : b.masterBar(fields),
    );
    return b.document(masterBars, [
      b.track('Piano', [
        b.staff(
          masterBars.map((_, i) => b.bar([[b.pitched(60 + i, { duration: b.duration(1) })]])),
        ),
      ]),
    ]);
  };

  it('D2 (A11): a closing bar skipped in a pass is rejected by validation (spike `ending-closing-skipped`)', () => {
    const doc = wholes([
      {},
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 3 } },
      { alternateEndings: [2, 3] },
      {},
    ]);
    const result = validateDocument(doc);
    expect(result.valid).toBe(false);
    expect(result.issues.map((i) => i.code)).toContain('repeat-pass-without-repeat-end');
  });

  it('an ending bar that also opens the next repeat: invalid MHD since owner decision M8, so neither side builds it', () => {
    // Before M8 the timeline refused this structure while alphaTab played it as 0 1 0 2 3 4; the
    // two orders could not be compared. Now the document is invalid: no timeline, no Render or
    // Playback Score, so there is nothing to compare.
    const doc = wholes([
      { repeatStart: true },
      { alternateEndings: [1], repeatEnd: { count: 2 } },
      { alternateEndings: [2], repeatStart: true },
      { repeatEnd: { count: 2 } },
      {},
    ]);
    const timeline = buildTimeline(doc);
    expect(timeline).toMatchObject({ ok: false, reason: 'invalid-document' });
    expect(!timeline.ok && timeline.issues.map((issue) => issue.code)).toContain(
      'alternate-ending-opens-repeat',
    );
    expect(toAlphaTab(doc)).toMatchObject({ ok: false });
    expect(toPlaybackScore(doc)).toMatchObject({ ok: false });
    expect(() => alphaTabSide(doc)).toThrow('no Render or Playback Score');
  });
});
