// alphaTex export (MUSIC_ENGINE.md §4.6): the result contract, the loss policy (what is refused,
// what is reported), determinism, input immutability and the verification step. The round trip of
// the whole corpus is `alphatex-round-trip.test.ts`. alphaTab 1.9.0 writes and reads every text
// here: these are internal round trips, not evidence that another alphaTex reader accepts it.
import type { MhdDocument, Note } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import * as engine from '../index.js';
import { importScore } from '../import/index.js';
import { exportGp7 } from './gp7.js';
import { exportMidi } from './midi.js';
import {
  gp7FeatureDocument,
  gp7VariantsDocument,
  guitarEndingsDocument,
} from '../test-support/export-synthetic.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { endingsDocument, percussionDocument } from '../test-support/render-synthetic.js';
import { performanceDocument } from '../test-support/s3-documents.js';
import { exportAlphaTex } from './alphatex.js';
import { defaultTexSerializer, exportAlphaTexWith, MAX_TEX_ENDING } from './alphatex-pipeline.js';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function exported(input: unknown) {
  const result = exportAlphaTex(input);
  if (!result.ok) throw new Error(`not exported: ${JSON.stringify(result.diagnostics)}`);
  return result;
}

function reimported(text: string) {
  const result = importScore(new TextEncoder().encode(text), {
    documentId: DOCUMENT_ID,
    generateId: sequentialIds('RT'),
  });
  if (!result.ok) throw new Error(`not reimported: ${JSON.stringify(result.diagnostics)}`);
  return result.document;
}

const inputNamed = (prefix: string) => {
  const input = RENDER_INPUTS.find((candidate) => candidate.name.startsWith(prefix));
  if (!input) throw new Error(`no input ${prefix}`);
  return input.load();
};

const errorsOf = (result: { diagnostics: readonly Diagnostic[] }): Diagnostic[] =>
  result.diagnostics.filter((d) => d.severity === 'error');

/** One piano bar of four quarter notes (C4). */
function minimalDocument(): MhdDocument {
  const b = createBuilder('MN');
  return b.document([b.firstBar()], [b.track('Piano', [b.staff([b.bar([b.quarters(60)])])])]);
}

const notes = (doc: MhdDocument): Note[] =>
  doc.tracks.flatMap((t) =>
    t.staves.flatMap((s) =>
      s.bars.flatMap((b) => b.voices.flatMap((v) => v.beats.flatMap((beat) => beat.notes))),
    ),
  );

describe('exportAlphaTex: the result', () => {
  it('is in the public API, with no alphaTab type', () => {
    expect(engine.exportAlphaTex).toBe(exportAlphaTex);
  });

  it('writes a minimal document as alphaTex text, with its title, track and notes', () => {
    const result = exported(minimalDocument());
    expect(result.format).toBe('alphatex');
    expect(typeof result.text).toBe('string');
    expect(result.text.startsWith('\\title "Synthetic"\n')).toBe(true);
    expect(result.text).toContain('\\track ("Piano" "Piano")');
    expect(result.text).toContain('\\ts (4 4)');
    expect(result.text).toContain('\\tempo 120');
    expect(result.text.match(/C4\.4/g)).toHaveLength(4);
    expect(errorsOf(result)).toEqual([]);
    expect(result.issues).toEqual([]);
  });

  it('writes a document of rests only (no notes) and reads it back as rests', () => {
    const b = createBuilder('EM');
    const doc = b.document(
      [b.firstBar(), b.masterBar()],
      [b.track('Piano', [b.staff([b.bar([[b.rest(1)]]), b.bar([[b.rest(1)]])])])],
    );
    const result = exported(doc);
    expect(result.text.match(/r\.1/g)).toHaveLength(2);
    const back = reimported(result.text);
    expect(back.masterBars).toHaveLength(2);
    expect(notes(back)).toEqual([]);
  });

  it('refuses an invalid document, with its validation issues and no text', () => {
    const result = exportAlphaTex({ format: 'musichub', schemaVersion: 1 });
    expect(result.ok).toBe(false);
    expect('text' in result).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: 'invalid-document', severity: 'error', aspect: 'export' }),
    ]);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(exportAlphaTex(null).ok).toBe(false);
    expect(exportAlphaTex('\\title "x"').ok).toBe(false);
  });
});

