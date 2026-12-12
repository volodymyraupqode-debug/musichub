// Independent intent of the Render Score mapping (ADR-0002 A3, A4, A12, A20–A23, A27). The
// expected alphaTab values are worked out by hand in the comments, not with the A22 functions the
// adapter uses.
import type * as alphaTab from '@coderline/alphatab';
import type { Note } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import {
  articulationsDocument,
  dynamicsDocument,
  endingsDocument,
  fermatasDocument,
  finishedDocument,
  fingeringDocument,
  ottavaDocument,
  percussionDocument,
  slursDocument,
  transposingDocument,
} from '../test-support/render-synthetic.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { renderHeadless } from '../test-support/render-svg.js';
import { fromAlphaTab } from '../import/from-alphatab.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { isKeyboardProgram } from './bars.js';
import { endingsMask } from './master-bars.js';
import { toAlphaTab } from './to-alphatab.js';

function convert(doc: unknown) {
  const result = toAlphaTab(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

const notesOf = (bar: alphaTab.model.Bar | undefined, voice = 0): alphaTab.model.Note[] =>
  (bar?.voices[voice]?.beats ?? []).flatMap((beat) => beat.notes);

const features = (diagnostics: readonly Diagnostic[], severity?: Diagnostic['severity']) =>
  diagnostics.filter((d) => !severity || d.severity === severity).map((d) => d.feature);

/** alphaTab `NoteAccidentalMode`. */
const MODE = { Default: 0, ForceNatural: 2, ForceSharp: 3, ForceFlat: 5, ForceDoubleFlat: 6 };

describe('transposing staves: written keys and spellings (A22)', () => {
  const { score, diagnostics } = convert(transposingDocument());
  const [clarinet, horn, guitar, piano] = score.tracks.map((track) => track.staves[0]);
  const keys = (staff: alphaTab.model.Staff | undefined) =>
    staff?.bars.map((bar) => [bar.keySignature as number, bar.keySignatureType as number]);

  it('keeps transpositions display-only: displayTranspositionPitch, never playback transposition', () => {
    expect(clarinet?.displayTranspositionPitch).toBe(-2);
    expect(horn?.displayTranspositionPitch).toBe(-7);
    expect(guitar?.displayTranspositionPitch).toBe(-12);
    expect(piano?.displayTranspositionPitch).toBe(0);
    for (const staff of [clarinet, horn, guitar, piano]) expect(staff?.transpositionPitch).toBe(0);
  });

  it('gives each staff bar its written key', () => {
    // Concert B major (5♯), then F major (1♭).
    // B♭ clarinet (+2 semitones written): C♯ major (7♯) or D♭ major (5♭) → fewer accidentals: D♭;
    //   then G major (1♯).
    expect(keys(clarinet)).toEqual([
      [-5, 0],
      [1, 0],
    ]);
    // Horn in F (+7 written): F♯ (6♯) or G♭ (6♭) tie → the concert key's sign: F♯; then C major.
    expect(keys(horn)).toEqual([
      [6, 0],
      [0, 0],
    ]);
    // Octave transposition and non-transposing staves keep the concert key.
    expect(keys(guitar)).toEqual([
      [5, 0],
      [-1, 0],
    ]);
    expect(keys(piano)).toEqual(keys(guitar));
  });

  it('forces the written spelling of spelled notes and leaves unspelled notes to alphaTab', () => {
    // In D♭ major: concert B → written D♭; A♯ → C; B♭ → D𝄫 (same fifths shift as the key).
    expect(notesOf(clarinet?.bars[0]).map((note) => note.accidentalMode as number)).toEqual([
      MODE.ForceFlat,
      MODE.ForceNatural,
      MODE.ForceDoubleFlat,
      MODE.Default,
    ]);
    // In G major: F → G, B♭ → C; unspelled notes are left to alphaTab. (A spelling that does not
    // spell its pitch is invalid MHD since owner decision M4, so every spelling here is used.)
    expect(notesOf(clarinet?.bars[1]).map((note) => note.accidentalMode as number)).toEqual([
      MODE.ForceNatural,
      MODE.ForceNatural,
      MODE.Default,
      MODE.Default,
    ]);
    expect(diagnostics.filter((d) => d.feature === 'note.spelling')).toEqual([]);
  });

  it('plays and displays the sounding pitch: written = sounding − transposition', () => {
    const note = notesOf(clarinet?.bars[0])[0];
    expect(note?.calculateRealValue(true, false)).toBe(71);
    expect(note?.displayValue).toBe(73);
    // Guitar: string 2 (B, 59) + capo 2 + fret 0 = 61 sounding.
    expect(notesOf(guitar?.bars[0])[0]?.calculateRealValue(true, false)).toBe(61);
    expect(guitar?.capo).toBe(2);
    expect(guitar?.tuning).toEqual([64, 59, 55, 50, 45, 40]);
  });
});

describe('dynamics per staff and voice number in score order (A23)', () => {
  const { score } = convert(dynamicsDocument());
  const [upper, lower] = score.tracks[0]?.staves ?? [];
  const dynamics = (bar: alphaTab.model.Bar | undefined, voice: number) =>
    bar?.voices[voice]?.beats.filter((b) => !b.isEmpty).map((b) => b.dynamics as number);
  // alphaTab DynamicValue: P = 2, F = 5, FF = 6.

  it('a mark applies to its own voice only; the other voice starts at f', () => {
    expect(dynamics(upper?.bars[0], 0)).toEqual([5, 2, 2, 2]);
    expect(dynamics(upper?.bars[0], 1)).toEqual([5, 5, 5, 5]);
  });

  it('carries across bars, also over a bar where the voice is absent', () => {
    expect(dynamics(upper?.bars[1], 0)).toEqual([2, 2, 2, 2]);
    expect(upper?.bars[1]?.voices[1]?.beats.every((b) => b.isEmpty)).toBe(true);
    expect(dynamics(upper?.bars[2], 0)).toEqual([2, 2, 2, 2]);
    expect(dynamics(upper?.bars[2], 1)).toEqual([6, 6, 6, 6]);
  });

  it('keeps staves independent', () => {
    for (const bar of lower?.bars ?? []) expect(dynamics(bar, 0)).toEqual([5, 5, 5, 5]);
  });
});

describe('ottava (A3)', () => {
  const { score, diagnostics } = convert(ottavaDocument());
  const staff = score.tracks[0]?.staves[0];
  const ottavas = (bar: alphaTab.model.Bar | undefined) =>
    bar?.voices.flatMap((voice) =>
      // Placeholder beats of padding voices are invisible and have no MHD beat.
      voice.beats.filter((beat) => !beat.isEmpty).map((beat) => beat.ottava as number),
    );
  // alphaTab Ottavia: _8va = 1, Regular = 2, _15mb = 4.

  it('sets the line on every beat of every voice of its bar, grace beats included', () => {
    const first = staff?.bars[0];
    expect(first?.voices[0]?.beats[0]?.graceType as number).toBe(2);
    expect(ottavas(first)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(ottavas(staff?.bars[1])).toEqual([2, 2, 2, 2]);
    expect(ottavas(staff?.bars[2])).toEqual([4, 4, 4, 4]);
  });

  it('is never a clef ottava and never changes the sounding pitch', () => {
    for (const bar of staff?.bars ?? []) expect(bar.clefOttava as number).toBe(2);
    expect(notesOf(staff?.bars[0])[0]?.calculateRealValue(true, false)).toBe(84);
  });

  it('reports a line that a tab-only staff cannot show (ottava-not-displayed)', () => {
    expect(diagnostics.filter((d) => d.feature === 'bar.ottava')).toMatchObject([
      { code: 'render-limited', severity: 'warning', location: { track: 1, bar: 0 } },
    ]);
  });
});

describe('percussion articulations (A1, A12)', () => {
  const { score, diagnostics } = convert(percussionDocument());
  const track = score.tracks[0];
  const staff = track?.staves[0];
  const articulation = (note: alphaTab.model.Note | undefined) =>
    track?.percussionArticulations[note?.percussionArticulation ?? -1];
  const ids = (bar: alphaTab.model.Bar | undefined) =>
    notesOf(bar).map((note) => [articulation(note)?.id, articulation(note)?.outputMidiNumber]);

  it('maps GM keys and techniques to alphaTab articulations', () => {
    // 42+halfOpen → 92 (GM 46, A12); 36; 46+halfOpen → 92; 59+edge → 59; 38+rimshot → 91 (GM 38);
    // plain 59 → 126 (alphaTab's plain ride 2); 40+rimshot has no articulation → plain 40.
    expect(ids(staff?.bars[0])).toEqual([
      [92, 46],
      [36, 36],
      [92, 46],
      [59, 59],
      [91, 38],
      [126, 59],
      [40, 40],
    ]);
    // 51+edge → 93; 49+choke → 97; plain 42; GM 27 and GM 91 have no built-in plain articulation
    // (alphaTab's id 91 is the snare rimshot, GM 38): custom ones keep the key.
    expect(ids(staff?.bars[1])).toEqual([
      [93, 51],
      [97, 49],
      [42, 42],
      [27, 27],
      [91, 91],
    ]);
  });

  it('registers articulation id 59 (regression found in S2)', () => {
    expect(
      track?.percussionArticulations.some((a) => a.id === 59 && a.outputMidiNumber === 59),
    ).toBe(true);
  });

  it('plays each note at its GM key (42 + halfOpen as 46, A12)', () => {
    expect(notesOf(staff?.bars[0]).map((note) => note.calculateRealValue(true, false))).toEqual([
      46, 36, 46, 59, 38, 59, 40,
    ]);
  });

  it('reports each difference: A12 as info, a lost technique, custom keys, a hidden ottava', () => {
    expect(
      diagnostics.filter((d) => d.severity !== 'info' || d.feature === 'note.pitch'),
    ).toMatchObject([
      {
        code: 'approximated',
        severity: 'info',
        feature: 'note.pitch',
        location: { bar: 0, beat: 0 },
      },
      {
        code: 'unsupported',
        severity: 'warning',
        feature: 'note.drumTechnique',
        location: { bar: 0, beat: 3, note: 1 },
      },
      { code: 'render-limited', feature: 'note.pitch', location: { bar: 1, beat: 2 } },
      { code: 'render-limited', feature: 'note.pitch', location: { bar: 1, beat: 3 } },
      { code: 'render-limited', feature: 'bar.ottava', location: { bar: 2 } },
    ]);
  });

  it('gives the percussion staff six drum-tab lines and no key', () => {
    expect(staff?.isPercussion).toBe(true);
    expect(staff?.tuning).toEqual([0, 0, 0, 0, 0, 0]);
    for (const bar of staff?.bars ?? []) expect(bar.keySignature as number).toBe(0);
  });
});

describe('alternate endings (A27)', () => {
  it('builds the 32-bit mask without truncating or wrapping', () => {
    expect(endingsMask([1, 2, 3, 4, 5, 6, 7, 8])).toBe(255);
    expect(endingsMask([9])).toBe(256);
    expect(endingsMask([32])).toBe(-2147483648); // bit 31: alphaTab's own int32 form
    expect(endingsMask([1, 32])).toBe(-2147483647);
    expect(endingsMask([33])).toBe(0); // never wrapped onto ending 1
    expect(endingsMask([1, 33, 64])).toBe(1);
  });

  it('keeps endings 9–32 and reports that alphaTab draws numbers 1–8 only', () => {
    const { score, diagnostics } = convert(endingsDocument(10));
    expect(score.masterBars.map((m) => m.alternateEndings)).toEqual([0, 511, 512, 0]);
    expect(diagnostics.filter((d) => d.feature === 'masterBar.alternateEndings')).toMatchObject([
      {
        code: 'render-limited',
        severity: 'warning',
        location: { bar: 1 },
        detail: expect.stringContaining('Ending 9 is') as string,
      },
      {
        code: 'render-limited',
        severity: 'warning',
        location: { bar: 2 },
        detail: expect.stringContaining('Ending 10 is') as string,
      },
    ]);
  });

  it('headless SVG evidence: the numbers 1–8 are drawn, 9 and 10 are not', () => {
    const { score } = convert(endingsDocument(10));
    const svg = renderHeadless(score).parts.join('');
    expect(svg).toContain('1. 2. 3. 4. 5. 6. 7. 8. ');
    expect(svg).not.toContain('9. ');
    expect(svg).not.toContain('10. ');
  });

  it('endings 1–8: kept and numbered, no diagnostic', () => {
    const { score, diagnostics } = convert(endingsDocument(8));
    expect(score.masterBars.map((m) => m.alternateEndings)).toEqual([0, 127, 128, 0]);
    expect(diagnostics.filter((d) => d.feature === 'masterBar.alternateEndings')).toEqual([]);
  });

  it('ending 32: kept in bit 32 (never wrapped), render-limited, and read back by the importer', () => {
    const doc = endingsDocument(32);
    const result = convert(doc);
    // Bar 1 holds endings 1–31 (bits 0–30), bar 2 ending 32 (bit 31, alphaTab's int32 form).
    expect(result.score.masterBars.map((m) => m.alternateEndings)).toEqual([
      0, 2147483647, -2147483648, 0,
    ]);
    expect(
      result.diagnostics
        .filter((d) => d.feature === 'masterBar.alternateEndings')
        .map((d) => [d.code, d.severity, d.location, d.mhdIds]),
    ).toEqual([
      ['render-limited', 'warning', { bar: 1 }, [doc.masterBars[1]?.id]],
      ['render-limited', 'warning', { bar: 2 }, [doc.masterBars[2]?.id]],
    ]);
    const back = fromAlphaTab(result.score, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('RT'),
    });
    if (!back.ok) throw new Error(JSON.stringify(back.diagnostics));
    expect(back.document.masterBars[2]?.alternateEndings).toEqual([32]);
    expect(back.document.masterBars[1]?.alternateEndings).toEqual(
      Array.from({ length: 31 }, (_, index) => index + 1),
    );
  });

  it('ending 33 fails closed: no Score, one error naming the bar and the ending', () => {
    const doc = endingsDocument(33);
    const result = toAlphaTab(doc);
    expect(result.ok).toBe(false);
    expect('score' in result).toBe(false);
    expect('idMap' in result).toBe(false);
    expect(result.diagnostics).toEqual([
      {
        code: 'unsupported',
        severity: 'error',
        aspect: 'all',
        feature: 'masterBar.alternateEndings',
        mhdIds: [doc.masterBars[2]?.id],
        location: { bar: 2 },
        detail: expect.stringContaining('Ending 33 is above 32') as string,
      },
    ]);
    expect(result.issues).toEqual([]);
  });

  it('ending 34 fails closed: every bar with an ending above 32 is named, none is dropped', () => {
    const doc = endingsDocument(34);
    const result = toAlphaTab(doc);
    expect(result.ok).toBe(false);
    expect('score' in result).toBe(false);
    expect(result.diagnostics.map((d) => [d.code, d.severity, d.location, d.mhdIds])).toEqual([
      ['unsupported', 'error', { bar: 1 }, [doc.masterBars[1]?.id]],
      ['unsupported', 'error', { bar: 2 }, [doc.masterBars[2]?.id]],
    ]);
    expect(result.diagnostics[0]?.detail).toContain('Ending 33 is above 32');
    expect(result.diagnostics[1]?.detail).toContain('Ending 34 is above 32');
  });

  it('never returns a successful conversion for a document with an ending above 32', () => {
    for (const highest of [33, 34, 40, 64, 99]) {
      const result = toAlphaTab(endingsDocument(highest));
      expect(result.ok, `${highest} passes`).toBe(false);
      expect(result.diagnostics.every((d) => d.severity === 'error')).toBe(true);
    }
    for (const highest of [2, 8, 9, 31, 32]) {
      expect(toAlphaTab(endingsDocument(highest)).ok, `${highest} passes`).toBe(true);
    }
  });
});

describe('slurs (A21)', () => {
  const doc = slursDocument();
  const { idMap, diagnostics } = convert(doc);
  const track = doc.tracks[0];
  const note = (id: string | undefined) => idMap.get<alphaTab.model.Note>(id ?? '');
  const slurs = track?.slurs ?? [];

  it('links overlapping, chained, nested, cross-bar, cross-voice and cross-staff slurs', () => {
    for (const slur of slurs.slice(0, 7)) {
      const from = note(slur.from);
      const to = note(slur.to);
      expect(from?.slurDestination).toBe(to);
      expect(to?.slurOrigin).toBe(from);
      expect(to?.isSlurDestination).toBe(true);
    }
  });

  it('reports the slurs that share a start or an end with an earlier slur', () => {
    const reported = diagnostics.filter((d) => d.feature === 'track.slurs');
    expect(reported.map((d) => d.mhdIds[0])).toEqual([slurs[7]?.id, slurs[8]?.id]);
    expect(reported.map((d) => d.detail)).toEqual([
      expect.stringContaining('shares its start') as string,
      expect.stringContaining('shares its end') as string,
    ]);
    expect(note(slurs[8]?.from)?.slurDestination).toBeNull();
  });
});

describe('articulations, fingering, velocity and hands (A20, A49)', () => {
  const { score, diagnostics } = convert(articulationsDocument());
  const notes = notesOf(score.tracks[0]?.staves[0]?.bars[0]);

  it('maps tenuto alone to Tenuto and keeps the accent when both are present', () => {
    // alphaTab AccentuationType: Normal 1, Heavy 2, Tenuto 3.
    expect(notes.map((n) => n.accentuated as number)).toEqual([3, 1, 2, 0]);
    expect(notes[2]?.isStaccato).toBe(true);
    expect(diagnostics.find((d) => d.feature === 'note.effects.tenuto')).toMatchObject({
      code: 'unsupported',
      severity: 'warning',
      aspect: 'notation',
      location: { beat: 1 },
    });
  });

  it('maps both hands (A49) and reports velocity and hands', () => {
    expect(notes[3]?.rightHandFinger as number).toBe(1);
    // MHD left-hand finger 2 (middle) is alphaTab MiddleFinger 2.
    expect(notes[3]?.leftHandFinger as number).toBe(2);
    expect(features(diagnostics)).not.toContain('note.effects.fingering.left');
    expect(features(diagnostics)).toEqual(
      expect.arrayContaining(['note.velocity', 'note.hand', 'staff.hand']),
    );
    expect(diagnostics.find((d) => d.feature === 'note.velocity')).toMatchObject({
      code: 'playback-ignored',
      severity: 'info',
      aspect: 'playback',
    });
  });
});

describe('fermatas (A4)', () => {
  const { score, diagnostics } = convert(fermatasDocument());

  it('places fermatas on beats at their exact tick and never moves the others', () => {
    // Bar 0: [0, 1] → tick 0 (medium = 1). [1, 7] is not a whole tick. Bar 1: [1, 8] = tick 480,
    // where no quarter-note beat starts; [3, 4] = tick 2880, long (2).
    expect(
      [...(score.masterBars[0]?.fermata ?? new Map())].map(([t, f]) => [t, f.type as number]),
    ).toEqual([[0, 1]]);
    expect(
      [...(score.masterBars[1]?.fermata ?? new Map())].map(([t, f]) => [t, f.type as number]),
    ).toEqual([[2880, 2]]);
    expect(score.tracks[0]?.staves[0]?.bars[1]?.voices[0]?.beats[3]?.fermata?.type as number).toBe(
      2,
    );
    expect(
      diagnostics.filter((d) => d.feature === 'masterBar.fermatas').map((d) => d.location),
    ).toEqual([{ bar: 0 }, { bar: 1 }]);
  });
});

describe('values alphaTab changes in finish() are reported', () => {
  const { score, diagnostics } = convert(finishedDocument());
  const beats = score.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats ?? [];

  it('grace durations follow the grace group size', () => {
    expect(beats.slice(0, 4).map((b) => b.duration as number)).toEqual([8, 4, 16, 16]);
    expect(
      diagnostics.filter((d) => d.feature === 'beat.duration').map((d) => d.location?.beat),
    ).toEqual([0, 2, 3]);
  });

  it('bends, slides, hammer-ons and pre-bent spellings', () => {
    expect(features(diagnostics, 'warning')).toEqual(
      expect.arrayContaining([
        'note.effects.bend',
        'note.effects.slideOut',
        'note.effects.hammerPullOrigin',
        'note.spelling',
      ]),
    );
    // The plain 0 → 4 bend is unchanged and not reported.
    expect(diagnostics.filter((d) => d.feature === 'note.effects.bend')).toHaveLength(1);
  });

  it('reports extensions, rounded mixer values, the colour token and a family the program does not give', () => {
    expect(
      diagnostics.filter((d) => d.severity === 'info').map((d) => [d.code, d.feature]),
    ).toEqual(
      expect.arrayContaining([
        ['extension-ignored', 'extensions.acme.notes'],
        ['approximated', 'track.mixer'],
        ['unsupported', 'track.color'],
        ['unsupported', 'track.instrument.family'],
        ['unsupported', 'staff.stringed.fretCount'],
      ]),
    );
    const info = score.tracks[0]?.playbackInfo;
    expect([info?.volume, info?.balance]).toEqual([11, 6]); // 0.7 × 16 = 11.2; (−0.3 + 1) × 8 = 5.6
  });
});

describe.each(RENDER_INPUTS)('Render Score boundary: $name', ({ load }) => {
  it('every track keeps the placeholder MIDI channels 0/0 (no channel allocation, PR 4c)', () => {
    const { score } = convert(load());
    for (const track of score.tracks) {
      expect([track.playbackInfo.primaryChannel, track.playbackInfo.secondaryChannel]).toEqual([
        0, 0,
      ]);
    }
  });

  it('adds no implicit repeat start (A10 is Playback Score work, PR 4c)', () => {
    const doc = load();
    const { score } = convert(doc);
    expect(score.masterBars.map((m) => m.isRepeatStart)).toEqual(
      doc.masterBars.map((m) => m.repeatStart === true),
    );
  });
});

describe('natural harmonics without a harmonic fret (owner decision D1)', () => {
  /** alphaTab `HarmonicType`: None 0, Natural 1, Artificial 2. */
  const HARMONIC = { None: 0, Natural: 1, Artificial: 2 };
  const b = createBuilder('HA');
  const guitar = (notes: Note[]) =>
    b.document(
      [b.firstBar()],
      [
        b.track(
          'Guitar',
          [
            b.staff([b.bar([notes.map((note) => b.beat([note]))])], {
              display: { standard: true, tab: true, slash: false, numbered: false },
              stringed: { tuning: [64, 59, 55, 50, 45, 40], capo: 0, fretCount: 24 },
            }),
          ],
          { instrument: { family: 'guitar', midiProgram: 24, percussion: false } },
        ),
      ],
    );

  it('an explicit harmonic fret wins over the note fret (2 → alphaTab node 2.4)', () => {
    const doc = guitar([
      b.note({ string: 1, fret: 12, effects: { harmonic: { type: 'natural', fret: 7 } } }),
      b.note({ string: 1, fret: 5, effects: { harmonic: { type: 'natural', fret: 2 } } }),
      b.note({ string: 1, fret: 0 }),
      b.note({ string: 1, fret: 0 }),
    ]);
    const notes = notesOf(convert(doc).score.tracks[0]?.staves[0]?.bars[0]);
    expect(notes.slice(0, 2).map((n) => [n.harmonicType, n.harmonicValue])).toEqual([
      [HARMONIC.Natural, 7],
      [HARMONIC.Natural, 2.4],
    ]);
  });

  it('without a harmonic fret the note fret is used: the harmonic sounds above the open string', () => {
    const doc = guitar([
      b.note({ string: 1, fret: 5, effects: { harmonic: { type: 'natural' } } }),
      b.note({ string: 2, fret: 7, effects: { harmonic: { type: 'natural' } } }),
      b.note({ string: 1, fret: 0 }),
      b.note({ string: 1, fret: 0 }),
    ]);
    const result = convert(doc);
    const [five, seven] = notesOf(result.score.tracks[0]?.staves[0]?.bars[0]);
    // The 5th-fret node of open E4 (64) sounds two octaves (24) above the open string: 88.
    expect([five?.harmonicType, five?.harmonicValue, five?.realValue]).toEqual([
      HARMONIC.Natural,
      5,
      88,
    ]);
    // The 7th-fret node of open B3 (59) sounds an octave and a fifth (19) above it: 78.
    expect([seven?.harmonicType, seven?.harmonicValue, seven?.realValue]).toEqual([
      HARMONIC.Natural,
      7,
      78,
    ]);
    expect(features(result.diagnostics)).not.toContain('note.effects.harmonic');
  });

  it('the fallback is for natural harmonics only: an artificial harmonic without a fret keeps value 0', () => {
    const doc = guitar([
      b.note({ string: 1, fret: 5, effects: { harmonic: { type: 'artificial' } } }),
      b.note({ string: 1, fret: 5, effects: { harmonic: { type: 'pinch' } } }),
      b.note({ string: 1, fret: 0 }),
      b.note({ string: 1, fret: 0 }),
    ]);
    const [artificial, pinch] = notesOf(convert(doc).score.tracks[0]?.staves[0]?.bars[0]);
    expect([artificial?.harmonicType, artificial?.harmonicValue]).toEqual([HARMONIC.Artificial, 0]);
    expect(pinch?.harmonicValue).toBe(0);
  });

  it('neither a harmonic fret nor a note fret: no value is invented, the harmonic is reported', () => {
    const piano = b.document(
      [b.firstBar()],
      [
        b.track('Piano', [
          b.staff([
            b.bar([
              [
                b.beat([b.note({ pitch: 60, effects: { harmonic: { type: 'natural' } } })], {
                  duration: b.duration(1),
                }),
              ],
            ]),
          ]),
        ]),
      ],
    );
    const result = convert(piano);
    const note = notesOf(result.score.tracks[0]?.staves[0]?.bars[0])[0];
    const id = piano.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0]?.id;
    expect([note?.harmonicType, note?.harmonicValue, note?.realValue]).toEqual([
      HARMONIC.None,
      0,
      60,
    ]);
    expect(result.diagnostics.filter((d) => d.feature === 'note.effects.harmonic')).toEqual([
      {
        code: 'unsupported',
        severity: 'warning',
        aspect: 'all',
        feature: 'note.effects.harmonic',
        mhdIds: [id],
        location: { track: 0, staff: 0, bar: 0, voice: 0, beat: 0, note: 0 },
        detail:
          'A natural harmonic needs a harmonic fret or a note fret; this note has neither, so the harmonic is not in the Render Score',
      },
    ]);
  });

  it('regression GA0000000307 (guitar-basic): drawn at the harmonic an octave above the fretted pitch', () => {
    const input = RENDER_INPUTS.find((candidate) => candidate.name === 'mhd-guitar-basic');
    if (!input) throw new Error('input missing');
    const result = convert(input.load());
    const note = result.idMap.get<alphaTab.model.Note>('GA0000000307');
    // String 1 (E4, 64) + capo + fret 12; the 12th-fret node adds an octave: real 78, written an
    // octave up for guitar: display 90 (was 66 / 78 before D1).
    expect([note?.fret, note?.harmonicValue, note?.harmonicPitch]).toEqual([12, 12, 12]);
    expect([note?.realValue, note?.displayValue]).toEqual([78, 90]);
  });
});

describe('left-hand fingering (A49: MHD 0 open string … 4 little, 5 thumb)', () => {
  const { score, diagnostics } = convert(fingeringDocument());
  const guitar = [0, 1].flatMap((bar) => notesOf(score.tracks[0]?.staves[0]?.bars[bar]));
  const piano = notesOf(score.tracks[1]?.staves[0]?.bars[0]);

  it('maps every MHD value to its alphaTab finger (0 → NoOrDead, 5 → Thumb)', () => {
    // alphaTab Fingers: Unknown -2, NoOrDead -1, Thumb 0, Index 1, Middle 2, Annular 3, Little 4.
    expect(guitar.map((n) => n.leftHandFinger as number)).toEqual([-1, 1, 2, 3, 4, 0, -2, -2]);
    expect(piano.map((n) => n.leftHandFinger as number)).toEqual([-1, 0, -2, -2]);
  });

  it('keeps the right hand and other effects of the same notes; absent fingering stays Unknown', () => {
    expect(guitar.map((n) => n.rightHandFinger as number)).toEqual([-2, 3, -2, -2, -2, -2, -2, 2]);
    expect(guitar[1]?.isPalmMute).toBe(true);
    expect(guitar[5]?.isStaccato).toBe(true);
    expect(guitar.map((n) => [n.string, n.fret])).toEqual([
      [2, 0],
      [2, 2],
      [3, 2],
      [4, 2],
      [5, 3],
      [1, 3],
      [6, 0],
      [6, 1],
    ]);
  });

  it('reports only finger 0 on a keyboard program as render-limited', () => {
    const fingering = diagnostics.filter((d) => d.feature === 'note.effects.fingering.left');
    expect(fingering).toEqual([
      expect.objectContaining({
        code: 'render-limited',
        severity: 'warning',
        aspect: 'notation',
        location: { track: 1, staff: 0, bar: 0, voice: 0, beat: 0, note: 0 },
      }),
    ]);
  });

  it('classifies keyboard programs as alphaTab 1.9.0 does (0–7, 16–23)', () => {
    expect([0, 7, 8, 15, 16, 23, 24, 25].map(isKeyboardProgram)).toEqual([
      true,
      true,
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
  });
});
