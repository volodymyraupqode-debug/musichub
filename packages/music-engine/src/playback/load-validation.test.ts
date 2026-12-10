// One validation per PlaybackController load (S3 audit O2/O3, `docs/audits/
// 2026-12-10-s3-edit-loop-latency.md` §13): what the load validates and builds, that an invalid
// document never gets through because an earlier one was valid, that the validated copy is never
// changed by the builders, and that the results equal the previous path
// (`test-support/playback-score-reference.ts`, the code before this change).
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import type * as MusicModel from '@musichub/music-model';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtInArticulations } from '../render/articulations.js';
import { invalidRenderResult, renderScoreOf, toAlphaTab } from '../render/to-alphatab.js';
import { validateForConversion, type ValidatedDocument } from '../render/validated.js';
import { loadPlayback, notes, offlineApi, yieldSchedule } from '../test-support/playback-midi.js';
import { toPlaybackScoreReference } from '../test-support/playback-score-reference.js';
import { PLAYBACK_SYNTHETIC, pedalDocument } from '../test-support/playback-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { performanceDocument, rhythmicDocument } from '../test-support/s3-documents.js';
import { editNote, editRepeatCount, editTempo, notesOf } from '../test-support/s3-edits.js';
import {
  s5CombinationScenarios,
  s5Corpus,
  s5OrderScenarios,
  s5SurfaceScenarios,
} from '../test-support/s5-corpus.js';
import { createPlaybackController } from './controller.js';
import { allTracksRenderer } from './renderer.js';
import { playbackScoreOf, toPlaybackScore } from './to-playback-score.js';

const counted = vi.hoisted(() => ({ validations: 0 }));
vi.mock('@musichub/music-model', async (original) => {
  const actual = await original<typeof MusicModel>();
  return {
    ...actual,
    validateDocument: (input: unknown) => {
      counted.validations++;
      return actual.validateDocument(input);
    },
  };
});

/** Counts `Score.finish()` calls: one per Score built (Render or Playback). */
let builds = 0;
const finish = alphaTab.model.Score.prototype.finish;
beforeEach(() => {
  // alphaTab's articulation table is read once per process through an alphaTex import, which
  // builds a Score of its own; read it before counting (render/articulations.ts).
  builtInArticulations();
  builds = 0;
  alphaTab.model.Score.prototype.finish = function (this: alphaTab.model.Score, settings) {
    builds++;
    finish.call(this, settings);
  };
});
afterEach(() => {
  alphaTab.model.Score.prototype.finish = finish;
});

function session() {
  const offline = offlineApi();
  const timers = yieldSchedule();
  const controller = createPlaybackController({
    api: offline.api,
    renderer: allTracksRenderer(offline.api),
    time: () => 0,
    schedule: timers.schedule,
  });
  const loaded: alphaTab.midi.MidiFile[] = [];
  offline.midiLoad.on((file) => loaded.push(file));
  return {
    controller,
    loaded,
    /** The first Play's Playback MIDI load (ADR-0008), then a pause. */
    prepare: async () => {
      controller.play();
      await timers.settle();
      controller.pause();
    },
    dispose: () => {
      controller.dispose();
      offline.destroy();
    },
  };
}

/** A Score as JSON (alphaTab's own serialisation; Maps as objects). */
const json = (score: alphaTab.model.Score): string =>
  JSON.stringify(alphaTab.model.JsonConverter.scoreToJsObject(score), (_key, value: unknown) =>
    value instanceof Map ? Object.fromEntries(value) : value,
  );

/**
 * Builds with alphaTab's global id counters reset first (`Score.resetIds`, public): two builds of
 * one document otherwise differ in their object ids, also before this change.
 */
function fresh<T>(build: () => T): T {
  alphaTab.model.Score.resetIds();
  return build();
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const item of Object.values(value)) deepFreeze(item);
  }
  return value;
}

const seventeenTracks = () => {
  const scenario = [
    ...s5Corpus(),
    ...s5OrderScenarios(),
    ...s5SurfaceScenarios(),
    ...s5CombinationScenarios(),
  ].find((s) => s.name.startsWith('17 melodic tracks'));
  if (!scenario) throw new Error('17-track scenario missing');
  return scenario.doc;
};

