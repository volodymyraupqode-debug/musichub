// Playback Score construction (ADR-0002 A5, A28 P1–P4, A29): channel allocation, exclusion, the
// Playback-only brush default and the repeat-order warning. Expected channels are written out by
// hand from the P2 plan, not computed with `allocateChannels`.
import type * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { serializeScore } from '../test-support/alphatab-json.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { build, loadPlayback } from '../test-support/playback-midi.js';
import {
  brushDocument,
  manyTracksDocument,
  melodicTracksDocument,
  repeatAfterRepeatDocument,
} from '../test-support/playback-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { endingsDocument } from '../test-support/render-synthetic.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { allocateChannels, MELODIC_CHANNELS } from './channels.js';
import { toPlaybackScore } from './to-playback-score.js';

const channelsOf = (score: alphaTab.model.Score) =>
  score.tracks.map((track) => [
    track.playbackInfo.primaryChannel,
    track.playbackInfo.secondaryChannel,
  ]);

describe('channel allocation (A5, P2)', () => {
  it('one melodic track: channels 0/1', () => {
    expect(channelsOf(build(melodicTracksDocument(1)).score)).toEqual([[0, 1]]);
  });

  it('three melodic tracks: consecutive pairs', () => {
    expect(channelsOf(build(melodicTracksDocument(3)).score)).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
  });

  it('percussion keeps 9/9 and does not count towards the melodic pairs', () => {
    expect(channelsOf(build(melodicTracksDocument(2, true)).score)).toEqual([
      [9, 9],
      [0, 1],
      [2, 3],
    ]);
  });

  it('seven melodic tracks: pairs skip channel 9 (8/10)', () => {
    expect(channelsOf(build(melodicTracksDocument(7)).score)).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [8, 10],
      [11, 12],
      [13, 14],
    ]);
  });

  it('eight melodic tracks: one primary each, spare channels as secondaries in document order', () => {
    expect(channelsOf(build(melodicTracksDocument(8)).score)).toEqual([
      [0, 8],
      [1, 10],
      [2, 11],
      [3, 12],
      [4, 13],
      [5, 14],
      [6, 15],
      [7, 7],
    ]);
  });

  it('fifteen melodic tracks (the capacity): every melodic channel once, never 9', () => {
    const result = build(melodicTracksDocument(15, true));
    expect(channelsOf(result.score)).toEqual([
      [9, 9],
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15].map((c) => [c, c]),
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it('sixteen melodic tracks with distinct programs: the 16th is excluded with an engine-policy warning', () => {
    const doc = melodicTracksDocument(16);
    const result = build(doc);
    const excluded = doc.tracks[15];
    expect(result.score.tracks).toHaveLength(15);
    expect(result.idMap.get(excluded?.id ?? '')).toBeUndefined();
    expect(result.diagnostics).toEqual([
      {
        code: 'engine-policy',
        severity: 'warning',
        aspect: 'playback',
        feature: 'track.instrument',
        mhdIds: [excluded?.id],
        location: { track: 15 },
        detail:
          'All 15 melodic MIDI channels are in use and none has program 15, bank 0; the track is left out of the Playback Score and stays in the Render Score',
      },
    ]);
    // The Render Score keeps every track with the A27 placeholder channels.
    const render = toAlphaTab(doc);
    if (!render.ok) throw new Error('render failed');
    expect(render.score.tracks).toHaveLength(16);
    expect(channelsOf(render.score).every(([p, s]) => p === 0 && s === 0)).toBe(true);
  });

  it('beyond the capacity a track with the same program and bank shares; another is excluded', () => {
    const doc = manyTracksDocument();
    const result = build(doc);
    const ids = doc.tracks.map((track) => track.id);
    // Document order: programs 0–6, Drums 1, programs 7–14, program 3 again, Drums 2, program 99.
    expect(
      result.channels.tracks.map((t) => t.playback && [t.playback.primary, t.playback.secondary]),
    ).toEqual([
      ...[0, 1, 2, 3, 4, 5, 6].map((c) => [c, c]),
      [9, 9],
      ...[7, 8, 10, 11, 12, 13, 14, 15].map((c) => [c, c]),
      [3, 3],
      [9, 9],
      null,
    ]);
    expect(result.channels.tracks[16]?.sharesWith).toBe(ids[3]);
    expect(result.score.tracks).toHaveLength(18);
    expect(result.diagnostics.map((d) => [d.severity, d.mhdIds])).toEqual([
      ['info', [ids[16], ids[3]]],
      ['warning', [ids[18]]],
    ]);
    const render = toAlphaTab(doc);
    expect(render.ok && render.score.tracks.length).toBe(19);
  });

  it('a melodic track never gets channel 9, for 1 to 40 melodic tracks with or without percussion', () => {
    for (let count = 1; count <= 40; count++) {
      for (const percussion of [false, true]) {
        const plan = allocateChannels(melodicTracksDocument(count, percussion));
        for (const entry of plan.tracks) {
          if (entry.percussion) expect(entry.playback).toEqual({ primary: 9, secondary: 9 });
          else if (entry.playback) {
            expect(MELODIC_CHANNELS).toContain(entry.playback.primary);
            expect(MELODIC_CHANNELS).toContain(entry.playback.secondary);
          }
        }
      }
    }
  });

  it('is deterministic: the same document gives the same channels and the same Playback Score', () => {
    const doc = manyTracksDocument();
    expect(allocateChannels(doc)).toEqual(allocateChannels(doc));
    expect(JSON.stringify(serializeScore(build(doc).score))).toBe(
      JSON.stringify(serializeScore(build(doc).score)),
    );
  });
});

describe('Playback Score construction', () => {
  it('builds a fresh, separate Score; the Render Score and the MHD document are not changed', () => {
    for (const input of RENDER_INPUTS) {
      const doc = input.load();
      const frozen = JSON.stringify(doc);
      const render = toAlphaTab(doc);
      if (!render.ok) throw new Error(input.name);
      const before = JSON.stringify(serializeScore(render.score));
      const playback = toPlaybackScore(doc);
      expect(playback.ok, input.name).toBe(true);
      if (!playback.ok) continue;
      expect(playback.score).not.toBe(render.score);
      expect(JSON.stringify(serializeScore(render.score))).toBe(before);
      expect(JSON.stringify(doc)).toBe(frozen);
    }
  });

  it('keeps the MHD id map of every playable element', () => {
    const doc = manyTracksDocument();
    const result = build(doc);
    const track = result.score.tracks[0];
    expect(track && result.idMap.mhdIdOf(track)).toBe(doc.tracks[0]?.id);
    const beat = track?.staves[0]?.bars[0]?.voices[0]?.beats[0];
    expect(beat && result.idMap.mhdIdOf(beat)).toBe(
      doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.id,
    );
  });

  it('an invalid document or one with an ending above 32 gives no Playback Score', () => {
    expect(toPlaybackScore({ format: 'nope' }).ok).toBe(false);
    const doc = endingsDocument(33);
    const result = toPlaybackScore(doc);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => [d.code, d.severity])).toEqual([['unsupported', 'error']]);
  });
});

