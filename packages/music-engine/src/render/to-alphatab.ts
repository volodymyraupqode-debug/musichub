// MHD → alphaTab Render Score (MUSIC_ENGINE.md §4.1, ADR-0002 A1, A2, A5, A27). Internal to
// music-engine (K1): it returns alphaTab objects and is not exported from the package entry point.
//
// Strategy A (A1): the alphaTab model is built directly with its public classes and finished once.
// Every call builds a fresh Score; the MHD input is never changed (conversion works on the copy
// `validateDocument` returns). PR 4b builds the Render Score only: no Playback Score, no channel
// allocation, no implicit repeat start (A10), no `midiLoad` hook — those are PR 4c.
import * as alphaTab from '@coderline/alphatab';
import { validateDocument, type MhdDocument } from '@musichub/music-model';
import { builtInArticulations } from './articulations.js';
import { RenderContext } from './context.js';
import { checkFermatas, placeFermatas } from './fermatas.js';
import { checkFinished } from './finished.js';
import { buildMasterBars, endingsAboveMask, resolvedConcertKeys } from './master-bars.js';
import { buildTrack, linkSlurs } from './tracks.js';
import type { RenderScore, ToAlphaTabOptions, ToAlphaTabResult } from './types.js';

export function toAlphaTab(input: unknown, options: ToAlphaTabOptions = {}): ToAlphaTabResult {
  const validation = validateDocument(input);
  const issues = validation.issues.map((issue) => ({ ...issue, path: [...issue.path] }));
  if (!validation.valid || !validation.document) {
    // A1: an invalid document is never converted.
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
          detail: `The document fails validateDocument with ${errors} error(s); it is not converted`,
        },
      ],
      issues,
    };
  }
  // A27: endings above 32 cannot be held losslessly; fail closed instead of dropping them.
  const endings = endingsAboveMask(validation.document);
  if (endings.length > 0) return { ok: false, diagnostics: endings, issues };
  try {
    return build(validation.document, options, issues);
  } catch {
    // A2: a critical conversion failure never produces a Score. The exception text is not exposed.
    return {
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
      issues,
    };
  }
}

function build(
  doc: MhdDocument,
  options: ToAlphaTabOptions,
  issues: ToAlphaTabResult['issues'],
): ToAlphaTabResult {
  // Read alphaTab's articulation table before any object is built: reading it resets alphaTab's
  // global id counters (see articulations.ts).
  builtInArticulations();
  const context = new RenderContext();
  const score = new alphaTab.model.Score();
  score.title = doc.meta.title;
  score.subTitle = doc.meta.subtitle ?? '';
  score.artist = doc.meta.artist ?? '';
  score.album = doc.meta.album ?? '';
  score.music = doc.meta.composer ?? '';
  score.words = doc.meta.lyricist ?? '';
  score.tab = doc.meta.transcriber ?? '';
  score.copyright = doc.meta.copyright ?? '';
  score.notices = doc.meta.notes ?? '';

  buildMasterBars(doc, score, context);
  const concertKeys = resolvedConcertKeys(doc);
  doc.tracks.forEach((track, index) => {
    buildTrack(track, index, concertKeys, score, context);
  });
  doc.tracks.forEach((track, index) => {
    linkSlurs(track, index, context);
  });
  const fermatas = placeFermatas(doc, score, context);
  for (const key of Object.keys(doc.extensions ?? {}).sort()) {
    context.report('extension-ignored', {
      severity: 'info',
      aspect: 'all',
      feature: `extensions.${key}`,
      mhdIds: [],
      detail: `Extension ${key} has no alphaTab form; it stays in MHD only`,
    });
  }

  score.finish(options.settings ?? new alphaTab.Settings());
  checkFermatas(doc, score, fermatas, context);
  checkFinished(doc, context);
  return {
    ok: true,
    score: score as RenderScore,
    idMap: context.idMap(),
    diagnostics: context.diagnostics(),
    issues,
  };
}
