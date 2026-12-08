// alphaTab percussion articulation → MHD (GM `pitch`, `drumTechnique`) (MUSIC_ENGINE.md §4.2).
// The ids are alphaTab PercussionMapper ids (Guitar Pro articulation numbers); the table is the
// inverse of the S2 export mapping. `extensions['alphatab.unmapped']` is not written (A26 B1).
import type { DrumTechnique } from '@musichub/music-model';

type Articulation = { id: number; outputMidiNumber: number; elementType: string };

/**
 * Articulation ids with an MHD technique, and the GM key MHD stores for them. The Render Score
 * adapter (`../render/articulations.ts`) derives its MHD → articulation table from this one.
 */
export const TECHNIQUES: ReadonlyMap<number, { pitch: number; technique: DrumTechnique }> = new Map(
  [
    // alphaTab's single half-open articulation sounds as GM 46 (A12: 42 and 46 collapse).
    [92, { pitch: 46, technique: 'halfOpen' }],
    [91, { pitch: 38, technique: 'rimshot' }],
    [93, { pitch: 51, technique: 'edge' }],
    // alphaTab names id 59 "Ride (edge) 2"; the plain ride-2 hit is id 126.
    [59, { pitch: 59, technique: 'edge' }],
    [97, { pitch: 49, technique: 'choke' }],
    [96, { pitch: 52, technique: 'choke' }],
    [95, { pitch: 55, technique: 'choke' }],
    [98, { pitch: 57, technique: 'choke' }],
  ],
);

/**
 * The element type of a MusicHub custom kit piece: a GM key alphaTab has no articulation for
 * (`../render/articulations.ts`). It names the piece in a GP7 file, where its input number may
 * differ from the key (`../export/percussion-inputs.ts`); the output number is the key.
 */
export const customElementType = (pitch: number): string => `GM ${pitch}`;

/** Plain hits whose id differs from their GM key. */
export const PLAIN_ALIASES: ReadonlyMap<number, number> = new Map([[126, 59]]);

export type PercussionNote =
  | { kind: 'ok'; pitch: number; technique?: DrumTechnique }
  | { kind: 'plain'; pitch: number; detail: string }
  | { kind: 'unknown'; detail: string };

export function percussionNote(articulation: Articulation): PercussionNote {
  const pitch = articulation.outputMidiNumber;
  if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) {
    return {
      kind: 'unknown',
      detail: `Articulation ${articulation.id} (${articulation.elementType}) has no valid GM key (${pitch})`,
    };
  }
  const technique = TECHNIQUES.get(articulation.id);
  if (technique && technique.pitch === pitch) return { kind: 'ok', ...technique };
  // A MusicHub custom piece: its key is its output, whatever input number the file gives it.
  if (articulation.elementType === customElementType(pitch)) return { kind: 'ok', pitch };
  if (articulation.id === pitch || PLAIN_ALIASES.get(articulation.id) === pitch) {
    return { kind: 'ok', pitch };
  }
  return {
    kind: 'plain',
    pitch,
    detail: `Articulation ${articulation.id} (${articulation.elementType}) has no MHD technique; imported as GM key ${pitch}`,
  };
}