const corpus: [string, () => MhdDocument][] = [
  ...RENDER_INPUTS.map((input) => [input.name, input.load] as [string, () => MhdDocument]),
  ...[
    ...s5Corpus(),
    ...s5OrderScenarios(),
    ...s5SurfaceScenarios(),
    ...s5CombinationScenarios(),
  ].map((scenario) => [`S5: ${scenario.name}`, () => scenario.doc] as [string, () => MhdDocument]),
  ...Object.entries(PLAYBACK_SYNTHETIC),
  ['rhythm 100 × 4', () => rhythmicDocument(100)],
  ['performanceDocument(50)', () => performanceDocument(50)],
  [
    'performanceDocument(50), repeat count 3 at bar 7',
    () => editRepeatCount(performanceDocument(50), 7),
  ],
];

describe('validations and Score builds per load', () => {
  it('a load with every track playable: 1 validation (was 3), 2 Score builds', async () => {
    const s = session();
    try {
      counted.validations = 0;
      builds = 0;
      await expect(s.controller.load(performanceDocument(25))).resolves.toMatchObject({ ok: true });
      expect(counted.validations).toBe(1);
      expect(builds).toBe(2); // the Render Score and the Playback Score
    } finally {
      s.dispose();
    }
  });

  it('a load whose channel plan leaves tracks out: the subset is validated too (2 validations)', async () => {
    const s = session();
    try {
      counted.validations = 0;
      builds = 0;
      await expect(s.controller.load(seventeenTracks())).resolves.toMatchObject({ ok: true });
      expect(counted.validations).toBe(2);
      expect(builds).toBe(2);
    } finally {
      s.dispose();
    }
  });

  it('the public entry points still validate their input every time', () => {
    const doc = performanceDocument(8);
    counted.validations = 0;
    toAlphaTab(doc);
    toPlaybackScore(doc);
    toAlphaTab(doc);
    expect(counted.validations).toBe(3);
  });
});

describe('validation cannot be bypassed', () => {
  it('an invalid document after a valid one (the same object, changed in place) fails as before', async () => {
    const s = session();
    try {
      const doc = structuredClone(performanceDocument(8));
      await expect(s.controller.load(doc)).resolves.toMatchObject({ ok: true });
      // Make the very same object invalid: an overfull bar.
      const beat = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0];
      if (!beat) throw new Error('no beat');
      beat.duration = { value: 1, dots: 0 };
      const result = await s.controller.load(doc);
      const expected = toAlphaTab(doc);
      expect(expected.ok).toBe(false);
      expect(result).toEqual({
        ok: false,
        reason: 'invalid-document',
        diagnostics: expected.diagnostics,
        issues: expected.issues,
      });
      expect(s.loaded).toHaveLength(1); // nothing new reached the player
    } finally {
      s.dispose();
    }
  });

  it.each([
    ['not an object', () => 42],
    ['a newer schema version', () => ({ ...performanceDocument(8), schemaVersion: 99 })],
    ['a missing master bar', () => ({ ...performanceDocument(8), masterBars: [] })],
  ])('external input (%s): the same failure as the previous path', async (_name, make) => {
    const s = session();
    try {
      const input = make();
      const result = await s.controller.load(input as MhdDocument);
      const expected = toAlphaTab(input);
      expect(expected.ok).toBe(false);
      expect(result).toEqual({
        ok: false,
        reason: 'invalid-document',
        diagnostics: expected.diagnostics,
        issues: expected.issues,
      });
    } finally {
      s.dispose();
    }
  });

  it('the builders accept only a holder made by validateForConversion', () => {
    const checked = validateForConversion(performanceDocument(8));
    if (!checked.ok) throw new Error('invalid');
    const forged: ValidatedDocument = {
      document: { ...performanceDocument(8), tracks: [] },
      issues: [],
    };
    expect(() => renderScoreOf(forged)).toThrow(TypeError);
    expect(() => playbackScoreOf(forged)).toThrow(TypeError);
    expect(() => renderScoreOf({ ...checked.validated })).toThrow(TypeError); // a copy is no proof
    expect(Object.isFrozen(checked.validated)).toBe(true);
    expect(renderScoreOf(checked.validated).ok).toBe(true);
  });

  it('the failure result for invalid input is the one toAlphaTab returns', () => {
    const input = { ...performanceDocument(8), masterBars: [] };
    const checked = validateForConversion(input);
    if (checked.ok) throw new Error('expected invalid');
    expect(invalidRenderResult(checked.issues)).toEqual(toAlphaTab(input));
  });
});