describe('exportAlphaTex: determinism and immutability', () => {
  it('gives the same text for the same document, also after other exports', () => {
    const first = exported(gp7FeatureDocument()).text;
    exportGp7(gp7FeatureDocument());
    exportMidi(gp7FeatureDocument());
    exported(inputNamed('musicxml-mx04-'));
    const second = exported(gp7FeatureDocument()).text;
    expect(second).toBe(first);
    expect(exported(gp7FeatureDocument()).diagnostics).toEqual(
      exported(gp7FeatureDocument()).diagnostics,
    );
  });

  it('never changes its input: a deep-frozen document is exported', () => {
    for (const load of [gp7FeatureDocument, () => inputNamed('synthetic-slurs')]) {
      const doc = load();
      const before = JSON.stringify(doc);
      expect(exportAlphaTex(deepFreeze(doc)).ok).toBe(true);
      expect(JSON.stringify(doc)).toBe(before);
    }
  });

  it('never changes a refused input either', () => {
    const doc = deepFreeze(gp7VariantsDocument());
    const before = JSON.stringify(doc);
    expect(exportAlphaTex(doc).ok).toBe(false);
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('returns fresh diagnostics: changing one result does not change the next', () => {
    const first = exported(minimalDocument());
    first.diagnostics.length = 0;
    expect(exported(minimalDocument()).diagnostics.length).toBeGreaterThan(0);
  });
});

describe('exportAlphaTex: refused constructs (no text)', () => {
  it(`accepts endings up to ${MAX_TEX_ENDING} and keeps them`, () => {
    const result = exported(guitarEndingsDocument(MAX_TEX_ENDING));
    const back = reimported(result.text);
    expect(back.masterBars[1]?.alternateEndings).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(back.masterBars[2]?.alternateEndings).toEqual([8]);
    expect(back.masterBars[1]?.repeatEnd).toEqual({ count: 8 });
  });

  it(`refuses an ending above ${MAX_TEX_ENDING}, naming the master bar`, () => {
    for (const doc of [endingsDocument(9), endingsDocument(10), guitarEndingsDocument(31)]) {
      const result = exportAlphaTex(doc);
      expect(result.ok).toBe(false);
      const errors = errorsOf(result);
      expect(errors.map((d) => d.feature)).toEqual(
        expect.arrayContaining(['masterBar.alternateEndings']),
      );
      for (const error of errors) {
        expect(error).toMatchObject({ code: 'unsupported', aspect: 'export' });
      }
      const ids = errors.flatMap((d) => d.mhdIds);
      // Every bar with an ending above 8 is named, and only those.
      const high = doc.masterBars
        .filter((m) => (m.alternateEndings ?? []).some((e) => e > MAX_TEX_ENDING))
        .map((m) => m.id);
      expect(ids.sort()).toEqual(high.sort());
      expect(high).toContain(doc.masterBars[2]?.id);
    }
  });

  it('refuses drum keys without a built-in kit piece, naming each note; built-in keys pass', () => {
    const doc = percussionDocument();
    const result = exportAlphaTex(doc);
    expect(result.ok).toBe(false);
    const errors = errorsOf(result);
    expect(errors.map((d) => d.feature)).toEqual(['note.pitch', 'note.pitch']);
    const custom = notes(doc).filter((note) => note.pitch === 27 || note.pitch === 91);
    expect(errors.flatMap((d) => d.mhdIds).sort()).toEqual(custom.map((n) => n.id).sort());
    expect(errors.map((d) => d.detail).join(' ')).toMatch(/drum key 27.*drum key 91/);

    // The same kit without keys 27 and 91 is written and read back with the same keys.
    const kit = percussionDocument();
    for (const track of kit.tracks)
      for (const staff of track.staves)
        for (const bar of staff.bars)
          for (const voice of bar.voices)
            for (const beat of voice.beats)
              for (const note of beat.notes)
                if (note.pitch === 27 || note.pitch === 91) note.pitch = 38;
    const written = exported(kit);
    // A12: alphaTab has one half-open hi-hat (GM 46); 42 + halfOpen is reported as approximated
    // by the Render Score and reads back as 46. Every other key is kept.
    const approximated = written.diagnostics.filter(
      (d) => d.feature === 'note.pitch' && d.code === 'approximated',
    );
    const halfOpen42 = notes(kit).filter((n) => n.pitch === 42 && n.drumTechnique === 'halfOpen');
    expect(approximated.flatMap((d) => d.mhdIds)).toEqual(halfOpen42.map((n) => n.id));
    const keys = (d: MhdDocument) =>
      notes(d).map((n) => (n.pitch === 42 && n.drumTechnique === 'halfOpen' ? 46 : n.pitch));
    expect(notes(reimported(written.text)).map((n) => n.pitch)).toEqual(keys(kit));
  });

  it('refuses a natural harmonic touched at another fret; at the note fret it is written', () => {
    const doc = gp7VariantsDocument();
    const result = exportAlphaTex(doc);
    expect(result.ok).toBe(false);
    const errors = errorsOf(result);
    expect(errors.map((d) => d.feature)).toEqual(['note.effects.harmonic']);
    const harmonic = notes(doc).find(
      (n) => n.effects?.harmonic?.type === 'natural' && n.effects.harmonic.fret !== n.fret,
    );
    expect(errors[0]?.mhdIds).toEqual([harmonic?.id]);

    const atFret = gp7VariantsDocument();
    for (const note of notes(atFret)) {
      const h = note.effects?.harmonic;
      if (h?.type === 'natural' && note.fret !== undefined) h.fret = note.fret;
    }
    const back = reimported(exported(atFret).text);
    expect(notes(back).some((n) => n.effects?.harmonic?.type === 'natural')).toBe(true);
  });
});

describe('exportAlphaTex: reported losses (text written)', () => {
  it('reports left-hand finger 0 per note and keeps fingers 1–5', () => {
    const doc = gp7FeatureDocument();
    const result = exported(doc);
    const zero = notes(doc).filter((n) => n.effects?.fingering?.left === 0);
    const lost = result.diagnostics.filter((d) => d.feature === 'note.effects.fingering.left');
    expect(zero.length).toBeGreaterThan(0);
    expect(lost.map((d) => d.mhdIds)).toEqual(zero.map((n) => [n.id]));
    for (const d of lost) expect(d.severity).toBe('warning');
    const fingers = notes(reimported(result.text))
      .map((n) => n.effects?.fingering?.left)
      .filter((f) => f !== undefined);
    expect(fingers).toEqual(expect.arrayContaining([1, 2]));
    expect(fingers).not.toContain(0);
  });

  it('reports spellings once per track and keeps the pitches', () => {
    const doc = inputNamed('synthetic-transposing');
    const result = exported(doc);
    // The export's own diagnostic (one per track); the Render Score adds its own for a spelling
    // that does not match the pitch.
    const spelled = result.diagnostics.filter(
      (d) => d.feature === 'note.spelling' && d.detail.includes('is not in the alphaTex'),
    );
    expect(spelled).toHaveLength(1);
    expect(spelled.length).toBeGreaterThan(0);
    for (const d of spelled) expect(d).toMatchObject({ severity: 'warning', aspect: 'export' });
    expect(spelled.flatMap((d) => d.mhdIds).sort()).toEqual(
      notes(doc)
        .filter((n) => n.spelling)
        .map((n) => n.id)
        .sort(),
    );
    expect(notes(reimported(result.text)).map((n) => n.pitch)).toEqual(
      notes(doc).map((n) => n.pitch),
    );
  });

  it('leaves out slurs between voices or staves and keeps the slurs inside one voice', () => {
    const doc = inputNamed('synthetic-slurs');
    const result = exported(doc);
    const left = result.diagnostics.filter(
      (d) => d.feature === 'track.slurs' && d.detail.includes('left out of the alphaTex'),
    );
    const slurs = doc.tracks[0]?.slurs ?? [];
    const voiceOf = new Map<string, string>();
    doc.tracks.forEach((t, ti) =>
      t.staves.forEach((s, si) =>
        s.bars.forEach((b) =>
          b.voices.forEach((v, vi) =>
            v.beats.forEach((beat) =>
              beat.notes.forEach((n) => voiceOf.set(n.id, `${ti}/${si}/${vi}`)),
            ),
          ),
        ),
      ),
    );
    const crossing = slurs.filter((s) => voiceOf.get(s.from) !== voiceOf.get(s.to));
    expect(crossing.length).toBe(3); // voice 2 → voice 1, and two lower → upper staff
    expect(left.map((d) => d.mhdIds)).toEqual(crossing.map((s) => [s.id, s.from, s.to]));
    for (const d of left) expect(d.severity).toBe('warning');
    // Slurs inside one voice that the Render Score can hold come back.
    expect(reimported(result.text).tracks[0]?.slurs?.length ?? 0).toBeGreaterThan(0);
  });
});

describe('exportAlphaTex: verification by alphaTab’s reader', () => {
  it('fails when the writer throws', () => {
    const result = exportAlphaTexWith(minimalDocument(), () => {
      throw new Error('boom');
    });
    expect(result.ok).toBe(false);
    expect(errorsOf(result)).toEqual([
      expect.objectContaining({ code: 'export-failed', aspect: 'export', feature: 'document' }),
    ]);
    expect(errorsOf(result)[0]?.detail).toContain('boom');
  });

  it('fails when alphaTab cannot read the text', () => {
    const result = exportAlphaTexWith(minimalDocument(), () => '\\track { ( . ');
    expect(result.ok).toBe(false);
    expect(errorsOf(result)[0]).toMatchObject({ code: 'export-failed' });
    expect(errorsOf(result)[0]?.detail).toMatch(/cannot read/);
  });

  it('fails when alphaTab would read a different score, naming the note', () => {
    const doc = minimalDocument();
    const result = exportAlphaTexWith(doc, (score, settings) => {
      const text = defaultTexSerializer(score, settings);
      const last = text.lastIndexOf('C4.4');
      return `${text.slice(0, last)}D4.4${text.slice(last + 4)}`;
    });
    expect(result.ok).toBe(false);
    const [error] = errorsOf(result);
    expect(error).toMatchObject({ code: 'export-failed', feature: 'document' });
    expect(error?.detail).toMatch(/would read a different score.*beat 4.*pitch 60 → 62/);
    expect(error?.mhdIds).toEqual([notes(doc)[3]?.id]);
  });

  it('passes with the default writer (the export itself)', () => {
    const result = exportAlphaTexWith(minimalDocument(), defaultTexSerializer);
    expect(result).toEqual(exportAlphaTex(minimalDocument()));
  });
});

describe('exportAlphaTex: coverage read back by the app import', () => {
  it('keeps several voices and staves (mx04)', () => {
    const doc = inputNamed('musicxml-mx04-');
    const back = reimported(exported(doc).text);
    const shape = (d: MhdDocument) =>
      d.tracks.map((t) => t.staves.map((s) => s.bars.map((b) => b.voices.length)));
    expect(shape(back)).toEqual(shape(doc));
    expect(notes(back).map((n) => n.pitch)).toEqual(notes(doc).map((n) => n.pitch));
  });

  it('keeps repeats, endings and navigation (mx07)', () => {
    const doc = inputNamed('musicxml-mx07-');
    const back = reimported(exported(doc).text);
    const structure = (d: MhdDocument) =>
      d.masterBars.map((m) => [m.repeatStart, m.repeatEnd, m.alternateEndings, m.direction]);
    expect(structure(back)).toEqual(structure(doc));
  });

  it('keeps several tracks with their instruments and tuning, capo and guitar effects', () => {
    const doc = gp7FeatureDocument();
    const back = reimported(exported(doc).text);
    expect(back.tracks.map((t) => [t.name, t.instrument.midiProgram])).toEqual(
      doc.tracks.map((t) => [t.name, t.instrument.midiProgram]),
    );
    expect(back.tracks.map((t) => t.staves.map((s) => s.stringed?.tuning))).toEqual(
      doc.tracks.map((t) => t.staves.map((s) => s.stringed?.tuning)),
    );
    expect(back.tracks[0]?.staves[0]?.stringed?.capo).toBe(2);
    const effects = (d: MhdDocument) =>
      notes(d).map((n) => [
        n.string,
        n.fret,
        n.effects?.palmMute,
        n.effects?.letRing,
        n.effects?.vibrato,
      ]);
    expect(effects(back)).toEqual(effects(doc));
  });

  it('exports a large document (300 bars, 8 tracks)', () => {
    const doc = performanceDocument(300);
    const result = exported(doc);
    expect(result.text.length).toBeGreaterThan(100_000);
    expect(reimported(result.text).masterBars).toHaveLength(300);
  }, 60_000);
});
