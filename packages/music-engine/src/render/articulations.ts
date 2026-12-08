// MHD percussion (GM `pitch`, `drumTechnique`) → alphaTab percussion articulation (MUSIC_ENGINE.md
// §4.2, ADR-0002 A1, A12). The id table is the inverse of the importer's (`../import/percussion.ts`).
//
// alphaTab's built-in articulation table (PercussionMapper) is not exported. The only public way to
// read it is an alphaTex import, which hands out alphaTab's global built-in objects and resets
// alphaTab's global id counters. Therefore:
// - the table is read once, before the first Render Score is built (never during a build), and kept
//   as plain value snapshots, never as alphaTab objects;
// - every Render Score track registers its own fresh `InstrumentArticulation` copies, so no Score
//   shares, and no conversion can change, alphaTab's global built-in objects.
import * as alphaTab from '@coderline/alphatab';
import type { DrumTechnique } from '@musichub/music-model';
import { PLAIN_ALIASES, TECHNIQUES, customElementType } from '../import/percussion.js';

/** Ids of alphaTab 1.9.0's built-in articulations (verified by `articulations.test.ts`). */
export const BUILT_IN_ARTICULATION_IDS: readonly number[] = [
  29, 30, 31, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53,
  54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77,
  78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103,
  104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 122, 123,
  124, 125, 126, 127,
];

/** Value snapshot of an alphaTab `InstrumentArticulation`. */
export type ArticulationSpec = Readonly<{
  id: number;
  elementType: string;
  staffLine: number;
  noteHeadDefault: number;
  noteHeadHalf: number;
  noteHeadWhole: number;
  techniqueSymbol: number;
  techniqueSymbolPlacement: number;
  outputMidiNumber: number;
}>;

let builtIns: ReadonlyMap<number, ArticulationSpec> | undefined;

/** alphaTab's built-in articulations as value snapshots, read once (see the file comment). */
export function builtInArticulations(): ReadonlyMap<number, ArticulationSpec> {
  if (builtIns) return builtIns;
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  const tex = `\\track "Drums" { instrument percussion }\n\\staff { score }\n${BUILT_IN_ARTICULATION_IDS.map((id) => `(${id}).4`).join(' ')}`;
  const track = alphaTab.importer.ScoreLoader.loadAlphaTex(tex, settings).tracks[0];
  const table = new Map<number, ArticulationSpec>();
  for (const articulation of track?.percussionArticulations ?? []) {
    table.set(
      articulation.id,
      Object.freeze({
        id: articulation.id,
        elementType: articulation.elementType,
        staffLine: articulation.staffLine,
        noteHeadDefault: articulation.noteHeadDefault as number,
        noteHeadHalf: articulation.noteHeadHalf as number,
        noteHeadWhole: articulation.noteHeadWhole as number,
        techniqueSymbol: articulation.techniqueSymbol as number,
        techniqueSymbolPlacement: articulation.techniqueSymbolPlacement as number,
        outputMidiNumber: articulation.outputMidiNumber,
      }),
    );
  }
  builtIns = table;
  return table;
}

/** Articulation id for an MHD technique on a GM key (inverse of the importer's `TECHNIQUES`). */
const TECHNIQUE_IDS: ReadonlyMap<string, number> = new Map(
  [...TECHNIQUES].map(([id, { pitch, technique }]) => [`${technique}:${pitch}`, id]),
);
/** Plain hits whose articulation id differs from the GM key (inverse of `PLAIN_ALIASES`). */
const PLAIN_IDS: ReadonlyMap<number, number> = new Map(
  [...PLAIN_ALIASES].map(([id, pitch]) => [pitch, id]),
);
/** alphaTab's only half-open hi-hat articulation (A12: it stands for GM 42 and 46). */
const HALF_OPEN_ID = 92;

export type PercussionMapping =
  /** The articulation represents the pitch and technique exactly. */
  | { kind: 'exact'; spec: ArticulationSpec }
  /** A12: 42 + halfOpen uses articulation 92, whose GM key is 46. */
  | { kind: 'half-open-42'; spec: ArticulationSpec }
  /** No articulation for the technique on this key: the plain key is used, the technique is lost. */
  | { kind: 'technique-lost'; mapping: PercussionMapping }
  /** alphaTab has no articulation for the key: a custom one with a default staff position is used. */
  | { kind: 'custom'; spec: ArticulationSpec };

/** A custom articulation for a GM key alphaTab has none for; it plays and re-imports as that key. */
function customSpec(pitch: number): ArticulationSpec {
  return Object.freeze({
    id: pitch,
    elementType: customElementType(pitch),
    staffLine: 0,
    noteHeadDefault: -1,
    noteHeadHalf: -1,
    noteHeadWhole: -1,
    techniqueSymbol: -1,
    techniqueSymbolPlacement: 1,
    outputMidiNumber: pitch,
  });
}

function plain(pitch: number): PercussionMapping {
  const table = builtInArticulations();
  const id = PLAIN_IDS.get(pitch) ?? pitch;
  const spec = table.get(id);
  // An id whose built-in articulation sounds as another key (e.g. 91 = snare rimshot, GM 38) does
  // not stand for the GM key with the same number.
  if (spec && spec.outputMidiNumber === pitch && !TECHNIQUES.has(id))
    return { kind: 'exact', spec };
  return { kind: 'custom', spec: customSpec(pitch) };
}

export function percussionMapping(pitch: number, technique?: DrumTechnique): PercussionMapping {
  if (!technique) return plain(pitch);
  const table = builtInArticulations();
  const id = TECHNIQUE_IDS.get(`${technique}:${pitch}`);
  const spec = id === undefined ? undefined : table.get(id);
  if (spec && spec.outputMidiNumber === pitch) return { kind: 'exact', spec };
  if (technique === 'halfOpen') {
    const halfOpen = table.get(HALF_OPEN_ID);
    if (halfOpen) return { kind: 'half-open-42', spec: halfOpen };
  }
  return { kind: 'technique-lost', mapping: plain(pitch) };
}

/** Registers fresh articulation copies on one Render Score track and returns their indices. */
export class ArticulationRegistry {
  private readonly indices = new Map<string, number>();

  constructor(private readonly track: alphaTab.model.Track) {}

  indexOf(spec: ArticulationSpec): number {
    const key = `${spec.elementType}.${spec.id}`;
    const known = this.indices.get(key);
    if (known !== undefined) return known;
    const articulation = new alphaTab.model.InstrumentArticulation(
      spec.elementType,
      spec.staffLine,
      spec.outputMidiNumber,
      spec.noteHeadDefault as alphaTab.model.MusicFontSymbol,
      spec.noteHeadHalf as alphaTab.model.MusicFontSymbol,
      spec.noteHeadWhole as alphaTab.model.MusicFontSymbol,
      spec.techniqueSymbol as alphaTab.model.MusicFontSymbol,
      spec.techniqueSymbolPlacement as alphaTab.model.TechniqueSymbolPlacement,
      spec.id,
    );
    const index = this.track.percussionArticulations.length;
    this.track.percussionArticulations.push(articulation);
    this.indices.set(key, index);
    return index;
  }
}
