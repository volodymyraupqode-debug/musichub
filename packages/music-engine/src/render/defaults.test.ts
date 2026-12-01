// The four adapter rules that no owner decision covers (MUSIC_ENGINE.md §4.1b, "Adapter rules"):
// the bar-0 default clef, drum-tab lines on percussion staves, a brush without a span and the
// rounding of mixer values. These tests pin the current behaviour; they do not decide it.
import * as alphaTab from '@coderline/alphatab';
import type { InstrumentFamily, Track } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { createBuilder } from '../test-support/mhd-builder.js';
import { defaultClef } from './bars.js';
import { toAlphaTab } from './to-alphatab.js';

function convert(doc: unknown) {
  const result = toAlphaTab(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.score;
}

const trackOf = (family: InstrumentFamily, percussion = false): Track =>
  ({ instrument: { family, midiProgram: 0, percussion } }) as Track;

describe('default clef of bar 0 (§3.3 invariant 8: "derived from the instrument")', () => {
  it.each([
    ['piano', 0, 'G2'],
    ['piano', 1, 'F4'],
    ['synth', 0, 'G2'],
    ['synth', 1, 'F4'],
    ['bass', 0, 'F4'],
    ['guitar', 0, 'G2'],
    ['strings', 0, 'G2'],
    ['brass', 0, 'G2'],
    ['woodwinds', 0, 'G2'],
    ['vocals', 0, 'G2'],
    ['other', 0, 'G2'],
  ] as [InstrumentFamily, number, string][])('%s, staff %i → %s', (family, staff, clef) => {
    expect(defaultClef(trackOf(family), staff)).toBe(clef);
  });

  it('percussion → neutral, whatever the family field says', () => {
    expect(defaultClef(trackOf('drums', true), 0)).toBe('neutral');
  });

  it('applies only when bar 0 omits the clef; an explicit clef wins and carries forward', () => {
    const b = createBuilder('CL');
    const masterBars = [b.firstBar(), b.masterBar(), b.masterBar()];
    const bass = b.track(
      'Bass',
      [
        b.staff([
          b.bar([b.quarters(40)]),
          b.bar([b.quarters(40)], { clef: 'C4' }),
          b.bar([b.quarters(40)]),
        ]),
      ],
      { instrument: { family: 'bass', midiProgram: 32, percussion: false } },
    );
    const piano = b.track('Piano', [
      b.staff([
        b.bar([b.quarters(60)], { clef: 'C3' }),
        b.bar([b.quarters(60)]),
        b.bar([b.quarters(60)]),
      ]),
      b.staff([b.bar([b.quarters(48)]), b.bar([b.quarters(48)]), b.bar([b.quarters(48)])]),
    ]);
    const score = convert(b.document(masterBars, [bass, piano]));
    const clefs = (track: number, staff: number) =>
      score.tracks[track]?.staves[staff]?.bars.map((bar) => bar.clef as number);
    // alphaTab Clef: Neutral 0, C3 1, C4 2, F4 3, G2 4.
    expect(clefs(0, 0)).toEqual([3, 2, 2]);
    expect(clefs(1, 0)).toEqual([1, 1, 1]);
    expect(clefs(1, 1)).toEqual([3, 3, 3]);
  });
});

describe('drum-tab lines on percussion staves', () => {
  it('match what alphaTab’s own alphaTex importer builds for the same notes', () => {
    const settings = new alphaTab.Settings();
    settings.core.logLevel = alphaTab.LogLevel.None;
    const tex = alphaTab.importer.ScoreLoader.loadAlphaTex(
      String.raw`\track "D" { instrument percussion } \staff { score } (42 36 38).4 (49).4 (36).2`,
      settings,
    );
    const b = createBuilder('DT');
    const drums = b.track(
      'Drums',
      [
        b.staff([
          b.bar([
            [
              b.beat([b.note({ pitch: 42 }), b.note({ pitch: 36 }), b.note({ pitch: 38 })]),
              b.beat([b.note({ pitch: 49 })]),
              b.beat([b.note({ pitch: 36 })], { duration: b.duration(2) }),
            ],
          ]),
        ]),
      ],
      { instrument: { family: 'drums', midiProgram: 0, percussion: true } },
    );
    const score = convert(b.document([b.firstBar()], [drums]));
    const lines = (staff: alphaTab.model.Staff | undefined) =>
      staff?.bars[0]?.voices[0]?.beats.map((beat) =>
        beat.notes.map((note) => [note.string, Number.isNaN(note.fret)]),
      );
    const ours = score.tracks[0]?.staves[0];
    const theirs = tex.tracks[0]?.staves[0];
    expect(ours?.tuning).toEqual(theirs?.tuning);
    expect(ours?.tuning).toEqual([0, 0, 0, 0, 0, 0]);
    expect(lines(ours)).toEqual(lines(theirs));
    expect(lines(ours)).toEqual([
      [
        [6, true],
        [5, true],
        [4, true],
      ],
      [[6, true]],
      [[6, true]],
    ]);
  });
});

describe('brush span', () => {
  function brushScore() {
    const b = createBuilder('BR');
    const chord = () => [b.note({ string: 1, fret: 0 }), b.note({ string: 2, fret: 0 })];
    const guitar = b.track(
      'Guitar',
      [
        b.staff(
          [
            b.bar([
              [
                b.beat(chord(), { effects: { brush: { direction: 'down' } } }),
                b.beat(chord(), {
                  effects: { brush: { direction: 'up', duration: b.duration(32) } },
                }),
                b.beat(chord()),
                b.beat(chord()),
              ],
            ]),
          ],
          { stringed: { tuning: [64, 59, 55, 50, 45, 40], capo: 0, fretCount: 24 } },
        ),
      ],
      { instrument: { family: 'guitar', midiProgram: 24, percussion: false } },
    );
    return convert(b.document([b.firstBar()], [guitar]));
  }

  it('without a span: brush type set, span 0 (alphaTab has no model-level default)', () => {
    const beats = brushScore().tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats ?? [];
    // alphaTab BrushType: BrushUp 1, BrushDown 2.
    expect(beats.map((beat) => [beat.brushType as number, beat.brushDuration])).toEqual([
      [2, 0],
      [1, 120], // 1/32 = 3840 / 32 ticks
      [0, 0],
      [0, 0],
    ]);
  });

  it('is deterministic', () => {
    const spans = () =>
      brushScore().tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats.map((b) => b.brushDuration);
    expect(spans()).toEqual(spans());
  });
});

describe('mixer volume and pan in alphaTab’s 17 steps (0–16)', () => {
  function mixer(volume: number, pan: number) {
    const b = createBuilder('MX');
    const track = b.track('Piano', [b.staff([b.bar([b.quarters(60)])])], {
      mixer: { volume, pan, mute: false, solo: true },
    });
    const result = toAlphaTab(b.document([b.firstBar()], [track]));
    if (!result.ok) throw new Error('conversion failed');
    const info = result.score.tracks[0]?.playbackInfo;
    const rounded = result.diagnostics.some((d) => d.feature === 'track.mixer');
    return [info?.volume, info?.balance, info?.isSolo, rounded];
  }

  it.each([
    [0, -1, 0, 0, false],
    [1, 1, 16, 16, false],
    [0.75, 0, 12, 8, false],
    [0.7, -0.3, 11, 6, true], // 11.2 → 11, 5.6 → 6
    [0.53125, 0.0625, 9, 9, true], // 8.5 → 9 and 8.5 → 9: halves round up (Math.round)
    [0.03125, -0.9375, 1, 1, true], // 0.5 → 1, 0.5 → 1
  ])('volume %f, pan %f → %i, %i (rounded: %s)', (volume, pan, v, p, rounded) => {
    expect(mixer(volume, pan)).toEqual([v, p, true, rounded]);
  });
});
