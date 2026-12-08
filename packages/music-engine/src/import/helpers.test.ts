// Unit tests of the importer's pure helpers: concert keys (K3), spellings (K2), families (K4),
// positions, endings and percussion.
import { writtenKeySignature, writtenSpelling } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { endingsOf } from './master-bars.js';
import { concertKeyFor, isKeyNeutral, soundingSpelling, spellingWithAlter } from './keys.js';
import { percussionNote } from './percussion.js';
import { durationForTicks, positionOf } from './positions.js';
import { familyOf } from './tracks.js';

describe('concertKeyFor (K3)', () => {
  it('treats transposition modulo 12 as the key criterion', () => {
    expect([0, 12, -12, -24, 2, -2, 7].map(isKeyNeutral)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it('returns the written key on a key-neutral staff, including C♯ and C♭', () => {
    for (const fifths of [-7, -1, 0, 6, 7]) {
      expect(concertKeyFor({ fifths, mode: 'minor' }, -12)).toEqual({
        key: { fifths, mode: 'minor' },
        reproduced: true,
      });
    }
  });

  it('every concert key it returns reproduces the written key when one exists (A22 round trip)', () => {
    for (const t of [-2, -3, -7, -9, 2, 5, -14]) {
      for (let concert = -7; concert <= 7; concert++) {
        const written = writtenKeySignature({ fifths: concert, mode: 'major' }, t);
        const back = concertKeyFor(written, t);
        expect(back.reproduced).toBe(true);
        expect(writtenKeySignature(back.key, t)).toEqual(written);
      }
    }
  });

  it('fewest accidentals among several candidates; ±6 ties follow the written sign', () => {
    expect(concertKeyFor({ fifths: -3, mode: 'major' }, -2).key.fifths).toBe(-5);
    expect(concertKeyFor({ fifths: -4, mode: 'major' }, -2).key.fifths).toBe(-6);
  });

  it('reports a written key A22 never derives and picks the congruent key with fewest accidentals', () => {
    expect(concertKeyFor({ fifths: 7, mode: 'major' }, -2)).toEqual({
      key: { fifths: 5, mode: 'major' },
      reproduced: false,
    });
  });
});

describe('spellings (K2)', () => {
  it('builds a written spelling from pitch and forced alter, or none when no step fits', () => {
    expect(spellingWithAlter(66, 1)).toEqual({ step: 'F', alter: 1 });
    expect(spellingWithAlter(66, -1)).toEqual({ step: 'G', alter: -1 });
    expect(spellingWithAlter(61, 2)).toEqual({ step: 'B', alter: 2 });
    expect(spellingWithAlter(60, 2)).toBeUndefined();
    expect(spellingWithAlter(61, 0)).toBeUndefined();
  });

  it('inverts A22 writtenSpelling exactly', () => {
    const concert = { fifths: 5, mode: 'major' } as const; // B major, B♭ clarinet writes D♭
    const sounding = { step: 'B', alter: 0 } as const;
    const written = writtenSpelling(sounding, concert, -2);
    expect(soundingSpelling(written, concert, -2)).toEqual({ kind: 'ok', spelling: sounding });
  });

  it('refuses a spelling A22 cannot reproduce', () => {
    // Written E𝄪 on a staff sounding 2 semitones higher (fifths step −2) would sound with 3 sharps.
    expect(soundingSpelling({ step: 'E', alter: 2 }, { fifths: 0, mode: 'major' }, 2).kind).toBe(
      'not-reproduced',
    );
  });
});

describe('families (K4)', () => {
  it.each([
    [0, 'piano'],
    [7, 'piano'],
    [8, undefined],
    [19, undefined],
    [24, 'guitar'],
    [31, 'guitar'],
    [32, 'bass'],
    [39, 'bass'],
    [40, 'strings'],
    [45, 'strings'],
    [46, undefined],
    [47, undefined],
    [48, 'strings'],
    [51, 'strings'],
    [52, 'vocals'],
    [53, 'vocals'],
    [54, undefined],
    [55, undefined],
    [56, 'brass'],
    [63, 'brass'],
    [64, 'woodwinds'],
    [79, 'woodwinds'],
    [80, 'synth'],
    [95, 'synth'],
    [96, undefined],
    [127, undefined],
  ])('program %i → %s', (program, family) => {
    expect(familyOf(program)).toBe(family);
  });
});

describe('positions, brush spans and endings', () => {
  it('reduces tick offsets and flags non-integer ticks', () => {
    expect(positionOf(0, 3840)).toEqual({ position: [0, 1], exact: true });
    expect(positionOf(1920, 3840)).toEqual({ position: [1, 2], exact: true });
    expect(positionOf(548.57, 3840)).toEqual({ position: [183, 1280], exact: false });
  });

  it('maps brush spans to MHD durations, nearest when not exact', () => {
    expect(durationForTicks(60)).toEqual({ duration: { value: 64, dots: 0 }, exact: true });
    expect(durationForTicks(90)).toEqual({ duration: { value: 64, dots: 1 }, exact: true });
    expect(durationForTicks(61).exact).toBe(false);
  });

  it('reads all 32 bits of the alternate-endings mask', () => {
    expect(endingsOf(0b101)).toEqual([1, 3]);
    expect(endingsOf(0x80000001 | 0)).toEqual([1, 32]);
  });
});

describe('percussion articulations', () => {
  it.each([
    [
      { id: 42, outputMidiNumber: 42, elementType: 'Charley' },
      { kind: 'ok', pitch: 42 },
    ],
    [
      { id: 92, outputMidiNumber: 46, elementType: 'Charley' },
      { kind: 'ok', pitch: 46, technique: 'halfOpen' },
    ],
    [
      { id: 126, outputMidiNumber: 59, elementType: 'Ride' },
      { kind: 'ok', pitch: 59 },
    ],
    [
      { id: 59, outputMidiNumber: 59, elementType: 'Ride' },
      { kind: 'ok', pitch: 59, technique: 'edge' },
    ],
  ])('%o', (articulation, expected) => {
    expect(percussionNote(articulation)).toEqual(expected);
  });

  it('keeps the GM key of an articulation without an MHD technique and explains it', () => {
    // Ride (choke) 94: the note sounds as GM 51; only the choke-on-ride articulation is lost.
    expect(percussionNote({ id: 94, outputMidiNumber: 51, elementType: 'Ride' })).toMatchObject({
      kind: 'plain',
      pitch: 51,
    });
    // A technique id whose key does not match MHD's pair keeps the key and loses the technique.
    expect(percussionNote({ id: 92, outputMidiNumber: 42, elementType: 'Charley' })).toMatchObject({
      kind: 'plain',
      pitch: 42,
    });
  });

  it('keeps an id alphaTab does not know as the key alphaTab plays for it, without a technique', () => {
    expect(percussionNote({ id: 121, outputMidiNumber: 121, elementType: 'id 121' })).toEqual({
      kind: 'ok',
      pitch: 121,
    });
  });

  it('a MusicHub custom piece (element `GM <key>`) is its key, whatever input number it has', () => {
    // GP7 export gives a custom piece a free input number when its own belongs to a built-in piece.
    expect(percussionNote({ id: 0, outputMidiNumber: 91, elementType: 'GM 91' })).toEqual({
      kind: 'ok',
      pitch: 91,
    });
    expect(percussionNote({ id: 27, outputMidiNumber: 27, elementType: 'GM 27' })).toEqual({
      kind: 'ok',
      pitch: 27,
    });
    // Only the exact name of its own key: anything else is still reported.
    expect(percussionNote({ id: 0, outputMidiNumber: 91, elementType: 'GM 90' })).toMatchObject({
      kind: 'plain',
    });
    expect(percussionNote({ id: 0, outputMidiNumber: 91, elementType: 'Snare' })).toMatchObject({
      kind: 'plain',
    });
  });

  it.each([128, -1, 36.5, Number.NaN])('rejects output key %s: no valid GM key', (key) => {
    expect(percussionNote({ id: 1, outputMidiNumber: key, elementType: 'X' }).kind).toBe('unknown');
  });
});
