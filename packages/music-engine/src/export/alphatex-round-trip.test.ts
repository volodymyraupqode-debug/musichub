// alphaTex export round trip (MUSIC_ENGINE.md §4.6): MHD → exportAlphaTex → importScore of the
// text (the app's own file import, alphaTab 1.9.0's AlphaTexImporter) → MHD′, compared
// semantically with the shared round-trip comparison (`../test-support/round-trip.ts`), never
// character for character. Every difference must be a loss that an export or import diagnostic
// names element by element, or a documented normalisation. Inputs that cannot be exported must
// fail for their documented reason. alphaTab writes and reads the text; no other alphaTex reader is
// involved.
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { importScore } from '../import/index.js';
import {
  bandDocument,
  gp7FeatureDocument,
  gp7VariantsDocument,
  guitarEndingsDocument,
  manyGuitarsDocument,
  staffTranspositionDocument,
} from '../test-support/export-synthetic.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import {
  LOSS_FIELDS,
  apply,
  lossFeatures,
  normalise,
  removals,
  type Json,
} from '../test-support/round-trip.js';
import { performanceDocument } from '../test-support/s3-documents.js';
import { exportAlphaTex } from './alphatex.js';

/** gp7VariantsDocument with its natural harmonics at the note's fret (alphaTex cannot hold another). */
function variantsAtNoteFret(): MhdDocument {
  const doc = gp7VariantsDocument();
  for (const track of doc.tracks)
    for (const staff of track.staves)
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats)
            for (const note of beat.notes) {
              const harmonic = note.effects?.harmonic;
              if (harmonic?.type === 'natural' && note.fret !== undefined)
                harmonic.fret = note.fret;
            }
  return doc;
}

export const ALPHATEX_INPUTS: readonly { name: string; load: () => MhdDocument }[] = [
  ...RENDER_INPUTS,
  { name: 'export-band', load: bandDocument },
  { name: 'export-many-guitars-16', load: () => manyGuitarsDocument(16, [25, 26]) },
  { name: 'export-guitar-endings-8', load: () => guitarEndingsDocument(8) },
  { name: 'export-guitar-endings-31', load: () => guitarEndingsDocument(31) },
  { name: 'gp7-features', load: gp7FeatureDocument },
  { name: 'gp7-variants', load: gp7VariantsDocument },
  { name: 'gp7-variants-at-note-fret', load: variantsAtNoteFret },
  { name: 'gp7-staff-transposition', load: staffTranspositionDocument },
  { name: 'performance-50', load: () => performanceDocument(50) },
];

/** Loss rules of the alphaTex export on top of the shared ones. */
const EXPORT_LOSS_FIELDS = {
  ...LOSS_FIELDS,
  'note.effects.fingering.left': ['effects', 'fingering', 'left'],
  // The Render Score reports fermatas it cannot place (no beat at the position); they are not in
  // the text. The source keeps them; the comparison drops them from both sides by id.
  'masterBar.fermatas': ['fermatas'],
  // Slurs are removed by id below (the diagnostic names the slur, its start and its end).
  'track.slurs': null,
  // Import: alphaTab's alphaTex writer puts the track's instrument on its first beat as an
  // automation, which the importer reports as ignored; MHD never had it, so nothing is lost.
  'beat.effects': null,
} as const;

/**
 * The export losses of every written input (warnings and infos), listed so that a new loss fails
 * the test until it is reviewed.
 */
const EXPECTED_LOSSES: Readonly<Record<string, readonly string[]>> = {
  'synthetic-transposing': ['note.spelling', 'staff.stringed.fretCount', 'track.color'],
  'synthetic-dynamics': ['track.color'],
  'synthetic-ottava': ['staff.stringed.fretCount', 'track.color'],
  'synthetic-slurs': ['track.color', 'track.slurs'],
  'synthetic-articulations': [
    'note.effects.tenuto',
    'note.hand',
    'note.velocity',
    'staff.hand',
    'track.color',
  ],
  'synthetic-fermatas': ['masterBar.fermatas', 'track.color'],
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
  'synthetic-fingering': ['note.effects.fingering.left', 'staff.stringed.fretCount', 'track.color'],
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
    'note.spelling',
    'staff.hand',
    'track.color',
    'track.mixer',
    'track.slurs',
  ],
  'mhd-piano-grand-staff': ['note.hand', 'staff.hand', 'track.color', 'track.mixer'],
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 7, 9, 10, 12, 13, 14].map((n) => [
      RENDER_INPUTS.find((input) =>
        input.name.startsWith(`musicxml-mx${String(n).padStart(2, '0')}-`),
      )?.name ?? `mx${n}`,
      ['note.spelling', 'track.color'],
    ]),
  ),
  'musicxml-mx08-guitar-tab': ['note.spelling', 'staff.stringed.fretCount', 'track.color'],
  'musicxml-mx11-percussion': ['track.color'],
  'export-band': [
    'masterBar.fermatas',
    'note.effects.tenuto',
    'note.pitch',
    'staff.stringed.fretCount',
    'track.color',
    'track.slurs',
  ],
  'export-many-guitars-16': ['staff.stringed.fretCount', 'track.color'],
  'export-guitar-endings-8': ['staff.stringed.fretCount', 'track.color'],
  'gp7-features': [
    'beat.duration',
    'note.effects.bend',
    'note.effects.fingering.left',
    'note.effects.hammerPullOrigin',
    'staff.stringed.fretCount',
    'track.color',
  ],
  'gp7-variants-at-note-fret': ['staff.stringed.fretCount', 'track.color'],
  'gp7-staff-transposition': ['staff.stringed.fretCount', 'track.color'],
  'performance-50': [
    'note.pitch',
    'staff.hand',
    'staff.stringed.fretCount',
    'track.color',
    'track.mixer',
  ],
};

