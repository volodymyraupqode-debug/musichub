// MHD values → alphaTab 1.9.0 enum values. Each table is the exact inverse of the importer's table
// in `../import/enums.ts` (one source of truth, checked against dist/alphaTab.d.ts there), so the
// two directions cannot drift apart.
import type { Bar, Beat, MasterBar, Note } from '@musichub/music-model';
import {
  BRUSHES,
  CLEFS,
  CRESCENDOS,
  DIRECTIONS,
  DYNAMICS,
  HARMONICS,
  LEFT_FINGERS,
  OTTAVAS,
  PICK_STROKES,
  RIGHT_FINGERS,
  SLIDES_IN,
  SLIDES_OUT,
  TREMOLO_MARKS,
  TRIPLET_FEELS,
  VIBRATOS,
} from '../import/enums.js';

type Effects = NonNullable<Note['effects']>;
type BeatEffects = NonNullable<Beat['effects']>;

/** Inverts an alphaTab → MHD table. Throws when two alphaTab values map to one MHD value. */
export function invert<V extends string | number>(
  table: Readonly<Record<number, V>>,
): ReadonlyMap<V, number> {
  const result = new Map<V, number>();
  for (const [key, value] of Object.entries(table) as [string, V][]) {
    if (result.has(value)) throw new Error(`Enum table is not one-to-one at ${String(value)}`);
    result.set(value, Number(key));
  }
  return result;
}

/** Looks up a value that the inverse table must contain (every MHD enum value has an entry). */
export function lookup<V extends string | number>(table: ReadonlyMap<V, number>, value: V): number {
  const mapped = table.get(value);
  if (mapped === undefined) throw new Error(`No alphaTab value for ${String(value)}`);
  return mapped;
}

export const DYNAMIC = invert<NonNullable<Beat['dynamic']>>(DYNAMICS);
export const CLEF = invert<NonNullable<Bar['clef']>>(CLEFS);
export const OTTAVA = invert<NonNullable<Bar['ottava']>>(OTTAVAS);
export const TRIPLET_FEEL = invert<NonNullable<MasterBar['tripletFeel']>>(TRIPLET_FEELS);
export const DIRECTION = invert<NonNullable<MasterBar['direction']>>(DIRECTIONS);
export const HARMONIC = invert<NonNullable<Effects['harmonic']>['type']>(HARMONICS);
export const SLIDE_OUT = invert<NonNullable<Effects['slideOut']>>(SLIDES_OUT);
export const SLIDE_IN = invert<NonNullable<Effects['slideIn']>>(SLIDES_IN);
export const VIBRATO = invert<'slight' | 'wide'>(VIBRATOS);
/** MHD left-hand finger 0–5 → alphaTab `Fingers` (A49: 0 → NoOrDead -1, 5 → Thumb 0). */
export const LEFT_FINGER =
  invert<NonNullable<NonNullable<Effects['fingering']>['left']>>(LEFT_FINGERS);
export const RIGHT_FINGER =
  invert<NonNullable<NonNullable<Effects['fingering']>['right']>>(RIGHT_FINGERS);
export const PICK_STROKE = invert<NonNullable<BeatEffects['pickStroke']>>(PICK_STROKES);
export const BRUSH = invert<'up' | 'down'>(BRUSHES);
export const CRESCENDO = invert<NonNullable<BeatEffects['crescendo']>>(CRESCENDOS);
export const TREMOLO = invert<NonNullable<BeatEffects['tremoloPicking']>>(TREMOLO_MARKS);

/** alphaTab `TripletFeel.NoTripletFeel` (the importer reads 0 as "none"). */
export const TRIPLET_FEEL_NONE = 0;

/** alphaTab `NoteAccidentalMode` Force* for a written alter (inverse of the importer's K2 table). */
export const FORCED_MODE: ReadonlyMap<number, number> = new Map([
  [0, 2],
  [1, 3],
  [2, 4],
  [-1, 5],
  [-2, 6],
]);

/** alphaTab `FermataType`: Short 0, Medium 1 (MHD default), Long 2. */
export const FERMATA_TYPE = { short: 0, medium: 1, long: 2 } as const;

/** alphaTab `KeySignatureType`: Major 0, Minor 1. */
export const KEY_TYPE = { major: 0, minor: 1 } as const;

/** alphaTab `SustainPedalMarkerType`: Down 0, Up 2. */
export const PEDAL = { down: 0, up: 2 } as const;

/** alphaTab `GraceType`: OnBeat 1, BeforeBeat 2. */
export const GRACE = { onBeat: 1, beforeBeat: 2 } as const;

/** alphaTab `AccentuationType`: Normal 1, Heavy 2, Tenuto 3 (A20). */
export const ACCENT = { normal: 1, heavy: 2 } as const;
export const ACCENT_TENUTO = 3;

/** alphaTab `BendType.Custom` / `WhammyType.Custom`: the points are used as given. */
export const BEND_CUSTOM = 1;

/** alphaTab `FadeType.FadeIn`. */
export const FADE_IN = 1;

/** Copy of alphaTab's fret → harmonic value table where the importer inverts it (`bars.ts`). */
export const HARMONIC_VALUES: ReadonlyMap<number, number> = new Map([
  [2, 2.4],
  [3, 3.2],
  [8, 8.2],
  [10, 9.6],
]);
