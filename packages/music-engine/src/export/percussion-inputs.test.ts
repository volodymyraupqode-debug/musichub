// Input numbers of custom drum-kit pieces (MUSIC_ENGINE.md §4.4; `./percussion-inputs.ts`).
import { describe, expect, it } from 'vitest';
import { percussionMapping, BUILT_IN_ARTICULATION_IDS } from '../render/articulations.js';
import { allocateCustomInputs, INPUT_RANGE } from './percussion-inputs.js';

const RESERVED = new Set(BUILT_IN_ARTICULATION_IDS);
const inputsOf = (keys: number[], reserved: ReadonlySet<number> = RESERVED) => {
  const result = allocateCustomInputs(keys, reserved);
  if (!result.ok) throw new Error(`exhausted: ${JSON.stringify(result)}`);
  return Object.fromEntries(result.inputs);
};

describe('allocateCustomInputs', () => {
  it('the free numbers of a GP7 kit: 0–28, 32, 88–90 and 121 (34; all others are built-in pieces)', () => {
    const free: number[] = [];
    for (let n = INPUT_RANGE.min; n <= INPUT_RANGE.max; n++) if (!RESERVED.has(n)) free.push(n);
    expect(free).toEqual([...Array.from({ length: 29 }, (_, n) => n), 32, 88, 89, 90, 121]);
  });

  it('key 91 (the built-in rim shot’s number) gets the lowest free number; 91 stays the rim shot’s', () => {
    expect(inputsOf([91])).toEqual({ 91: 0 });
  });

  it('a custom key whose number is free keeps it', () => {
    expect(inputsOf([27])).toEqual({ 27: 27 });
    expect(inputsOf([121])).toEqual({ 121: 121 });
  });

  it('several conflicting keys get free numbers in key order, skipping numbers kept by other keys', () => {
    expect(inputsOf([126, 0, 92, 91, 1])).toEqual({ 0: 0, 1: 1, 91: 2, 92: 3, 126: 4 });
  });

  it('depends only on the set of keys: order and repetition do not matter', () => {
    const keys = [91, 27, 126, 92];
    const expected = inputsOf(keys);
    expect(inputsOf([...keys].reverse())).toEqual(expected);
    expect(inputsOf([92, 91, 92, 27, 126, 91])).toEqual(expected);
  });

  it('alphaTab’s table: 43 keys need a free number, 34 exist; 34 of them fit, all 43 do not', () => {
    // GM keys with no plain built-in piece whose own number belongs to a built-in piece.
    const conflicting = BUILT_IN_ARTICULATION_IDS.filter(
      (key) => percussionMapping(key).kind === 'custom',
    );
    expect(conflicting).toHaveLength(43);
    const inputs = Object.values(inputsOf(conflicting.slice(0, 34)));
    expect(new Set(inputs).size).toBe(34); // no two keys share a number
    expect(inputs.some((n) => RESERVED.has(n))).toBe(false); // no reserved number is used
    expect(allocateCustomInputs(conflicting, RESERVED)).toEqual({
      ok: false,
      keys: conflicting,
      free: 34,
    });
  });

  it('exactly enough free numbers: allocated; one key more: exhausted, nothing allocated', () => {
    const reserved = new Set([1, 2, 3]);
    const range = { min: 0, max: 4 }; // free: 0 and 4
    expect(allocateCustomInputs([1, 2], reserved, range)).toEqual({
      ok: true,
      inputs: new Map([
        [1, 0],
        [2, 4],
      ]),
    });
    expect(allocateCustomInputs([1, 2, 3], reserved, range)).toEqual({
      ok: false,
      keys: [1, 2, 3],
      free: 2,
    });
    // A key that keeps its own free number takes it from the pool.
    expect(allocateCustomInputs([0, 1, 2], reserved, range)).toEqual({
      ok: false,
      keys: [1, 2],
      free: 1,
    });
  });
});
