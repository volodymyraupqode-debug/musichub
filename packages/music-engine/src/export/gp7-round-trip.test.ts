// GP7 export round trip (ADR-0002 A44–A49; MUSIC_ENGINE.md §4.4): MHD → exportGp7 → importScore of
// the written bytes → MHD′, compared semantically with the shared round-trip comparison
// (`../test-support/round-trip.ts`), never byte for byte. Every difference must be a loss that an
// export or import diagnostic names element by element, or a documented normalisation. Inputs that
// cannot be exported must fail for their documented reason. alphaTab writes and reads these files,
// so this is an internal round trip, not evidence that Guitar Pro opens them (A48, OQ2).
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { importScore } from '../import/index.js';
import {
  bandDocument,
  guitarEndingsDocument,
  manyGuitarsDocument,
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
import { exportGp7 } from './gp7.js';

const INPUTS: readonly { name: string; load: () => MhdDocument }[] = [
  ...RENDER_INPUTS,
  { name: 'export-band', load: bandDocument },
  { name: 'export-many-guitars-16', load: () => manyGuitarsDocument(16, [25, 26]) },
  { name: 'export-guitar-endings-31', load: () => guitarEndingsDocument(31) },
];

/**
 * Loss rules of the export, on top of the Render Score's: left-hand finger 0 is not written by
 * alphaTab's GP7 writer (A49), so it is lost from the file (the Render Score keeps it).
 */
const EXPORT_LOSS_FIELDS = {
  ...LOSS_FIELDS,
  'note.effects.fingering.left': ['effects', 'fingering', 'left'],
} as const;

/** Features handled by the export plan itself (left-out tracks, slurs, channels), not by removal. */
const PLANNED = new Set(['staff.stringed', 'track.slurs', 'track.instrument']);

/**
 * The export losses of every written input (warnings and infos), listed so that a new loss fails
 * the test until it is reviewed. Tracks without strings and slurs are part of the export plan.
 */
const EXPECTED_LOSSES: Readonly<Record<string, readonly string[]>> = {
  'synthetic-transposing': ['staff.stringed.fretCount', 'track.color'],
  'synthetic-ottava': ['staff.stringed.fretCount', 'track.color'],
  'synthetic-percussion': ['note.drumTechnique', 'note.pitch', 'track.color'],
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
  'mhd-band-repeats': ['note.pitch', 'staff.stringed.fretCount', 'track.color', 'track.mixer'],
  'mhd-guitar-basic': ['beat.duration', 'staff.stringed.fretCount', 'track.color', 'track.mixer'],
  'musicxml-mx08-guitar-tab': ['staff.stringed.fretCount', 'track.color'],
  'musicxml-mx11-percussion': ['track.color'],
  'export-band': [
    'masterBar.fermatas',
    'note.effects.tenuto',
    'note.pitch',
    'staff.stringed.fretCount',
    'track.color',
  ],
  'export-many-guitars-16': ['staff.stringed.fretCount', 'track.color'],
  'export-guitar-endings-31': ['staff.stringed.fretCount', 'track.color'],
};

/**
 * Inputs that cannot be written: every one has only tracks with a staff without strings (A45), so
 * no track can be written (`document`). Ending 32 (A47) has its own test in `gp7.test.ts`.
 */
const UNWRITABLE = [
  'synthetic-dynamics',
  'synthetic-endings-10',
  'synthetic-endings-32',
  'synthetic-slurs',
  'synthetic-articulations',
  'synthetic-fermatas',
  'mhd-notation-semantics',
  'mhd-piano-grand-staff',
  ...[1, 2, 3, 4, 5, 6, 7, 9, 10, 12, 13, 14].map(
    (n) => `musicxml-mx${String(n).padStart(2, '0')}-`,
  ),
];

/**
 * Documented GP7 normalisations, on top of the shared ones: the GP7 reader gives every note an
 * explicit spelling (the file stores the written accidental). A spelling the source does not
 * have is dropped; `validateDocument` has checked that it spells the note's pitch.
 */
function withoutAddedSpellings(reimport: MhdDocument, source: MhdDocument): void {
  const spelled = new Set<string>();
  const sourceNotes = source.tracks.flatMap((t) =>
    t.staves.flatMap((s) => s.bars.flatMap((b) => b.voices.flatMap((v) => v.beats))),
  );
  sourceNotes.forEach((beat, i) =>
    beat.notes.forEach((note, n) => {
      if (note.spelling) spelled.add(`${i}/${n}`);
    }),
  );
  reimport.tracks
    .flatMap((t) =>
      t.staves.flatMap((s) => s.bars.flatMap((b) => b.voices.flatMap((v) => v.beats))),
    )
    .forEach((beat, i) =>
      beat.notes.forEach((note, n) => {
        if (!spelled.has(`${i}/${n}`)) delete note.spelling;
      }),
    );
}

/**
 * Known alphaTab 1.9.0 GP7 reader behaviour (not MHD semantics, not an export loss: the file holds
 * the value): `GpifParser` applies a track's `<Transpose>` to the staves that exist when it reads
 * it, before it creates the further staves, so a later staff of a multi-staff track comes back
 * without the track's transposition. Asserted, then removed from the comparison.
 */
function readerDropsLaterStaffTransposition(written: Json, reimport: MhdDocument): void {
  const tracks = written['tracks'] as MhdDocument['tracks'];
  tracks.forEach((track, t) => {
    track.staves.forEach((staff, s) => {
      if (s === 0 || staff.transpositionPitch === undefined) return;
      expect(reimport.tracks[t]?.staves[s]?.transpositionPitch, `track ${t} staff ${s}`).toBe(
        undefined,
      );
      delete staff.transpositionPitch;
    });
  });
}

const exportLosses = (diagnostics: readonly Diagnostic[]) =>
  lossFeatures(diagnostics.filter((d) => !PLANNED.has(d.feature)));

describe.each(INPUTS)('GP7 export round trip: $name', ({ name, load }) => {
  const source = load();
  const result = exportGp7(source);

  if (!result.ok) {
    it('fails for its documented reason: no track has strings (A45)', () => {
      expect(UNWRITABLE.some((prefix) => name === prefix || name.startsWith(prefix))).toBe(true);
      const errors = result.diagnostics.filter((d) => d.severity === 'error');
      expect(errors.map((d) => d.feature)).toEqual(['document']);
      const leftOut = result.diagnostics
        .filter((d) => d.feature === 'staff.stringed')
        .map((d) => d.mhdIds[0]);
      expect(leftOut).toEqual(source.tracks.map((track) => track.id));
    });
    return;
  }

  it('reimports to the written document, except for the reported losses', () => {
    expect(Object.keys(EXPECTED_LOSSES)).toContain(name);
    expect(exportLosses(result.diagnostics)).toEqual([...(EXPECTED_LOSSES[name] ?? [])].sort());

    // The written document: the planned copy (tracks the plan leaves out and all slurs removed).
    const leftOut = new Set(
      result.diagnostics
        .filter((d) => d.feature === 'staff.stringed' || d.feature === 'track.instrument')
        .filter((d) => d.severity === 'warning')
        .map((d) => d.mhdIds[0]),
    );
    const written = structuredClone(source);
    written.tracks = written.tracks.filter((track) => !leftOut.has(track.id));
    for (const track of written.tracks) delete track.slurs;

    const back = importScore(result.bytes, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('GR'),
    });
    if (!back.ok) throw new Error(JSON.stringify(back.diagnostics));
    const left = structuredClone(written) as unknown as Json;
    const right = structuredClone(back.document);
    withoutAddedSpellings(right, written);
    const fromExport = removals(
      result.diagnostics.filter((d) => !PLANNED.has(d.feature)),
      written,
      EXPORT_LOSS_FIELDS,
    );
    const fromImport = removals(back.diagnostics, back.document);
    apply(left, fromExport, true);
    apply(right as unknown as Json, fromExport, false);
    for (const doc of [left, right as unknown as Json]) apply(doc, fromImport, false);
    readerDropsLaterStaffTransposition(left, right);
    expect(normalise(right, written)).toEqual(normalise(left as unknown as MhdDocument, written));
  });
});
