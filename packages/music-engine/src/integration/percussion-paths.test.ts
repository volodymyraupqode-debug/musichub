// One percussion document through every path MusicHub has (ADR-0002 A1, A12, A44–A48; MUSIC_ENGINE.md
// §3.2, §4.1b, §4.4): Render Score, Playback Score MIDI, NoteEvents, GP7 export and its re-import,
// and the Render Score round trip. The snare keys are the regression guard for the open rimshot
// decision: alphaTab 1.9.0 has one rimshot articulation (91, "Snare (rim shot)", sounding GM 38)
// and none for GM 40, so 40 + rimshot stays a plain GM 40 everywhere with a warning, and a plain
// GM 40 is never changed (ADR-0002 A6: rimshot on GM 40 is an open owner decision).
import type * as alphaTab from '@coderline/alphatab';
import type { MhdDocument, Note } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { importScore } from '../import/index.js';
import { fromAlphaTab } from '../import/from-alphatab.js';
import { exportGp7 } from '../export/gp7.js';
import { buildNoteEvents } from '../playback/note-events.js';
import { toPlaybackScore } from '../playback/to-playback-score.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { notes, renderMidi } from '../test-support/playback-midi.js';

/** Snares first (plain 40, 40 + rimshot, 38 + rimshot, plain 38), then other kit pieces. */
function kit(): MhdDocument {
  const b = createBuilder('PP');
  const drum = (pitch: number, drumTechnique?: Note['drumTechnique']) =>
    b.beat([b.note(drumTechnique ? { pitch, drumTechnique } : { pitch })]);
  return b.document(
    [b.firstBar(), b.masterBar()],
    [
      b.track(
        'Drums',
        [
          b.staff([
            b.bar([[drum(40), drum(40, 'rimshot'), drum(38, 'rimshot'), drum(38)]]),
            b.bar([[drum(37), drum(36), drum(42, 'halfOpen'), drum(46)]]),
          ]),
        ],
        { instrument: { family: 'drums', midiProgram: 0, percussion: true } },
      ),
    ],
  );
}

const MHD_KEYS = [40, 40, 38, 38, 37, 36, 42, 46];
const doc = kit();
const ids =
  doc.tracks[0]?.staves[0]?.bars.flatMap((bar) =>
    (bar.voices[0]?.beats ?? []).map((beat) => beat.notes[0]?.id ?? ''),
  ) ?? [];
const RIMSHOT_ON_40 = ids[1];
const HALF_OPEN_42 = ids[6];

function scoreNotes(score: alphaTab.model.Score) {
  const track = score.tracks[0];
  if (!track) throw new Error('no track');
  return track.staves[0]?.bars.flatMap((bar) =>
    (bar.voices[0]?.beats ?? []).map((beat) => {
      const note = beat.notes[0];
      const articulation = note
        ? track.percussionArticulations[note.percussionArticulation]
        : undefined;
      return { id: articulation?.id, key: articulation?.outputMidiNumber };
    }),
  );
}

function techniques(document: MhdDocument) {
  return document.tracks[0]?.staves[0]?.bars.flatMap((bar) =>
    (bar.voices[0]?.beats ?? []).map((beat) => {
      const note = beat.notes[0];
      return [note?.pitch, note?.drumTechnique];
    }),
  );
}

describe('percussion through every path (rimshot on GM 40 stays a plain 40, reported)', () => {
  it('Render Score: 40 and 40 + rimshot use the electric snare hit; 38 + rimshot uses 91', () => {
    const render = toAlphaTab(doc);
    if (!render.ok) throw new Error('render');
    expect(scoreNotes(render.score)).toEqual([
      { id: 40, key: 40 },
      { id: 40, key: 40 },
      { id: 91, key: 38 },
      { id: 38, key: 38 },
      { id: 37, key: 37 },
      { id: 36, key: 36 },
      { id: 92, key: 46 }, // A12: one half-open articulation, sounding 46
      { id: 46, key: 46 },
    ]);
    const drumTechnique = render.diagnostics.filter((d) => d.feature === 'note.drumTechnique');
    expect(drumTechnique.map((d) => [d.code, d.severity, d.aspect, d.mhdIds])).toEqual([
      ['unsupported', 'warning', 'all', [RIMSHOT_ON_40]],
    ]);
    expect(render.diagnostics.filter((d) => d.feature === 'note.pitch')).toEqual([
      expect.objectContaining({ code: 'approximated', severity: 'info', mhdIds: [HALF_OPEN_42] }),
    ]);
  });

  it('Playback Score MIDI: 40 + rimshot sounds as GM 40, never as the rimshot on 38', () => {
    const playback = toPlaybackScore(doc);
    if (!playback.ok) throw new Error('playback');
    const keys = notes(renderMidi(playback.score).file).map((note) => note.key);
    expect(keys).toEqual([40, 40, 38, 38, 37, 36, 46, 46]);
    // §4.1c: Playback Score diagnostics are playback policy only; the Render Score's warning has
    // aspect `all`, so it covers the sound as well as the notation, and is not repeated here.
    expect(playback.diagnostics.some((d) => d.feature === 'note.drumTechnique')).toBe(false);
  });

  it('NoteEvents keep the MHD keys (A12), so 40 + rimshot and plain 40 are both 40', () => {
    const result = buildNoteEvents(doc);
    if (!result.ok) throw new Error('events');
    expect(result.events.map((event) => event.pitch)).toEqual(MHD_KEYS);
    expect(result.events.map((event) => event.noteId)).toEqual(ids);
  });

  it('GP7 export: the loss is reported once; re-import gives plain 40 and keeps 38 + rimshot', () => {
    const result = exportGp7(doc);
    if (!result.ok) throw new Error('export');
    expect(
      result.diagnostics
        .filter((d) => d.feature === 'note.drumTechnique')
        .map((d) => [d.code, d.severity, d.aspect, d.mhdIds]),
    ).toEqual([['unsupported', 'warning', 'export', [RIMSHOT_ON_40]]]);
    const back = importScore(result.bytes, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('PB'),
    });
    if (!back.ok) throw new Error('reimport');
    expect(techniques(back.document)).toEqual([
      [40, undefined],
      [40, undefined],
      [38, 'rimshot'],
      [38, undefined],
      [37, undefined],
      [36, undefined],
      [46, 'halfOpen'], // A12: 42 + halfOpen comes back as 46 + halfOpen (reported on export)
      [46, undefined],
    ]);
  });

  it('Render Score round trip: the same as the GP7 re-import', () => {
    const render = toAlphaTab(doc);
    if (!render.ok) throw new Error('render');
    const back = fromAlphaTab(render.score, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('PR'),
    });
    if (!back.ok) throw new Error('reimport');
    expect(techniques(back.document)).toEqual([
      [40, undefined],
      [40, undefined],
      [38, 'rimshot'],
      [38, undefined],
      [37, undefined],
      [36, undefined],
      [46, 'halfOpen'],
      [46, undefined],
    ]);
  });
});
