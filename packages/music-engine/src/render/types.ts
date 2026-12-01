// Internal types of the MHD → alphaTab Render Score adapter (ADR-0002 A1, A5, A27; MUSIC_ENGINE.md
// §4.1). Nothing here is exported from the package entry point: `toAlphaTab` returns alphaTab
// objects, and the public API never exposes alphaTab types (K1).
import type * as alphaTab from '@coderline/alphatab';
import type { ValidationIssue } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

declare const renderScoreBrand: unique symbol;

/**
 * An alphaTab Score built for notation and hit-testing only (A5). It contains every MHD track,
 * percussion included. It must never be the source of MIDI playback or MIDI export: its tracks keep
 * alphaTab's default MIDI channels (0/0) as placeholders, which are not a channel allocation. The
 * Playback Score is a separate type and a later PR (PR 4c, A27).
 */
export type RenderScore = alphaTab.model.Score & { readonly [renderScoreBrand]: true };

/**
 * MHD id ↔ alphaTab object of one Render Score (A1). Valid only for the Score it was built with;
 * never cached or reused across Scores. alphaTab's own ids are global counters and never keys.
 */
export type RenderIdMap = {
  /** alphaTab object → MHD id. Weak, so a discarded Score can be collected. */
  readonly toMhd: WeakMap<object, string>;
  /** MHD id → alphaTab object of this Score. */
  readonly byId: ReadonlyMap<string, object>;
  mhdIdOf(object: object): string | undefined;
  get<T extends object>(mhdId: string): T | undefined;
};

export type ToAlphaTabOptions = {
  /**
   * Settings passed to `score.finish()`. A fresh `Settings` object is used when omitted; the adapter
   * never changes the given object.
   */
  settings?: alphaTab.Settings;
};

/**
 * Result of `toAlphaTab` (A2, K7). On success: a fresh Render Score, its id map, the conversion
 * diagnostics and the `validateDocument` warnings (kept apart from diagnostics). On failure: no
 * Score, at least one `error` diagnostic and the validation issues.
 */
export type ToAlphaTabResult =
  | {
      ok: true;
      score: RenderScore;
      idMap: RenderIdMap;
      diagnostics: Diagnostic[];
      issues: ValidationIssue[];
    }
  | { ok: false; diagnostics: Diagnostic[]; issues: ValidationIssue[] };
