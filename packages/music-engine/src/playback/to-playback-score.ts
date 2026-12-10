// MHD → alphaTab Playback Score (ADR-0002 A5, A7, A8, A28; MUSIC_ENGINE.md §4.1, §5.2). Internal
// to music-engine (K1, A28 P6): it returns alphaTab objects and is not exported from the package.
//
// The Playback Score is a second, separate Score: only the tracks with a playback channel
// (`allocateChannels`), with their channels, and with the Playback-only brush default (P1). It is
// built from the same document through the Render Score builder, so notation and timing are those
// of the Render Score; the Render Score itself is never filtered or changed. It is never rendered:
// its MIDI replaces the Render Score's MIDI in the `midiLoad` hook (`hook.ts`).
//
// Not done here, by decision: no implicit repeat start (A10 deferred, A29; reported instead).
import type * as alphaTab from '@coderline/alphatab';
import { KEYBOARD_FAMILIES, type MhdDocument } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { renderScoreOf, toAlphaTab } from '../render/to-alphatab.js';
import type { ToAlphaTabOptions } from '../render/types.js';
import {
  assertValidated,
  copyIssues,
  validateForConversion,
  type ValidatedDocument,
} from '../render/validated.js';
import { allocateChannels } from './channels.js';
import { repeatOrderWarnings } from './repeat-order.js';
import type { PlaybackScore, ToPlaybackScoreResult } from './types.js';

/** alphaTex's default brush span (`bu`/`bd` without a value): a quarter of the beat's duration. */
const DEFAULT_BRUSH_FACTOR = 0.25;

export function toPlaybackScore(
  input: unknown,
  options: ToAlphaTabOptions = {},
): ToPlaybackScoreResult {
  const checked = validateForConversion(input);
  if (!checked.ok) {
    const issues = copyIssues(checked.issues);
    const errors = issues.filter((issue) => issue.severity === 'error').length;
    return {
      ok: false,
      diagnostics: [
        {
          code: 'invalid-document',
          severity: 'error',
          aspect: 'all',
          feature: 'document',
          mhdIds: [],
          detail: `The document fails validateDocument with ${errors} error(s); no Playback Score is built`,
        },
      ],
      issues,
    };
  }
  return playbackScoreOf(checked.validated, options);
}

/**
 * The Playback Score of a document validated in this operation (`render/validated.ts`, S3 audit
 * O2): the same result as `toPlaybackScore` on the original input. When every track has a playback
 * channel, the track subset is the validated document itself, so it is built without validating it
 * again. When the channel plan leaves tracks out, the subset is a different document (cross-track
 * invariants may judge it differently), so it is validated as before (`toAlphaTab(subset)`).
 * Always a second, fresh Score: the Render Score is never shared or changed (A5, A28 P1).
 */
export function playbackScoreOf(
  validated: ValidatedDocument,
  options: ToAlphaTabOptions = {},
): ToPlaybackScoreResult {
  assertValidated(validated);
  const issues = copyIssues(validated.issues);
  const doc = validated.document;
  const channels = allocateChannels(doc);
  const playable = channels.tracks.filter((entry) => entry.playback !== null);
  const subset: MhdDocument = {
    ...doc,
    tracks: playable.map((entry) => {
      const track = doc.tracks[entry.trackIndex];
      if (!track) throw new Error(`Track ${entry.trackIndex} missing`);
      return track;
    }),
  };
  const everyTrack =
    playable.length === doc.tracks.length &&
    playable.every((entry, index) => entry.trackIndex === index);
  const built = everyTrack ? renderScoreOf(validated, options) : toAlphaTab(subset, options);
  if (!built.ok) return { ok: false, diagnostics: built.diagnostics, issues };

  const score = built.score;
  playable.forEach((entry, index) => {
    const info = score.tracks[index]?.playbackInfo;
    if (!info || !entry.playback) throw new Error(`Playback track ${index} missing`);
    info.primaryChannel = entry.playback.primary;
    info.secondaryChannel = entry.playback.secondary;
  });
  applyBrushDefault(subset, (id) => built.idMap.get<alphaTab.model.Beat>(id));

  const keyboardTracks = new Set<number>();
  subset.tracks.forEach((track, index) => {
    if (!track.instrument.percussion && KEYBOARD_FAMILIES.includes(track.instrument.family)) {
      keyboardTracks.add(index);
    }
  });
  const diagnostics: Diagnostic[] = [
    ...channels.diagnostics,
    ...repeatOrderWarnings(doc),
    ...pedalTickWarnings(
      subset,
      playable.map((entry) => entry.trackIndex),
      keyboardTracks,
    ),
  ];
  return {
    ok: true,
    score: score as alphaTab.model.Score as PlaybackScore,
    idMap: built.idMap,
    channels,
    keyboardTracks,
    diagnostics,
    issues,
  };
}

/**
 * P1 (A28): a brush without an MHD span gets alphaTex's default in the Playback Score only: a
 * quarter of the beat's playback duration divided by the number of notes. The Render Score keeps
 * span 0. Set after `finish()`, which fixes `playbackDuration`; `finish()` never reads it back.
 */
export function applyBrushDefault(
  doc: MhdDocument,
  beatOf: (id: string) => alphaTab.model.Beat | undefined,
): void {
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      for (const bar of staff.bars) {
        for (const voice of bar.voices) {
          for (const mhd of voice.beats) {
            const brush = mhd.effects?.brush;
            if (!brush || brush.duration) continue;
            const beat = beatOf(mhd.id);
            if (!beat || beat.notes.length === 0) continue;
            beat.brushDuration = (beat.playbackDuration * DEFAULT_BRUSH_FACTOR) / beat.notes.length;
          }
        }
      }
    }
  }
}

/** Ticks per quarter note (MUSIC_ENGINE.md §3.1, alphaTab's MIDI resolution). */
const TICKS_PER_QUARTER = 960;

/**
 * P5: a pedal marking is played at the MIDI tick of its position. A position that is not a whole
 * tick of the bar is rounded to the nearest tick, and reported.
 */
function pedalTickWarnings(
  doc: MhdDocument,
  documentIndex: readonly number[],
  keyboardTracks: ReadonlySet<number>,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  let numerator = 4;
  let denominator = 4;
  const lengths = doc.masterBars.map((bar) => {
    if (bar.timeSignature) ({ numerator, denominator } = bar.timeSignature);
    return (TICKS_PER_QUARTER * 4 * numerator) / denominator;
  });
  doc.tracks.forEach((track, index) => {
    if (!keyboardTracks.has(index)) return;
    track.staves.forEach((staff, staffIndex) => {
      staff.bars.forEach((bar, barIndex) => {
        for (const pedal of bar.sustainPedal ?? []) {
          const [n, d] = pedal.position;
          if ((n * (lengths[barIndex] ?? 0)) % d === 0) continue;
          diagnostics.push({
            code: 'approximated',
            severity: 'info',
            aspect: 'playback',
            feature: 'bar.sustainPedal',
            mhdIds: [bar.id],
            location: { track: documentIndex[index] ?? index, staff: staffIndex, bar: barIndex },
            detail: `The pedal ${pedal.type} at ${n}/${d} of the bar is not on a whole MIDI tick; it is played at the nearest tick`,
          });
        }
      });
    });
  });
  return diagnostics;
}
