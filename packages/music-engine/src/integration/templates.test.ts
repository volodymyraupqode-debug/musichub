// Composition templates through the engine (MUSIC_ENGINE.md §3.4a): every catalog document is a
// canonical MHD document that the existing paths take as they take any other — the Render Score,
// the GP7, MIDI and alphaTex exports and, for alphaTex, the app's own import of the text. The
// results are pinned per template, so a change in any of these paths is seen here. These are
// alphaTab-internal round trips, not evidence that another application reads the files.
import { COMPOSITION_TEMPLATES, createDocumentFromTemplate } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { exportAlphaTex, exportGp7, exportMidi, importScore } from '../index.js';
import { renderScoreOf } from '../render/to-alphatab.js';
import { validateForConversion } from '../render/validated.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';

const errorsOf = (r: { diagnostics: readonly { severity: string; feature: string }[] }) =>
  r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.feature);

/** Templates whose GP7 export writes no track: none of their tracks has strings or drums (A45). */
const GP7_NOTHING_TO_WRITE = new Set(['blank', 'piano', 'string-quartet']);
/**
 * The alphaTex export refuses the string quartet as generated (rests only): alphaTab 1.9.0's alphaTex
 * reader gives a violin, viola or cello staff with no notes its instrument's default tuning, so it
 * would read a stringed staff back. Its verification sees the difference (MUSIC_ENGINE.md §4.6).
 */
const ALPHATEX_REFUSED = new Set(['string-quartet']);

describe.each(COMPOSITION_TEMPLATES.map((t) => [t.id] as const))('template %s', (id) => {
  const created = createDocumentFromTemplate(id, {
    documentId: DOCUMENT_ID,
    generateId: sequentialIds('TP'),
  });
  if (!created.ok) throw new Error(JSON.stringify(created.error));
  const doc = created.document;
  const before = JSON.stringify(doc);

  it('converts to a Render Score with no warning or error', () => {
    const checked = validateForConversion(doc);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const render = renderScoreOf(checked.validated);
    expect(render.ok).toBe(true);
    if (!render.ok) return;
    expect(render.score.tracks.map((t) => t.name)).toEqual(doc.tracks.map((t) => t.name));
    expect(render.score.masterBars).toHaveLength(doc.masterBars.length);
    expect(render.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  });

  it('exports to MIDI (the rests give a file with no notes)', () => {
    const midi = exportMidi(doc);
    expect(midi.ok).toBe(true);
    expect(errorsOf(midi)).toEqual([]);
  });

  it('exports to GP7 as the GP7 export rules say', () => {
    const gp7 = exportGp7(doc);
    expect(gp7.ok).toBe(!GP7_NOTHING_TO_WRITE.has(id));
    // A track without strings or drums is left out with a warning, never written as a guitar.
    const leftOut = gp7.diagnostics.filter((d) => d.feature === 'staff.stringed').length;
    const withoutStrings = doc.tracks.filter(
      (t) => !t.instrument.percussion && t.staves.some((s) => !s.stringed),
    ).length;
    expect(leftOut).toBe(withoutStrings);
  });

  it('exports to alphaTex and reads back with the same tracks, tunings and bars', () => {
    const tex = exportAlphaTex(doc);
    if (ALPHATEX_REFUSED.has(id)) {
      expect(tex.ok).toBe(false);
      expect(errorsOf(tex)).toEqual(['document']);
      expect(tex.diagnostics.find((d) => d.severity === 'error')?.detail).toMatch(/tuning \[\] →/);
      return;
    }
    expect(tex.ok).toBe(true);
    if (!tex.ok) return;
    expect(tex.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    const back = importScore(new TextEncoder().encode(tex.text), {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('RB'),
    });
    if (!back.ok) throw new Error(JSON.stringify(back.diagnostics));
    const shape = (d: typeof doc) =>
      d.tracks.map((t) => ({
        name: t.name,
        program: t.instrument.midiProgram,
        percussion: t.instrument.percussion,
        staves: t.staves.map((s) => ({
          tuning: s.stringed?.tuning ?? null,
          bars: s.bars.length,
          beats: s.bars.map((b) => b.voices[0]?.beats.map((beat) => [beat.rest, beat.duration])),
        })),
      }));
    expect(shape(back.document)).toEqual(shape(doc));
    expect(back.document.masterBars[0]).toMatchObject({
      timeSignature: doc.masterBars[0]?.timeSignature,
      keySignature: doc.masterBars[0]?.keySignature,
      tempoChanges: doc.masterBars[0]?.tempoChanges,
    });
  });

  it('is not changed by any of these paths', () => {
    expect(JSON.stringify(doc)).toBe(before);
  });
});
