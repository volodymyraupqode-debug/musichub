// Input numbers of MusicHub's custom drum-kit pieces in a GP7 file (MUSIC_ENGINE.md §4.4). Pure:
// no alphaTab, no state.
//
// A GPIF kit piece (`<Articulation>`) has `<InputMidiNumbers>` (the MIDI note numbers that select
// it, 0–127) and `<OutputMidiNumber>` (the GM key it sounds). alphaTab 1.9.0's GP7 writer writes a
// piece's articulation id as its input number; notes refer to pieces by index, never by number.
// A MusicHub custom piece (a GM key alphaTab has no articulation for, element type `GM <key>`) used
// the key as its id, so key 91 claimed input 91, the number of alphaTab's built-in
// "Snare (rim shot)", and a reader mapping pieces by input number took it for another piece.
//
// Rule: the numbers of alphaTab's built-in pieces (all of them, used or not: Guitar Pro's drum map)
// are reserved. A custom key that is not reserved keeps its own number; a custom key that is
// reserved gets the lowest free number in 0–127 (neither reserved nor kept by another custom key of
// the track), keys in ascending order. The result depends only on the set of custom keys.
// Too few free numbers: no allocation (the export fails; nothing is dropped or shared).

/** MIDI note numbers: the range of GPIF input numbers. */
export const INPUT_RANGE = { min: 0, max: 127 } as const;

export type InputAllocation =
  { ok: true; inputs: ReadonlyMap<number, number> } | { ok: false; keys: number[]; free: number };

/**
 * Input numbers for the custom keys of one kit (a percussion track). `reserved` are the built-in
 * pieces' numbers. Each custom key gets exactly one number, no two keys share one, and no reserved
 * number is used.
 */
export function allocateCustomInputs(
  customKeys: Iterable<number>,
  reserved: ReadonlySet<number>,
  range: { min: number; max: number } = INPUT_RANGE,
): InputAllocation {
  const keys = [...new Set(customKeys)].sort((a, b) => a - b);
  const inRange = (n: number) => Number.isInteger(n) && n >= range.min && n <= range.max;
  const inputs = new Map<number, number>();
  const conflicting: number[] = [];
  for (const key of keys) {
    if (inRange(key) && !reserved.has(key)) inputs.set(key, key);
    else conflicting.push(key);
  }
  const taken = new Set(inputs.values());
  const free: number[] = [];
  for (let n = range.min; n <= range.max; n++) if (!reserved.has(n) && !taken.has(n)) free.push(n);
  if (conflicting.length > free.length) return { ok: false, keys: conflicting, free: free.length };
  conflicting.forEach((key, index) => inputs.set(key, free[index] as number));
  return { ok: true, inputs };
}
