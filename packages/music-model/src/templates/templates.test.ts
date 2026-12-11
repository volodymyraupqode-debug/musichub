// Composition templates (MUSIC_ENGINE.md §3.4a): the catalog and `createDocumentFromTemplate`.
import { describe, expect, it } from 'vitest';
import { DOCUMENT_ID_PATTERN, MHD_ID_PATTERN, validateDocument } from '../index.js';
import type { Beat, Duration, MhdDocument } from '../schema/document.js';
import { durationTicks, barTicks, add, ZERO, compare } from '../validate/rational.js';
import {
  COMPOSITION_TEMPLATES,
  TEMPLATE_CATEGORIES,
  getTemplate,
  type CompositionTemplate,
} from './catalog.js';
import { barRests, createDocumentFromTemplate, type TemplateOptions } from './create.js';

const DOC_ID = '0195f2a4-7c3e-7a10-9b2d-000000000001';

/** Deterministic, unique 12-character base62 ids: `T00000000001`, … */
function counterIds(prefix = 'T'): () => string {
  let n = 0;
  return () => `${prefix}${String(++n).padStart(11, '0')}`;
}

function create(id: string, options: TemplateOptions = {}): MhdDocument {
  const result = createDocumentFromTemplate(id, {
    documentId: DOC_ID,
    generateId: counterIds(),
    ...options,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.document;
}

const objectsOf = (value: unknown, out = new Set<object>()): Set<object> => {
  if (value !== null && typeof value === 'object') {
    out.add(value);
    for (const child of Object.values(value)) objectsOf(child, out);
  }
  return out;
};

describe('template catalog', () => {
  it('has stable ids, in display order', () => {
    expect(COMPOSITION_TEMPLATES.map((t) => t.id)).toEqual([
      'blank',
      'guitar-electric',
      'guitar-acoustic',
      'guitar-drop-d',
      'guitar-classical',
      'guitar-seven-string',
      'bass-four-string',
      'bass-five-string',
      'drums',
      'band-guitar-bass',
      'band-power-trio',
      'band-two-guitars',
      'band-rock-keys',
      'piano',
      'voice-and-guitar',
      'string-quartet',
    ]);
    for (const t of COMPOSITION_TEMPLATES) {
      expect(t.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(t.version).toBe(1);
      expect(getTemplate(t.id)).toBe(t);
    }
    expect(getTemplate('nope')).toBeUndefined();
  });

  it('has complete metadata: unique names, descriptions, a known category, at least one track', () => {
    const names = COMPOSITION_TEMPLATES.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    const categories = TEMPLATE_CATEGORIES.map((c) => c.id);
    for (const t of COMPOSITION_TEMPLATES) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.description.endsWith('.')).toBe(true);
      expect(categories).toContain(t.category);
      expect(t.tracks.length).toBeGreaterThan(0);
      for (const track of t.tracks) {
        expect(track.name.length).toBeGreaterThan(0);
        expect(track.instrumentName.length).toBeGreaterThan(0);
        for (const staff of track.staves) {
          if (staff.stringed) expect(staff.stringed.tuningName.length).toBeGreaterThan(0);
        }
      }
    }
    // Every category has a template; only the blank category has the blank template.
    for (const category of categories) {
      expect(COMPOSITION_TEMPLATES.some((t) => t.category === category)).toBe(true);
    }
    expect(COMPOSITION_TEMPLATES.filter((t) => t.category === 'blank').map((t) => t.id)).toEqual([
      'blank',
    ]);
  });

  it('has no two templates that differ only in their names or description', () => {
    const configuration = (t: CompositionTemplate) =>
      JSON.stringify({
        tempo: t.tempo,
        timeSignature: t.timeSignature,
        keySignature: t.keySignature,
        tracks: t.tracks.map((track) => ({
          instrument: track.instrument,
          staves: track.staves.map((staff) => ({ ...staff, stringed: staff.stringed?.tuning })),
        })),
      });
    const seen = new Map<string, string>();
    for (const t of COMPOSITION_TEMPLATES) {
      const key = configuration(t);
      expect(seen.get(key), `${t.id} duplicates ${seen.get(key)}`).toBeUndefined();
      seen.set(key, t.id);
    }
  });

  it('is deeply frozen', () => {
    expect(Object.isFrozen(COMPOSITION_TEMPLATES)).toBe(true);
    for (const object of objectsOf(COMPOSITION_TEMPLATES))
      expect(Object.isFrozen(object)).toBe(true);
    for (const object of objectsOf(TEMPLATE_CATEGORIES)) expect(Object.isFrozen(object)).toBe(true);
  });

  it('configures each instrument as its name says', () => {
    const tracksOf = (id: string) => getTemplate(id)?.tracks ?? [];
    const staffOf = (id: string, track = 0) => tracksOf(id)[track]?.staves[0];
    const E_STANDARD = [64, 59, 55, 50, 45, 40];
    expect(staffOf('guitar-electric')?.stringed?.tuning).toEqual(E_STANDARD);
    expect(tracksOf('guitar-electric')[0]?.instrument).toEqual({
      family: 'guitar',
      midiProgram: 27,
      percussion: false,
    });
    expect(tracksOf('guitar-acoustic')[0]?.instrument.midiProgram).toBe(25);
    expect(staffOf('guitar-drop-d')?.stringed).toMatchObject({
      tuning: [64, 59, 55, 50, 45, 38],
      tuningName: 'Drop D',
    });
    expect(staffOf('guitar-classical')).toMatchObject({
      display: { standard: true, tab: false },
      stringed: { tuning: E_STANDARD },
    });
    expect(tracksOf('guitar-classical')[0]?.instrument.midiProgram).toBe(24);
    expect(staffOf('guitar-seven-string')?.stringed?.tuning).toEqual([...E_STANDARD, 35]);
    expect(staffOf('bass-four-string')?.stringed?.tuning).toEqual([43, 38, 33, 28]);
    expect(staffOf('bass-five-string')?.stringed?.tuning).toEqual([43, 38, 33, 28, 23]);
    for (const id of ['guitar-electric', 'guitar-drop-d', 'bass-four-string']) {
      expect(staffOf(id)?.transpositionPitch).toBe(-12);
      expect(staffOf(id)?.stringed?.capo).toBe(0);
    }
    expect(tracksOf('drums')[0]?.instrument).toEqual({
      family: 'drums',
      midiProgram: 0,
      percussion: true,
    });
    expect(staffOf('drums')?.clef).toBe('neutral');
    expect(tracksOf('band-guitar-bass').map((t) => t.instrument.family)).toEqual([
      'guitar',
      'bass',
    ]);
    expect(tracksOf('band-power-trio').map((t) => t.instrument.family)).toEqual([
      'guitar',
      'bass',
      'drums',
    ]);
    expect(tracksOf('band-two-guitars').map((t) => [t.name, t.pan])).toEqual([
      ['Rhythm guitar', -0.4],
      ['Lead guitar', 0.4],
      ['Bass', 0],
      ['Drums', 0],
    ]);
    expect(tracksOf('band-rock-keys').map((t) => t.instrument.family)).toEqual([
      'guitar',
      'guitar',
      'bass',
      'drums',
      'piano',
    ]);
    expect(tracksOf('piano')[0]?.staves.map((s) => [s.clef, s.hand])).toEqual([
      ['G2', 'right'],
      ['F4', 'left'],
    ]);
    expect(
      tracksOf('string-quartet').map((t) => [t.name, t.instrument.midiProgram, t.staves[0]?.clef]),
    ).toEqual([
      ['Violin I', 40, 'G2'],
      ['Violin II', 40, 'G2'],
      ['Viola', 41, 'C3'],
      ['Cello', 42, 'F4'],
    ]);
    expect(tracksOf('voice-and-guitar').map((t) => t.instrument.family)).toEqual([
      'vocals',
      'guitar',
    ]);
    expect(getTemplate('guitar-drop-d')?.keySignature).toEqual({ fifths: 2, mode: 'major' });
  });
});

describe('createDocumentFromTemplate', () => {
  describe.each(COMPOSITION_TEMPLATES.map((t) => [t.id, t] as const))('%s', (id, template) => {
    const result = createDocumentFromTemplate(id, { documentId: DOC_ID, generateId: counterIds() });

    it('is a valid MHD document with no issue at all', () => {
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.issues).toEqual([]);
      expect(result.template).toEqual({ id, version: 1 });
      const validation = validateDocument(result.document);
      expect(validation).toMatchObject({ valid: true, issues: [] });
    });

    it('has the template’s tracks, instruments, staves, tuning and document defaults', () => {
      if (!result.ok) throw new Error('not created');
      const doc = result.document;
      expect(doc.format).toBe('musichub');
      expect(doc.schemaVersion).toBe(1);
      expect(doc.id).toBe(DOC_ID);
      expect(doc.meta).toEqual({ title: 'Untitled composition' });
      expect(doc.masterBars).toHaveLength(template.barCount);
      expect(doc.masterBars[0]).toMatchObject({
        timeSignature: template.timeSignature,
        keySignature: template.keySignature,
        tempoChanges: [{ position: [0, 1], bpm: template.tempo }],
      });
      for (const masterBar of doc.masterBars.slice(1))
        expect(Object.keys(masterBar)).toEqual(['id']);
      expect(doc.tracks).toHaveLength(template.tracks.length);
      doc.tracks.forEach((track, index) => {
        const source = template.tracks[index];
        expect(track.name).toBe(source?.name);
        expect(track.color).toBe(`track.${index + 1}`);
        expect(track.instrument).toEqual(source?.instrument);
        expect(track.mixer).toEqual({
          volume: source?.volume,
          pan: source?.pan,
          mute: false,
          solo: false,
        });
        expect(track.slurs).toBeUndefined();
        track.staves.forEach((staff, s) => {
          const staffSource = source?.staves[s];
          expect(staff.display).toEqual(staffSource?.display);
          expect(staff.stringed).toEqual(
            staffSource?.stringed && {
              tuning: staffSource.stringed.tuning,
              capo: staffSource.stringed.capo,
              fretCount: staffSource.stringed.fretCount,
            },
          );
          expect(staff.transpositionPitch).toBe(staffSource?.transpositionPitch);
          expect(staff.hand).toBe(staffSource?.hand);
          expect(staff.bars).toHaveLength(template.barCount);
          expect(staff.bars[0]?.clef).toBe(staffSource?.clef);
          for (const bar of staff.bars.slice(1)) expect(bar.clef).toBeUndefined();
        });
      });
    });

    it('holds rests only, filling every bar exactly', () => {
      if (!result.ok) throw new Error('not created');
      const length = barTicks(template.timeSignature);
      for (const track of result.document.tracks)
        for (const staff of track.staves)
          for (const bar of staff.bars) {
            expect(bar.voices).toHaveLength(1);
            const beats = bar.voices[0]?.beats ?? [];
            expect(beats.every((beat: Beat) => beat.rest && beat.notes.length === 0)).toBe(true);
            const sum = beats.reduce(
              (total, beat) => add(total, durationTicks(beat.duration)),
              ZERO,
            );
            expect(compare(sum, length)).toBe(0);
          }
    });
  });

  it('gives an equal document for the same template, options and ids (deterministic)', () => {
    for (const t of COMPOSITION_TEMPLATES) {
      expect(create(t.id, { title: 'Song', tempo: 90 })).toEqual(
        create(t.id, { title: 'Song', tempo: 90 }),
      );
    }
  });

  it('gives independent documents: no object is shared with the catalog or another document', () => {
    const template = getTemplate('band-rock-keys');
    const catalog = objectsOf(COMPOSITION_TEMPLATES);
    const first = create('band-rock-keys');
    const second = create('band-rock-keys');
    const firstObjects = objectsOf(first);
    for (const object of objectsOf(second)) {
      expect(firstObjects.has(object)).toBe(false);
      expect(catalog.has(object)).toBe(false);
    }
    for (const object of firstObjects) expect(catalog.has(object)).toBe(false);
    // Editing a document (the tuning array, the mixer) changes neither the template nor the next one.
    const before = JSON.stringify(template);
    const stringed = first.tracks[0]?.staves[0]?.stringed;
    stringed?.tuning.splice(0, 1, 62);
    if (first.tracks[0]) first.tracks[0].mixer.volume = 0.1;
    first.masterBars[0]?.tempoChanges?.push({ position: [1, 2], bpm: 60 });
    expect(JSON.stringify(template)).toBe(before);
    expect(create('band-rock-keys')).toEqual(second);
  });

  it('uses the platform id generators by default: MHD ids and a UUIDv7, all unique', () => {
    const result = createDocumentFromTemplate('band-two-guitars');
    if (!result.ok) throw new Error('not created');
    expect(result.document.id).toMatch(DOCUMENT_ID_PATTERN);
    expect(result.document.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    const ids: string[] = [];
    const collect = (value: unknown) => {
      if (value === null || typeof value !== 'object') return;
      if (!Array.isArray(value) && 'id' in value && typeof value.id === 'string')
        ids.push(value.id);
      for (const child of Object.values(value)) collect(child);
    };
    collect(result.document);
    const elementIds = ids.filter((id) => id !== result.document.id);
    expect(elementIds.length).toBeGreaterThan(100);
    for (const id of elementIds) expect(id).toMatch(MHD_ID_PATTERN);
    expect(new Set(elementIds).size).toBe(elementIds.length);
    // A second document gets new ids.
    const again = createDocumentFromTemplate('band-two-guitars');
    if (!again.ok) throw new Error('not created');
    expect(again.document.id).not.toBe(result.document.id);
    expect(again.document.tracks[0]?.id).not.toBe(result.document.tracks[0]?.id);
  });

  it('applies the options: title (trimmed), tempo, time and key signature, bar count', () => {
    const doc = create('guitar-electric', {
      title: '  Night drive  ',
      tempo: 92.5,
      timeSignature: { numerator: 6, denominator: 8 },
      keySignature: { fifths: -3, mode: 'minor' },
      barCount: 3,
    });
    expect(doc.meta.title).toBe('Night drive');
    expect(doc.masterBars).toHaveLength(3);
    expect(doc.masterBars[0]).toMatchObject({
      timeSignature: { numerator: 6, denominator: 8 },
      keySignature: { fifths: -3, mode: 'minor' },
      tempoChanges: [{ position: [0, 1], bpm: 92.5 }],
    });
    expect(doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats.map((b) => b.duration)).toEqual([
      { value: 2, dots: 1 },
    ]);
    expect(validateDocument(doc)).toMatchObject({ valid: true, issues: [] });
    // Options never change the catalog.
    expect(getTemplate('guitar-electric')?.tempo).toBe(120);
  });

  it('refuses invalid options with a user-safe message and the option, never a document', () => {
    const cases: [TemplateOptions, keyof TemplateOptions][] = [
      [{ title: '   ' }, 'title'],
      [{ title: 'x'.repeat(201) }, 'title'],
      [{ tempo: 19 }, 'tempo'],
      [{ tempo: 401 }, 'tempo'],
      [{ tempo: Number.NaN }, 'tempo'],
      [{ timeSignature: { numerator: 0, denominator: 4 } }, 'timeSignature'],
      [{ timeSignature: { numerator: 33, denominator: 4 } }, 'timeSignature'],
      [{ timeSignature: { numerator: 4, denominator: 3 as 4 } }, 'timeSignature'],
      [{ keySignature: { fifths: 8, mode: 'major' } }, 'keySignature'],
      [{ keySignature: { fifths: 0, mode: 'dorian' as 'major' } }, 'keySignature'],
      [{ barCount: 0 }, 'barCount'],
      [{ barCount: 257 }, 'barCount'],
      [{ barCount: 2.5 }, 'barCount'],
      [{ documentId: 'not-a-uuid' }, 'documentId'],
      [{ documentId: DOC_ID.toUpperCase() }, 'documentId'],
      [{ generateId: () => 'same-id-0001' }, 'generateId'],
      [{ generateId: () => 'short' }, 'generateId'],
    ];
    for (const [options, option] of cases) {
      const result = createDocumentFromTemplate('piano', options);
      expect(result.ok, JSON.stringify(options)).toBe(false);
      if (result.ok) continue;
      expect(result.error).toMatchObject({ code: 'invalid-option', option });
      expect(result.error.message).toMatch(/^The .+\.$/);
    }
  });

  it('accepts the boundaries of each option', () => {
    for (const options of [
      { tempo: 20 },
      { tempo: 400 },
      { barCount: 1 },
      { barCount: 256 },
      { title: 'x'.repeat(200) },
      { timeSignature: { numerator: 32, denominator: 32 } as const },
      { timeSignature: { numerator: 1, denominator: 1 } as const },
      { keySignature: { fifths: -7, mode: 'minor' } as const },
    ]) {
      expect(createDocumentFromTemplate('drums', options).ok, JSON.stringify(options)).toBe(true);
    }
  });

  it('refuses an unknown template', () => {
    expect(createDocumentFromTemplate('kazoo-orchestra')).toEqual({
      ok: false,
      error: { code: 'unknown-template', message: 'There is no template "kazoo-orchestra".' },
    });
  });
});

describe('barRests', () => {
  const values = (rests: Duration[]) => rests.map((r) => `${r.value}${'.'.repeat(r.dots)}`);
  it('fills a bar with the largest rest values first', () => {
    expect(values(barRests({ numerator: 4, denominator: 4 }))).toEqual(['1']);
    expect(values(barRests({ numerator: 2, denominator: 2 }))).toEqual(['1']);
    expect(values(barRests({ numerator: 3, denominator: 4 }))).toEqual(['2.']);
    expect(values(barRests({ numerator: 6, denominator: 8 }))).toEqual(['2.']);
    expect(values(barRests({ numerator: 12, denominator: 8 }))).toEqual(['1.']);
    expect(values(barRests({ numerator: 5, denominator: 4 }))).toEqual(['1', '4']);
    expect(values(barRests({ numerator: 7, denominator: 8 }))).toEqual(['2..']);
    expect(values(barRests({ numerator: 9, denominator: 8 }))).toEqual(['1', '8']);
    expect(values(barRests({ numerator: 1, denominator: 32 }))).toEqual(['32']);
  });

  it('sums exactly to the bar length for every MHD time signature', () => {
    for (const denominator of [1, 2, 4, 8, 16, 32] as const) {
      for (let numerator = 1; numerator <= 32; numerator++) {
        const sum = barRests({ numerator, denominator }).reduce(
          (total, rest) => add(total, durationTicks(rest)),
          ZERO,
        );
        expect(compare(sum, barTicks({ numerator, denominator }))).toBe(0);
      }
    }
  });
});
