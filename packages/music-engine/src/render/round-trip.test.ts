// Round trip through the production importer: MHD → toAlphaTab (Render Score) → fromAlphaTab →
// MHD′. Every difference must be either
// 1. a loss that a toAlphaTab (or importer) diagnostic names, element by element, or
// 2. one of the documented importer normalisations listed in `normalise()`.
// The losses each input is expected to have are listed explicitly in EXPECTED_LOSSES.
// This checks the conversion against the independently tested importer; it is not the A1
// Strategy B oracle, which is a separate test-only PR (ADR-0002 A27).
import {
  effectiveDynamics,
  type BendPoint,
  type MhdDocument,
  type Track,
} from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { fromAlphaTab } from '../import/from-alphatab.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { endingsDocument } from '../test-support/render-synthetic.js';
import { defaultClef } from './bars.js';
import { toAlphaTab } from './to-alphatab.js';

type Json = { [key: string]: unknown };
type Path = (string | number)[];

/** Field of the named element that a diagnostic's loss removes; `null`: nothing is lost. */
const LOSS_FIELDS: Readonly<Record<string, readonly string[] | null>> = {
  'note.velocity': ['velocity'],
  'note.hand': ['hand'],
  'note.spelling': ['spelling'],
  'note.drumTechnique': ['drumTechnique'],
  'note.effects.tenuto': ['effects', 'tenuto'],
  'note.effects.bend': ['effects', 'bend'],
  'note.effects.hammerPullOrigin': ['effects', 'hammerPullOrigin'],
  'note.effects.slideOut': ['effects', 'slideOut'],
  'note.effects.trill': ['effects', 'trill'],
  'note.effects.fingering.left': ['effects', 'fingering', 'left'],
  'beat.duration': ['duration'],
  'beat.text': ['text'],
  'beat.effects.whammy': ['effects', 'whammy'],
  'staff.hand': ['hand'],
  'staff.stringed.fretCount': ['stringed', 'fretCount'],
  'track.color': ['color'],
  'track.mixer': ['mixer'],
  'track.instrument.family': ['instrument', 'family'],
  // Kept in the Render Score and recovered by the importer; only the drawing is limited.
  'bar.ottava': null,
  'masterBar.alternateEndings': null,
  // The importer's K3 info for a document without pitched staves (C major, as in the input).
  'masterBar.keySignature': null,
};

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
  'synthetic-slurs': ['track.color', 'track.slurs'],
  'synthetic-articulations': [
    'note.effects.fingering.left',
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

function lossFeatures(diagnostics: readonly Diagnostic[]): string[] {
  const features = diagnostics.filter((d) => d.code !== 'render-limited').map((d) => d.feature);
  return [...new Set(features)].sort();
}

/** Path of every element with an id (and of slurs) in a document. */
function pathsById(doc: MhdDocument): Map<string, Path> {
  const paths = new Map<string, Path>();
  doc.masterBars.forEach((masterBar, m) => paths.set(masterBar.id, ['masterBars', m]));
  doc.tracks.forEach((track, t) => {
    paths.set(track.id, ['tracks', t]);
    (track.slurs ?? []).forEach((slur, s) => paths.set(slur.id, ['tracks', t, 'slurs', s]));
    track.staves.forEach((staff, s) => {
      paths.set(staff.id, ['tracks', t, 'staves', s]);
      staff.bars.forEach((bar, b) => {
        paths.set(bar.id, ['tracks', t, 'staves', s, 'bars', b]);
        bar.voices.forEach((voice, v) => {
          const voicePath = ['tracks', t, 'staves', s, 'bars', b, 'voices', v];
          paths.set(voice.id, voicePath);
          voice.beats.forEach((beat, i) => {
            paths.set(beat.id, [...voicePath, 'beats', i]);
            beat.notes.forEach((note, n) =>
              paths.set(note.id, [...voicePath, 'beats', i, 'notes', n]),
            );
          });
        });
      });
    });
  });
  return paths;
}

function at(root: unknown, path: Path): Json | undefined {
  let node: unknown = root;
  for (const key of path) node = (node as Json | undefined)?.[key];
  return node !== null && typeof node === 'object' ? (node as Json) : undefined;
}

function deleteField(root: unknown, path: Path, field: readonly string[]): void {
  const parent = at(root, [...path, ...field.slice(0, -1)]);
  const last = field[field.length - 1];
  if (parent && last !== undefined) Reflect.deleteProperty(parent, last);
}

/** Removal of every loss named by the diagnostics, applied to both documents at the same paths. */
type Removal =
  { path: Path; field: readonly string[] } | { slur: Path } | { fermata: Path; position: string };

function removals(diagnostics: readonly Diagnostic[], doc: MhdDocument): Removal[] {
  const paths = pathsById(doc);
  const result: Removal[] = [];
  for (const diagnostic of diagnostics) {
    if (diagnostic.feature.startsWith('extensions.') || diagnostic.feature === 'note.pitch') {
      if (diagnostic.code === 'approximated') {
        // A12: 42 + halfOpen is held as articulation 92 (GM 46).
        for (const id of diagnostic.mhdIds) {
          const path = paths.get(id);
          if (path) result.push({ path, field: ['pitch'] });
        }
      }
      continue;
    }
    if (diagnostic.feature === 'track.slurs') {
      const path = paths.get(diagnostic.mhdIds[0] ?? '');
      if (path) result.push({ slur: path });
      continue;
    }
    if (diagnostic.feature === 'masterBar.fermatas') {
      const path = paths.get(diagnostic.mhdIds[0] ?? '');
      const position = /at (\[\d+, \d+\])/.exec(diagnostic.detail)?.[1];
      if (path && position) result.push({ fermata: path, position });
      continue;
    }
    const field = LOSS_FIELDS[diagnostic.feature];
    if (field === undefined) throw new Error(`No loss rule for ${diagnostic.feature}`);
    if (field === null) continue;
    for (const id of diagnostic.mhdIds) {
      const path = paths.get(id);
      if (path) result.push({ path, field });
    }
  }
  return result;
}

function apply(doc: Json, list: readonly Removal[], slursToo: boolean): void {
  const slurs: Path[] = [];
  for (const removal of list) {
    if ('slur' in removal) {
      if (slursToo) slurs.push(removal.slur);
    } else if ('fermata' in removal) {
      const masterBar = at(doc, removal.fermata);
      const fermatas = masterBar?.['fermatas'] as { position: number[] }[] | undefined;
      const kept = fermatas?.filter((f) => `[${f.position.join(', ')}]` !== removal.position);
      if (masterBar && kept) {
        if (kept.length > 0) masterBar['fermatas'] = kept;
        else delete masterBar['fermatas'];
      }
    } else deleteField(doc, removal.path, removal.field);
  }
  // Remove slurs last, highest index first, so that the paths stay valid.
  for (const path of slurs.sort((a, b) => Number(b[3]) - Number(a[3]))) {
    const track = at(doc, path.slice(0, 2));
    const list_ = track?.['slurs'] as unknown[] | undefined;
    list_?.splice(Number(path[3]), 1);
    if (track && list_?.length === 0) delete track['slurs'];
  }
}

/** Bend curve without consecutive duplicate points (alphaTab adds equivalent points). */
function curve(points: readonly BendPoint[]): BendPoint[] {
  return points.filter(
    (point, index) =>
      index === 0 ||
      point.offset !== points[index - 1]?.offset ||
      point.value !== points[index - 1]?.value,
  );
}

/**
 * Documented importer normalisations (not losses): bar 0 always gets an explicit clef (the
 * adapter's instrument default); alphaTab fills an absent short name from the name; dynamics
 * compare as effective dynamics (A23: marks equal to the carried state are lossless); trailing
 * empty voices are alphaTab placeholders the importer drops; bends and whammy bars compare as
 * curves; ids are excluded; slur endpoints compare by note position and slurs as a set.
 */
function normalise(doc: MhdDocument, reference: MhdDocument): unknown {
  const copy = structuredClone(doc);
  const notePaths = new Map<string, string>();
  for (const [id, path] of pathsById(copy)) notePaths.set(id, path.join('/'));
  copy.tracks.forEach((track: Track, t) => {
    if (!reference.tracks[t]?.shortName) delete track.shortName;
    // The importer lists slurs in score order of their starts; MHD gives the list order no meaning.
    track.slurs = track.slurs
      ?.map((slur) => ({
        ...slur,
        from: notePaths.get(slur.from) ?? '?',
        to: notePaths.get(slur.to) ?? '?',
      }))
      .sort((a, b) => `${a.from} ${a.to}`.localeCompare(`${b.from} ${b.to}`)) as Track['slurs'];
    track.staves.forEach((staff, s) => {
      const dynamics = effectiveDynamics(staff);
      const first = staff.bars[0];
      if (first && !first.clef) first.clef = defaultClef(track, s);
      for (const bar of staff.bars) {
        while (bar.voices.length > 1 && bar.voices[bar.voices.length - 1]?.beats.length === 0) {
          bar.voices.pop();
        }
        for (const voice of bar.voices) {
          for (const beat of voice.beats) {
            beat.dynamic = dynamics.get(beat.id) ?? 'f';
            if (beat.effects?.whammy)
              beat.effects.whammy = curve(beat.effects.whammy) as typeof beat.effects.whammy;
            for (const note of beat.notes) {
              if (note.effects?.bend)
                note.effects.bend = curve(note.effects.bend) as typeof note.effects.bend;
              if (note.effects?.fingering && Object.keys(note.effects.fingering).length === 0) {
                delete note.effects.fingering;
              }
              if (note.effects && Object.keys(note.effects).length === 0) delete note.effects;
            }
            if (beat.effects && Object.keys(beat.effects).length === 0) delete beat.effects;
          }
        }
      }
    });
  });
  delete copy.extensions;
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node !== null && typeof node === 'object') {
      return Object.fromEntries(
        Object.entries(node)
          .filter(([key]) => key !== 'id')
          .map(([key, value]) => [key, strip(value)]),
      );
    }
    return node;
  };
  return strip(copy);
}

const ROUND_TRIP_INPUTS = RENDER_INPUTS.filter(
  ({ name, kind }) => kind !== 'synthetic' || name !== 'synthetic-endings-34',
);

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

describe('round trip of endings above 32', () => {
  it('cannot reimport a valid document: endings 33+ are not in the Render Score, never wrapped', () => {
    const rendered = toAlphaTab(endingsDocument(34));
    if (!rendered.ok) throw new Error('conversion failed');
    const back = fromAlphaTab(rendered.score, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('RT'),
    });
    // The importer sees a repeat of 34 passes with endings 1–32 only: invalid, so it fails (K6).
    expect(back.ok).toBe(false);
    expect(rendered.score.masterBars[1]?.alternateEndings).toBe(-1); // bits 1–32
    expect(rendered.score.masterBars[2]?.alternateEndings).toBe(0); // ending 34 only
  });
});