/** Inputs the export refuses, with the feature of their error. */
const REFUSED: Readonly<Record<string, string>> = {
  'synthetic-percussion': 'note.pitch', // drum keys 27 and 91 have no built-in kit piece
  'synthetic-endings-10': 'masterBar.alternateEndings',
  'synthetic-endings-32': 'masterBar.alternateEndings',
  'export-guitar-endings-31': 'masterBar.alternateEndings',
  'gp7-variants': 'note.effects.harmonic', // a natural harmonic touched at fret 12 on fret 7
};

/** Features that are part of the export itself, removed by id rather than by field. */
const exportLosses = (diagnostics: readonly Diagnostic[]) => lossFeatures(diagnostics);

describe.each(ALPHATEX_INPUTS)('alphaTex export round trip: $name', ({ name, load }) => {
  const source = load();
  const before = JSON.stringify(source);
  const result = exportAlphaTex(source);

  it('never changes its input', () => {
    expect(JSON.stringify(source)).toBe(before);
  });

  if (!result.ok) {
    it('fails for its documented reason, with no text', () => {
      expect(REFUSED[name]).toBeDefined();
      const errors = result.diagnostics.filter((d) => d.severity === 'error');
      expect(errors.length).toBeGreaterThan(0);
      expect(new Set(errors.map((d) => d.feature))).toEqual(new Set([REFUSED[name]]));
      for (const error of errors) expect(error.mhdIds.length).toBeGreaterThan(0);
      expect('text' in result).toBe(false);
    });
    return;
  }

  it('reimports to the written document, except for the reported losses', () => {
    expect(REFUSED[name]).toBeUndefined();
    expect(Object.keys(EXPECTED_LOSSES)).toContain(name);
    expect(exportLosses(result.diagnostics)).toEqual([...(EXPECTED_LOSSES[name] ?? [])].sort());

    const back = importScore(new TextEncoder().encode(result.text), {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('AT'),
    });
    if (!back.ok) throw new Error(JSON.stringify(back.diagnostics));
    const written = structuredClone(source);
    // The slurs the export reports are not in the text: removed from the source side by id.
    const lostSlurs = new Set(
      result.diagnostics.filter((d) => d.feature === 'track.slurs').map((d) => d.mhdIds[0]),
    );
    for (const track of written.tracks) {
      if (!track.slurs) continue;
      track.slurs = track.slurs.filter((slur) => !lostSlurs.has(slur.id));
      if (track.slurs.length === 0) delete track.slurs;
    }
    const left = structuredClone(written) as unknown as Json;
    const right = structuredClone(back.document) as unknown as Json;
    const fromExport = removals(result.diagnostics, written, EXPORT_LOSS_FIELDS);
    const fromImport = removals(back.diagnostics, back.document, EXPORT_LOSS_FIELDS);
    apply(left, fromExport, false);
    apply(right, fromExport, false);
    for (const doc of [left, right]) apply(doc, fromImport, false);
    // Spellings are not in the text: the reported notes lose theirs on both sides.
    const spelled = new Set(
      result.diagnostics.filter((d) => d.feature === 'note.spelling').flatMap((d) => d.mhdIds),
    );
    stripSpellings(left as unknown as MhdDocument, spelled);
    stripSpellings(right as unknown as MhdDocument, spelled, source);
    expect(normalise(right as unknown as MhdDocument, written)).toEqual(
      normalise(left as unknown as MhdDocument, written),
    );
  });
});

/**
 * Removes the spelling of the reported notes (`ids`, from the source); on the reimported side, of
 * the notes at the same positions (`source` gives the positions).
 */
function stripSpellings(doc: MhdDocument, ids: ReadonlySet<string>, source?: MhdDocument): void {
  const positions = new Set<string>();
  const walk = (
    d: MhdDocument,
    visit: (key: string, note: { id: string; spelling?: unknown }) => void,
  ) =>
    d.tracks.forEach((t, ti) =>
      t.staves.forEach((s, si) =>
        s.bars.forEach((b, bi) =>
          b.voices.forEach((v, vi) =>
            v.beats.forEach((beat, i) =>
              beat.notes.forEach((note, n) => visit(`${ti}/${si}/${bi}/${vi}/${i}/${n}`, note)),
            ),
          ),
        ),
      ),
    );
  walk(source ?? doc, (key, note) => {
    if (ids.has(note.id)) positions.add(key);
  });
  walk(doc, (key, note) => {
    if (positions.has(key)) delete note.spelling;
  });
}
