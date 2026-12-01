// The MHD → alphaTab tables are exact inverses of the importer's tables and cover every MHD value.
import { DIRECTIONS } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import * as imported from '../import/enums.js';
import {
  BRUSH,
  CLEF,
  CRESCENDO,
  DIRECTION,
  DYNAMIC,
  FORCED_MODE,
  HARMONIC,
  OTTAVA,
  PICK_STROKE,
  RIGHT_FINGER,
  SLIDE_IN,
  SLIDE_OUT,
  TREMOLO,
  TRIPLET_FEEL,
  VIBRATO,
  invert,
  lookup,
} from './enums.js';

describe('enum tables', () => {
  it.each([
    [DYNAMIC, imported.DYNAMICS],
    [CLEF, imported.CLEFS],
    [OTTAVA, imported.OTTAVAS],
    [TRIPLET_FEEL, imported.TRIPLET_FEELS],
    [DIRECTION, imported.DIRECTIONS],
    [HARMONIC, imported.HARMONICS],
    [SLIDE_OUT, imported.SLIDES_OUT],
    [SLIDE_IN, imported.SLIDES_IN],
    [VIBRATO, imported.VIBRATOS],
    [RIGHT_FINGER, imported.RIGHT_FINGERS],
    [PICK_STROKE, imported.PICK_STROKES],
    [BRUSH, imported.BRUSHES],
    [CRESCENDO, imported.CRESCENDOS],
    [TREMOLO, imported.TREMOLO_MARKS],
  ] as [ReadonlyMap<string | number, number>, Record<number, string | number>][])(
    'table %# round-trips through the importer table',
    (forward, inverse) => {
      for (const [value, code] of forward) expect(inverse[code]).toBe(value);
      expect(forward.size).toBe(Object.keys(inverse).length);
    },
  );

  it('covers every MHD direction, dynamic, clef and ottava', () => {
    for (const direction of DIRECTIONS) expect(DIRECTION.has(direction)).toBe(true);
    for (const dynamic of ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'] as const) {
      expect(DYNAMIC.has(dynamic)).toBe(true);
    }
    for (const clef of ['G2', 'F4', 'C3', 'C4', 'neutral'] as const)
      expect(CLEF.has(clef)).toBe(true);
    for (const ottava of ['15ma', '8va', '8vb', '15mb'] as const)
      expect(OTTAVA.has(ottava)).toBe(true);
  });

  it('forced accidental modes invert the importer K2 table', () => {
    for (const [alter, mode] of FORCED_MODE) expect(imported.FORCED_ALTER[mode]).toBe(alter);
  });

  it('refuses tables that are not one-to-one and values without an entry', () => {
    expect(() => invert({ 1: 'a', 2: 'a' })).toThrow();
    expect(() => lookup(new Map<string, number>(), 'x')).toThrow();
  });
});
