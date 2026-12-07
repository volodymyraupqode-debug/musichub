// Round trip through the production importer: MHD → toAlphaTab (Render Score) → fromAlphaTab →
// MHD′. Every difference must be either
// 1. a loss that a toAlphaTab (or importer) diagnostic names, element by element, or
// 2. one of the documented importer normalisations listed in `normalise()`
//    (`../test-support/round-trip.ts`, shared with the GP7 export round trip).
// The losses each input is expected to have are listed explicitly in EXPECTED_LOSSES.
// This checks the conversion against the independently tested importer; it is not the A1
// Strategy B oracle, which is a separate test-only PR (ADR-0002 A27).
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { fromAlphaTab } from '../import/from-alphatab.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { apply, lossFeatures, normalise, removals, type Json } from '../test-support/round-trip.js';
import { toAlphaTab } from './to-alphatab.js';

/**
 * Loss features per input (warnings and infos that remove data), as named by the toAlphaTab
 * diagnostics. Listed explicitly so that a new loss fails the test until it is reviewed.
 */
const EXPECTED_LOSSES: Readonly<Record<string, readonly string[]>> = {
  'synthetic-transposing': ['note.spelling', 'staff.stringed.fretCount', 'track.color'],
  'synthetic-dynamics': ['track.color'],
  'synthetic-ottava': ['staff.stringed.fretCount', 'track.color'],
  'synthetic-percussion': ['note.drumTechnique', 'note.pitch', 'track.color'],
  'synthetic-endings-10': ['track.color'],
  'synthetic-endings-32': ['track.color'],
  'synthetic-slurs': ['track.color', 'track.slurs'],
  'synthetic-articulations': [
    'note.effects.tenuto',
    'note.hand',
    'note.velocity',
    'staff.hand',
    'track.color',
  ],
  'synthetic-fermatas': ['masterBar.fermatas', 'track.color'],
  // Every left-hand finger 0–5 round-trips (A49): no fingering loss.
  'synthetic-fingering': ['staff.stringed.fretCount', 'track.color'],
  'synthetic-finished': [
    'beat.duration',
    'extensions.acme.notes',
    'note.effects.bend',
    'note.effects.hammerPullOrigin',
    'note.effects.slideOut',
    'note.spelling',
    'staff.stringed.fretCount',
    'track.color',
    'track.instrument.family',
    'track.mixer',
  ],
  'mhd-band-repeats': [
    'note.pitch',
    'staff.hand',
    'staff.stringed.fretCount',
    'track.color',
    'track.instrument.family',
    'track.mixer',
  ],
  'mhd-guitar-basic': ['beat.duration', 'staff.stringed.fretCount', 'track.color', 'track.mixer'],
  'mhd-notation-semantics': [
    'note.effects.tenuto',
    'staff.hand',
    'track.color',
    'track.mixer',
    'track.slurs',
  ],
  'mhd-piano-grand-staff': ['note.hand', 'staff.hand', 'track.color', 'track.mixer'],
  'musicxml-mx08-guitar-tab': ['staff.stringed.fretCount', 'track.color'],
};
/** Every other imported MusicXML fixture loses only the colour token. */
const DEFAULT_LOSSES: readonly string[] = ['track.color'];

/** Every golden input round-trips (endings above 32 are rejected before conversion, A27). */
const ROUND_TRIP_INPUTS = RENDER_INPUTS;

describe.each(ROUND_TRIP_INPUTS)(
  'round trip through fromAlphaTab: $name',
  ({ name, kind, load }) => {
    it('reimports to the same document, except for the reported losses', () => {
      const original = load();
      const rendered = toAlphaTab(original);
      if (!rendered.ok) throw new Error(JSON.stringify(rendered.diagnostics));
      const back = fromAlphaTab(rendered.score, {
        documentId: DOCUMENT_ID,
        generateId: sequentialIds('RT'),
      });
      if (!back.ok) throw new Error(JSON.stringify(back.diagnostics));
      if (kind !== 'musicxml') expect(Object.keys(EXPECTED_LOSSES)).toContain(name);
      expect(lossFeatures(rendered.diagnostics)).toEqual(
        [...(EXPECTED_LOSSES[name] ?? DEFAULT_LOSSES)].sort(),
      );
      const left = structuredClone(original) as unknown as Json;
      const right = structuredClone(back.document) as unknown as Json;
      const fromRender = removals(rendered.diagnostics, original);
      const fromImport = removals(back.diagnostics, back.document);
      // Each named loss is removed at the same path from both documents. Slurs toAlphaTab could not
      // hold are removed from the original only: the reimport never had them, and its slur list is
      // in a different order, so a path would name another slur there.
      apply(left, fromRender, true);
      apply(right, fromRender, false);
      for (const doc of [left, right]) apply(doc, fromImport, false);
      expect(normalise(right as unknown as MhdDocument, original)).toEqual(
        normalise(left as unknown as MhdDocument, original),
      );
    });
  },
);
