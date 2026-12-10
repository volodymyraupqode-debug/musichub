// Large-track regressions for the sustain pedal (S3 audit F1, `docs/audits/
// 2026-12-10-s3-edit-loop-latency.md`). Before the linear `applyPedal`, the hook wrote its result
// back with `splice(0, n, ...events)`; above roughly 121 000 events Node (and Chromium above about
// 125 000) refuses that many arguments, the hook failed closed and the score could not be played.
// Node only; the Chromium regression is `apps/web/e2e/studio-local-large-pedal.spec.ts`.
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import {
  applyPedalReference,
  applyPedalReferenceUnbounded,
} from '../test-support/pedal-reference.js';
import { build, offlineApi, quietSettings, renderMidi } from '../test-support/playback-midi.js';
import { performanceDocument } from '../test-support/s3-documents.js';
import { editRepeatCount } from '../test-support/s3-edits.js';
import {
  alphaTabSide,
  compareSides,
  describe as explain,
  musicHubSide,
} from '../test-support/s5-parity.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { createPlaybackController } from './controller.js';
import { rewriteMidiFile } from './hook.js';
import { generatePlaybackMidi } from './midi.js';
import { applyPedal, pedalIntervals } from './pedal.js';
import { allTracksRenderer } from './renderer.js';

/** A track of `notes` quarter notes of keyboard track 0 interleaved with notes of track 1. */
function largeTrack(notes: number) {
  const track = new alphaTab.midi.MidiTrack();
  for (let i = 0; i < notes; i++) {
    const tick = i * 480;
    track.events.push(new alphaTab.midi.NoteOnEvent(i % 2, tick, i % 2, 60 + (i % 5), 100));
    track.events.push(new alphaTab.midi.NoteOffEvent(i % 2, tick + 240, i % 2, 60 + (i % 5), 0));
  }
  return track;
}

const describeEvent = (event: alphaTab.midi.MidiEvent) =>
  `${event.constructor.name}:${event.tick}:${event.track}:${
    event instanceof alphaTab.midi.NoteEvent ? `${event.channel}:${event.noteKey}` : ''
  }`;

/** The rules the S5 harness applies to every playable input (P5 pedal note-offs, A12 hi-hat). */
const PEDAL_AND_HIHAT = [
  {
    kind: 'pitch' as const,
    decision: 'A12',
    covers: (d: { reference?: { key: number }; subject?: { key: number } }) =>
      d.reference?.key === 46 && d.subject?.key === 42,
  },
  {
    kind: 'duration' as const,
    decision: 'P5',
    covers: (d: { reference?: { off: number }; subject?: { off: number } }) =>
      (d.reference?.off ?? 0) > (d.subject?.off ?? 0),
  },
];

/** The production hook's events against the reference placement without the argument limit. */
function hookAgainstUnboundedReference(doc: MhdDocument) {
  const settings = quietSettings();
  const render = toAlphaTab(doc);
  if (!render.ok) throw new Error('no Render Score');
  const playback = build(doc);
  const midi = renderMidi(render.score, settings);
  rewriteMidiFile(midi.file, playback, settings);
  const reference = generatePlaybackMidi(playback.score, settings, midi.tickShift);
  for (const index of playback.keyboardTracks) {
    const track = playback.score.tracks[index];
    if (!track) continue;
    const intervals = pedalIntervals(track, reference.tickLookup, reference.tickShift);
    for (const midiTrack of reference.midi.tracks)
      applyPedalReferenceUnbounded(midiTrack, index, intervals);
  }
  const events = (file: alphaTab.midi.MidiFile) =>
    file.tracks.flatMap((track) => track.events.map(describeEvent));
  return { production: events(midi.file), reference: events(reference.midi) };
}

describe('applyPedal on tracks above the former argument limit', () => {
  it('250 000 events: the previous code throws a RangeError, the linear one keeps every event', () => {
    const notes = 125_000;
    const intervals = Array.from({ length: notes / 8 }, (_, k) => ({
      down: k * 8 * 480,
      up: k * 8 * 480 + 4 * 480,
    }));
    expect(() => applyPedalReference(largeTrack(notes), 0, intervals.slice(0, 2))).toThrow(
      RangeError,
    );

    const track = largeTrack(notes);
    const before = new Set(track.events);
    const moved = applyPedal(track, 0, intervals);
    expect(moved).toBeGreaterThan(0);
    expect(track.events).toHaveLength(2 * notes);
    expect(new Set(track.events)).toEqual(before); // nothing lost or duplicated
    // Unmoved events keep their relative order; the track stays sorted by tick.
    const ticks = track.events.map((event) => event.tick);
    expect(ticks.every((tick, i) => i === 0 || (ticks[i - 1] ?? 0) <= tick)).toBe(true);
    // Track 1's notes are never moved.
    for (const event of track.events)
      if (event.track === 1 && event instanceof alphaTab.midi.NoteOffEvent)
        expect(event.tick % 480).toBe(240);
  }, 120_000);

  it('equals the reference placement on 120 000 events (the previous code itself overflows here)', () => {
    const notes = 60_000;
    const intervals = [{ down: 0, up: 480 * 3000 }]; // the first 3000 notes held to one pedal-up
    const reference = largeTrack(notes);
    const subject = largeTrack(notes);
    applyPedalReferenceUnbounded(reference, 0, intervals);
    applyPedal(subject, 0, intervals);
    expect(subject.events.map(describeEvent)).toEqual(reference.events.map(describeEvent));
  }, 120_000);
});

describe('documents that failed in the midiLoad hook before the fix', () => {
  const repeatEdit = () => editRepeatCount(performanceDocument(300), 7);

  it('the 300 × 8 reference after the repeat-count edit (≈ 121 000 events): hook output equals the reference placement', () => {
    const { production, reference } = hookAgainstUnboundedReference(repeatEdit());
    expect(production.length).toBeGreaterThan(120_000);
    expect(production).toEqual(reference);
  }, 120_000);

  it.each([
    ['300 × 8 after the repeat-count edit', repeatEdit],
    ['performanceDocument(600) (≈ 236 000 events)', () => performanceDocument(600)],
  ])(
    '%s: the played MIDI equals NoteEvents except the documented differences (S5 harness)',
    (_name, make) => {
      const doc = make();
      const report = compareSides(alphaTabSide(doc), musicHubSide(doc), PEDAL_AND_HIHAT);
      expect(explain(report)).toBe('');
      expect(report.order.equal).toBe(true);
      expect(report.end.equal).toBe(true);
      expect(report.explained.some((entry) => entry.decision === 'P5')).toBe(true);
    },
    240_000,
  );

  it('the PlaybackController loads both, through the production renderer and hook', async () => {
    const offline = offlineApi();
    const controller = createPlaybackController({
      api: offline.api,
      renderer: allTracksRenderer(offline.api),
      time: () => 0,
    });
    try {
      await expect(controller.load(repeatEdit())).resolves.toMatchObject({ ok: true });
      await expect(controller.load(performanceDocument(600))).resolves.toMatchObject({ ok: true });
    } finally {
      controller.dispose();
      offline.destroy();
    }
  }, 240_000);
});
