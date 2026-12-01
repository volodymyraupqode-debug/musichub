// Internal types of the Playback Score (ADR-0002 A5, A7, A8, A28). Nothing here is exported from
// the package entry point: the public API never exposes alphaTab types (K1, A28 P6).
import type * as alphaTab from '@coderline/alphatab';
import type { ValidationIssue } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import type { RenderIdMap } from '../render/types.js';
import type { ChannelPlan } from './channels.js';

declare const playbackScoreBrand: unique symbol;

/**
 * An alphaTab Score built for MIDI playback only (A5): the tracks with a playback channel, with
 * those channels. It is never rendered; a Render Score cannot be passed where it is expected.
 */
export type PlaybackScore = alphaTab.model.Score & { readonly [playbackScoreBrand]: true };

export type ToPlaybackScoreResult =
  | {
      ok: true;
      score: PlaybackScore;
      /** MHD id ↔ object of this Playback Score only (A1). */
      idMap: RenderIdMap;
      /** Channels of every MHD track, excluded tracks included (`playback: null`). */
      channels: ChannelPlan;
      /** Playback Score track indices of keyboard tracks (P5: the sustain pedal applies to them). */
      keyboardTracks: ReadonlySet<number>;
      /**
       * Playback policy diagnostics: channel sharing and exclusion (A5, P2–P4) and repeat order
       * (A29). Notation and conversion diagnostics belong to the Render Score's `toAlphaTab`.
       */
      diagnostics: Diagnostic[];
      issues: ValidationIssue[];
    }
  | { ok: false; diagnostics: Diagnostic[]; issues: ValidationIssue[] };

export type PlaybackBuild = Extract<ToPlaybackScoreResult, { ok: true }>;