describe('brush without a span (P1): Playback default, Render span 0', () => {
  const brushes = (score: alphaTab.model.Score) =>
    (score.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats ?? []).map((beat) => beat.brushDuration);

  it('Playback Score: a quarter of the beat duration divided by the notes; a given span is kept', () => {
    // Quarter, 3 notes: 960 × 0.25 / 3 = 80. Span 1/16: 240. Triplet eighth (320), 2 notes: 40.
    expect(brushes(build(brushDocument()).score)).toEqual([80, 240, 40, 0, 0, 80]);
  });

  it('Render Score: an absent span stays 0 (no spread); the two paths stay different', () => {
    const render = toAlphaTab(brushDocument());
    if (!render.ok) throw new Error('render failed');
    expect(brushes(render.score)).toEqual([0, 240, 0, 0, 0, 0]);
  });
});

describe('repeat order (A10 deferred, A29)', () => {
  const order = (lookup: alphaTab.midi.MidiTickLookup) =>
    lookup.masterBars.map((m) => m.masterBar.index);

  it('the A10 pattern plays in alphaTab order, the same as the Render Score lookup, with a warning', () => {
    const doc = repeatAfterRepeatDocument();
    const loaded = loadPlayback(doc);
    // alphaTab's order, not the MHD order 0 1 2 1 2 3 4 3 4 5: no implicit repeat start.
    expect(order(loaded.rewritten.tickLookup)).toEqual([0, 1, 2, 1, 2, 3, 4, 1, 2, 1, 2, 3, 4, 5]);
    expect(order(loaded.renderLookup)).toEqual(order(loaded.rewritten.tickLookup));
    expect(loaded.playback.score.masterBars.map((m) => m.isRepeatStart)).toEqual(
      loaded.render.score.masterBars.map((m) => m.isRepeatStart),
    );
    expect(loaded.playback.diagnostics).toEqual([
      {
        code: 'unsupported',
        severity: 'warning',
        aspect: 'playback',
        feature: 'masterBar.repeatEnd',
        mhdIds: [doc.masterBars[4]?.id],
        location: { bar: 4 },
        detail:
          'The repeat ending at bar 5 has no repeat start: MHD repeats from bar 4 (after the previous repeat end, invariant 7), but playback uses alphaTab’s repeat order, which repeats from an earlier start (A10 deferred, ADR-0002 A29)'.replace(
            '’',
            "'",
          ),
      },
    ]);
  });

  it('no warning with an explicit repeat start, or for the first repeat end without a start', () => {
    const doc = repeatAfterRepeatDocument();
    const bar = doc.masterBars[3];
    if (bar) bar.repeatStart = true;
    expect(build(doc).diagnostics).toEqual([]);
    const b = createBuilder('RF');
    const first = b.document(
      [b.firstBar(), b.masterBar({ repeatEnd: { count: 2 } }), b.masterBar()],
      [b.track('Piano', [b.staff([0, 1, 2].map(() => b.bar([b.quarters(60)])))])],
    );
    expect(build(first).diagnostics).toEqual([]);
  });

  it('several repeat ends in one ending group are one repeat: no warning', () => {
    const b = createBuilder('EG');
    const doc = b.document(
      [
        b.firstBar({ repeatStart: true }),
        b.masterBar({ alternateEndings: [1], repeatEnd: { count: 3 } }),
        b.masterBar({ alternateEndings: [2], repeatEnd: { count: 3 } }),
        b.masterBar({ alternateEndings: [3] }),
      ],
      [b.track('Piano', [b.staff([0, 1, 2, 3].map(() => b.bar([b.quarters(60)])))])],
    );
    expect(build(doc).diagnostics).toEqual([]);
  });

  it('a repeat end whose earlier repeat continues in an ending bar: warning with the A39 MHD order', () => {
    const b = createBuilder('EA');
    const doc = b.document(
      [
        b.firstBar({ repeatStart: true }),
        b.masterBar({ alternateEndings: [1], repeatEnd: { count: 2 } }),
        b.masterBar({ alternateEndings: [2] }),
        b.masterBar({ repeatEnd: { count: 2 } }),
        b.masterBar(),
      ],
      [b.track('Piano', [b.staff([0, 1, 2, 3, 4].map(() => b.bar([b.quarters(60)])))])],
    );
    const diagnostics = build(doc).diagnostics;
    expect(diagnostics.map((d) => [d.code, d.severity, d.location])).toEqual([
      ['unsupported', 'warning', { bar: 3 }],
    ]);
    // A39: MHD repeats from the bar after the ending group (bar 4, index 3); alphaTab does not.
    expect(diagnostics[0]?.detail).toContain(
      'MHD repeats from bar 4, the bar after that ending group (ADR-0002 A39)',
    );
    expect(build(doc).score.masterBars.map((m) => m.isRepeatStart)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});
