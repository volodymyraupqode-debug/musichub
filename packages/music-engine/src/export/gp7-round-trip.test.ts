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
import { exportGp7 } from './gp7.js';

const INPUTS: readonly { name: string; load: () => MhdDocument }[] = [
  ...RENDER_INPUTS,
  { name: 'export-band', load: bandDocument },
  { name: 'export-many-guitars-16', load: () => manyGuitarsDocument(16, [25, 26]) },
  { name: 'export-guitar-endings-31', load: () => guitarEndingsDocument(31) },
  // The GP7 compatibility matrix (MUSIC_ENGINE.md §4.4): every feature the export can write.
  { name: 'gp7-features', load: gp7FeatureDocument },
  { name: 'gp7-variants', load: gp7VariantsDocument },
  { name: 'gp7-staff-transposition', load: staffTranspositionDocument },
  {
    name: 'gp7-mute-and-solo',
    load: () => {
      const doc = gp7VariantsDocument();
      const track = doc.tracks[0];
      if (track) track.mixer = { ...track.mixer, mute: true, solo: true };
      return doc;
    },
  },
];

/**
 * Loss rules of the export, on top of the Render Score's: left-hand finger 0 is not written by
 * alphaTab's GP7 writer (A49), so it is lost from the file (the Render Score keeps it); a staff
 * whose transposition differs from its track's first staff is not in the file (one per track); a
 * track both muted and soloed is written as soloed (one playback state per track).
 */
const EXPORT_LOSS_FIELDS = {
  ...LOSS_FIELDS,
  'note.effects.fingering.left': ['effects', 'fingering', 'left'],
  'staff.transpositionPitch': ['transpositionPitch'],
  'track.mixer': ['mixer'],
  // The ottava of a percussion staff is not written (display only, MHD keeps it).
  'bar.ottava': ['ottava'],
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
  'synthetic-percussion': ['bar.ottava', 'note.drumTechnique', 'note.pitch', 'track.color'],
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
  'gp7-features': [
    'beat.duration',
    'note.effects.bend',
    'note.effects.fingering.left',
    'note.effects.hammerPullOrigin',
    'staff.stringed.fretCount',
    'track.color',
  ],
  'gp7-variants': ['staff.stringed.fretCount', 'track.color'],
  'gp7-staff-transposition': [
    'staff.stringed.fretCount',
    'staff.transpositionPitch',
    'track.color',
  ],
  'gp7-mute-and-solo': ['staff.stringed.fretCount', 'track.color', 'track.mixer'],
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
    expect(normalise(right, written)).toEqual(normalise(left as unknown as MhdDocument, written));
  });
});

describe('GP7 export round trip: properties that must survive (MUSIC_ENGINE.md §4.4)', () => {
  const back = (doc: MhdDocument) => {
    const result = exportGp7(doc);
    if (!result.ok) throw new Error('export');
    const imported = importScore(result.bytes, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('GS'),
    });
    if (!imported.ok) throw new Error('reimport');
    return { result, document: imported.document };
  };

  it('a track transposition reaches every staff of a multi-staff track (GPIF: one per track)', () => {
    const { document } = back(staffTranspositionDocument());
    expect(document.tracks.map((t) => t.staves.map((s) => s.transpositionPitch ?? 0))).toEqual([
      [-12, -12],
      [-12, -12], // the second staff's 0 is not in the file; reported on export
    ]);
  });

  it('the band: both guitar staves keep their octave transposition', () => {
    const { document } = back(bandDocument());
    expect(document.tracks[0]?.staves.map((s) => s.transpositionPitch)).toEqual([-12, -12]);
  });

  it('fingering of both hands, tuning, capo, dynamics and structure survive', () => {
    const source = gp7FeatureDocument();
    const { document } = back(source);
    const guitar = document.tracks[0]?.staves[0];
    expect(guitar?.stringed).toMatchObject({ tuning: [64, 59, 55, 50, 45, 38], capo: 2 });
    expect(document.tracks[1]?.staves[0]?.stringed?.tuning).toEqual([43, 38, 33, 28, 23]);
    const chord = guitar?.bars[0]?.voices[0]?.beats[0];
    expect(chord?.notes.map((n) => n.effects?.fingering)).toEqual([
      { right: 'p' }, // left-hand 0 is not in the file (reported)
      { left: 1, right: 'i' },
      { left: 2, right: 'm' },
    ]);
    expect(chord?.dynamic).toBe('mf');
    expect(
      document.masterBars.map((m) => [m.repeatStart ?? false, m.alternateEndings ?? []]),
    ).toEqual([
      [false, []],
      [true, []],
      [false, [1]],
      [false, [2]],
      [false, []],
      [false, []],
    ]);
    expect(document.masterBars.map((m) => m.direction ?? null)).toEqual(
      source.masterBars.map((m) => m.direction ?? null),
    );
  });

  it('mute and solo: each alone survives; both together keep the solo and report the mute', () => {
    const mixed = (mute: boolean, solo: boolean) => {
      const doc = gp7VariantsDocument();
      const track = doc.tracks[0];
      if (track) track.mixer = { ...track.mixer, mute, solo };
      return back(doc);
    };
    expect(mixed(true, false).document.tracks[0]?.mixer).toMatchObject({ mute: true, solo: false });
    expect(mixed(false, true).document.tracks[0]?.mixer).toMatchObject({ mute: false, solo: true });
    const both = mixed(true, true);
    expect(both.document.tracks[0]?.mixer).toMatchObject({ mute: false, solo: true });
    expect(both.result.diagnostics.filter((d) => d.feature === 'track.mixer')).toEqual([
      expect.objectContaining({ code: 'unsupported', severity: 'warning', location: { track: 0 } }),
    ]);
  });

  it('a track bank survives without a reported loss on re-import', () => {
    const { document } = back(gp7VariantsDocument());
    expect(document.tracks[0]?.instrument).toMatchObject({ midiProgram: 27, bank: 8 });
  });
});