describe('the validated copy is never changed by the builders (deep-frozen)', () => {
  it.each(corpus)('%s', (_name, make) => {
    const checked = validateForConversion(make());
    if (!checked.ok) throw new Error('invalid');
    deepFreeze(checked.validated.document);
    // Strict-mode modules throw on any write to a frozen object.
    expect(renderScoreOf(checked.validated).ok).toBe(true);
    expect(playbackScoreOf(checked.validated).ok).toBe(true);
    expect(renderScoreOf(checked.validated).ok).toBe(true); // and once more from the same copy
  });
});

describe('the load path equals the previous path', () => {
  it.each([
    ...corpus,
    ['17 tracks, two left out of playback', seventeenTracks] as [string, () => MhdDocument],
  ])(
    '%s',
    (_name, make) => {
      const doc = make();
      const checked = validateForConversion(doc);
      if (!checked.ok) throw new Error('invalid');
      const render = fresh(() => renderScoreOf(checked.validated));
      const previousRender = fresh(() => toAlphaTab(doc));
      const playback = fresh(() => playbackScoreOf(checked.validated));
      const previousPlayback = fresh(() => toPlaybackScoreReference(doc));
      if (!render.ok || !playback.ok || !previousRender.ok || !previousPlayback.ok)
        throw new Error('conversion failed');
      expect(json(render.score)).toBe(json(previousRender.score));
      expect([...render.idMap.byId.keys()]).toEqual([...previousRender.idMap.byId.keys()]);
      expect(render.diagnostics).toEqual(previousRender.diagnostics);
      expect(render.issues).toEqual(previousRender.issues);
      expect(json(playback.score)).toBe(json(previousPlayback.score));
      expect([...playback.idMap.byId.keys()]).toEqual([...previousPlayback.idMap.byId.keys()]);
      expect(playback.channels).toEqual(previousPlayback.channels);
      expect([...playback.keyboardTracks]).toEqual([...previousPlayback.keyboardTracks]);
      expect(playback.diagnostics).toEqual(previousPlayback.diagnostics);
      expect(playback.issues).toEqual(previousPlayback.issues);
      expect(render.score).not.toBe(playback.score); // two Scores, never shared
    },
    120_000,
  );
});

describe('consecutive loads: no stale Score, no leakage between loads', () => {
  it('edits, repeated edits of one note, an independent document, and the first document again', async () => {
    const s = session();
    try {
      const pedal = () =>
        pedalDocument([
          {
            bars: [
              [60, 62, 64, 65],
              [67, 67, 67, 67],
            ],
            pedal: { 0: [[1, 4, 'down']] }, // released at the end of the score
          },
        ]);
      const first = performanceDocument(25);
      const ref = notesOf(first, 4, 0, 0)[0];
      if (!ref) throw new Error('no note');
      const sequence: MhdDocument[] = [
        first,
        editNote(first, ref, 1),
        editNote(editNote(first, ref, 1), ref, 1),
        editTempo(first, 0, 1), // the tempo of bar 0: every later millisecond moves
        editRepeatCount(first, 7),
        pedal(),
        rhythmicDocument(16),
        first,
      ];
      const played: alphaTab.midi.MidiFile[] = [];
      for (const doc of sequence) {
        await expect(s.controller.load(doc)).resolves.toMatchObject({ ok: true });
        expect(notes(s.loaded.at(-1) ?? new alphaTab.midi.MidiFile())).toEqual([]); // deferred
        await s.prepare(); // the first Play builds this document's Playback MIDI (ADR-0008)
        const file = s.loaded.at(-1) ?? new alphaTab.midi.MidiFile();
        played.push(file);
        expect(notes(file)).toEqual(notes(loadPlayback(doc).file));
      }
      // The first and the last load (the same document) play the same MIDI.
      expect(notes(played.at(-1) ?? new alphaTab.midi.MidiFile())).toEqual(
        notes(played[0] ?? new alphaTab.midi.MidiFile()),
      );
    } finally {
      s.dispose();
    }
  }, 120_000);
});
