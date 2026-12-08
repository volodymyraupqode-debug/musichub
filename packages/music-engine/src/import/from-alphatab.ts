// Internal: alphaTab Score → MHD v1 (MUSIC_ENGINE.md §4.1a, ADR-0002 A26). Pure and
// deterministic: the Score is only read, alphaTab ids are never used, and the only source of
// variation is the injected id generator. Not exported from the package root (K1).
import type * as alphaTab from '@coderline/alphatab';
import {
  MAX_MASTER_BARS,
  MAX_TRACKS,
  MHD_FORMAT,
  MHD_SCHEMA_VERSION,
  generateId,
  validateDocument,
  type Meta,
} from '@musichub/music-model';
import { ImportContext } from './context.js';
import { concertKeys, convertMasterBars } from './master-bars.js';
import { convertTracks } from './tracks.js';
import type { ImportOptions, ImportResult } from './types.js';

const META_FIELDS: readonly [keyof alphaTab.model.Score, Exclude<keyof Meta, 'title'>][] = [
  ['subTitle', 'subtitle'],
  ['artist', 'artist'],
  ['album', 'album'],
  ['music', 'composer'],
  ['words', 'lyricist'],
  ['tab', 'transcriber'],
  ['copyright', 'copyright'],
  ['notices', 'notes'],
];

function convertMeta(score: alphaTab.model.Score, context: ImportContext): Meta {
  const blank = !score.title || score.title.trim().length === 0;
  const meta: Meta = { title: blank ? 'Untitled' : score.title };
  if (blank) {
    context.approximated('meta.title', 'The score has no title; "Untitled" is used', undefined, {
      severity: 'info',
    });
  }
  for (const [source, target] of META_FIELDS) {
    const value = score[source];
    if (typeof value === 'string' && value.length > 0) meta[target] = value;
  }
  if (score.instructions) {
    context.unsupported('meta', 'Score instructions are not imported', undefined, {
      severity: 'info',
    });
  }
  if (score.backingTrack) {
    context.unsupported('meta', 'Backing tracks are not imported', undefined, {
      aspect: 'playback',
    });
  }
  return meta;
}

export function fromAlphaTab(
  score: alphaTab.model.Score,
  options: ImportOptions,
  source: { trackTransposition?: boolean } = {},
): ImportResult {
  const context = new ImportContext(
    options.generateId ?? generateId,
    source.trackTransposition ?? false,
  );
  if (score.tracks.length > MAX_TRACKS || score.masterBars.length > MAX_MASTER_BARS) {
    context.report({
      code: 'limit-exceeded',
      severity: 'error',
      aspect: 'all',
      feature: score.tracks.length > MAX_TRACKS ? 'tracks' : 'masterBars',
      detail: `The score has ${score.tracks.length} tracks and ${score.masterBars.length} bars; MHD allows ${MAX_TRACKS} tracks and ${MAX_MASTER_BARS} bars`,
    });
    return { ok: false, diagnostics: context.diagnostics, issues: [] };
  }

  const meta = convertMeta(score, context);
  const keys = concertKeys(score, context);
  const masterBars = convertMasterBars(score, keys, context);
  const tracks = convertTracks(score, masterBars, keys, context);
  if (context.failed) return { ok: false, diagnostics: context.diagnostics, issues: [] };

  const document = {
    format: MHD_FORMAT,
    schemaVersion: MHD_SCHEMA_VERSION,
    id: options.documentId,
    meta,
    masterBars,
    tracks,
  };
  // K6: the validator is the final gate; nothing is dropped or repaired to pass it.
  const validation = validateDocument(document);
  if (!validation.valid || !validation.document) {
    context.report({
      code: 'invalid-document',
      severity: 'error',
      aspect: 'all',
      feature: 'document',
      detail: 'The converted document is not a valid MusicHub document; see the validation issues',
    });
    return { ok: false, diagnostics: context.diagnostics, issues: validation.issues };
  }
  return {
    ok: true,
    document: validation.document,
    diagnostics: context.diagnostics,
    issues: validation.issues,
  };
}
