// Mapping and loss policy on own-authored alphaTex scores and on loaded Scores changed in memory
// (MUSIC_ENGINE.md §4.1a, ADR-0002 A26). Changing a loaded Score in a test only simulates input
// alphaTab can produce; the importer itself never changes a Score.
import * as alphaTab from '@coderline/alphatab';
import type { Beat, MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { SYNTHETIC_TEX } from '../test-support/synthetic.js';
import { fromAlphaTab } from './from-alphatab.js';
import type { ImportResult } from './types.js';

type Score = alphaTab.model.Score;

const tex = (source: string): Score => alphaTab.importer.ScoreLoader.loadAlphaTex(source);
const PIANO = String.raw`\title "T" \track "Piano" { instrument 0 } \staff { score } C4 D4 E4 F4 | G4 A4 B4 C5`;
const GUITAR = String.raw`\title "T" \track "Guitar" { instrument 25 } \staff { tabs } \tuning (e4 b3 g3 d3 a2 e2) 3.6 5.6 7.5 9.5 | 0.1 1.1 2.1 3.1`;

function run(score: Score): ImportResult {
  return fromAlphaTab(score, { documentId: DOCUMENT_ID, generateId: sequentialIds() });
}

function ok(score: Score): { doc: MhdDocument; diagnostics: Diagnostic[] } {
  const result = run(score);
  if (!result.ok) throw new Error(JSON.stringify([result.diagnostics, result.issues]));
  expect(result.issues).toEqual([]);
  return { doc: result.document, diagnostics: result.diagnostics };
}

function failed(score: Score): Extract<ImportResult, { ok: false }> {
  const result = run(score);
  expect(result.ok).toBe(false);
  expect(result).not.toHaveProperty('document');
  if (result.ok) throw new Error('expected a failure');
  return result;
}

const codes = (diagnostics: readonly Diagnostic[]) =>
  diagnostics.map((d) => [d.code, d.severity, d.feature]);

function firstBeat(score: Score, track = 0, bar = 0, beat = 0): alphaTab.model.Beat {
  const value = score.tracks[track]?.staves[0]?.bars[bar]?.voices[0]?.beats[beat];
  if (!value) throw new Error('no beat');
  return value;
}

function beats(doc: MhdDocument, track = 0, voice = 0): Beat[] {
  return (doc.tracks[track]?.staves[0]?.bars ?? []).flatMap(
    (bar) => bar.voices[voice]?.beats ?? [],
  );
}

describe('guitar notation and effects', () => {
  it('maps string, fret, tuning, capo and the octave transposition', () => {
    const { doc, diagnostics } = ok(tex(SYNTHETIC_TEX.guitarEffects));
    expect(diagnostics).toEqual([]);
    expect(doc.tracks[0]?.instrument.family).toBe('guitar');
    expect(doc.tracks[0]?.staves[0]).toMatchObject({
      stringed: { tuning: [64, 59, 55, 50, 45, 40], capo: 0, fretCount: 24 },
      transpositionPitch: -12,
    });
    const notes = beats(doc).map((b) => b.notes);
    expect(notes[0]).toMatchObject([
      { string: 6, fret: 3, effects: { hammerPullOrigin: true, palmMute: true } },
    ]);
    expect(notes[1]?.[0]?.effects?.bend?.[0]).toEqual({ offset: 0, value: 0 });
    expect(notes[2]?.[0]?.effects).toEqual({ slideOut: 'legato' });
    expect(notes[3]?.[0]?.effects).toEqual({
      deadNote: true,
      ghost: true,
      staccato: true,
      accent: 'normal',
    });
    expect(notes[4]?.[0]?.effects).toEqual({ harmonic: { type: 'natural', fret: 12 } });
    expect(notes[5]?.[0]?.effects).toEqual({ letRing: true, vibrato: 'slight' });
    expect(notes[6]?.[0]?.effects).toEqual({ trill: { fret: 4, speed: 16 } });
    expect(notes[7]?.[0]?.effects).toEqual({ fingering: { right: 'i' } });
    expect(beats(doc)[8]?.effects).toEqual({
      brush: { direction: 'up', duration: { value: 64, dots: 0 } },
    });
    expect(beats(doc)[9]?.effects).toEqual({ tremoloPicking: 8, pickStroke: 'down' });
    expect(beats(doc)[10]?.effects).toEqual({ pickStroke: 'up', tap: true });
    expect(beats(doc)[11]?.rest).toBe(true);
  });

  it('fretCount is max(24, highest used fret) (K5)', () => {
    const score = tex(GUITAR);
    const note = firstBeat(score).notes[0];
    if (note) note.fret = 30;
    expect(ok(score).doc.tracks[0]?.staves[0]?.stringed?.fretCount).toBe(30);
  });

  it('left-hand fingering is reported as unsupported (K13)', () => {
    const score = tex(GUITAR.replace('3.6 5.6', '3.6{lf 2} 5.6'));
    const { doc, diagnostics } = ok(score);
    expect(codes(diagnostics)).toEqual([['unsupported', 'warning', 'note.effects.fingering.left']]);
    expect(beats(doc)[0]?.notes[0]).not.toHaveProperty('effects');
  });

  it('a sounding alphaTab transposition on a stringed staff fails the import', () => {
    const score = tex(GUITAR);
    const staff = score.tracks[0]?.staves[0];
    if (staff) staff.transpositionPitch = 2;
    expect(codes(failed(score).diagnostics)).toEqual([
      ['unsupported', 'error', 'staff.transpositionPitch'],
    ]);
  });

  it('a note without string and fret on a stringed staff fails the import', () => {
    const score = tex(GUITAR);
    const note = firstBeat(score).notes[0];
    if (note) {
      note.string = Number.NaN;
      note.octave = 4;
      note.tone = 0;
    }
    expect(codes(failed(score).diagnostics)).toEqual([['unsupported', 'error', 'note.string']]);
  });

  it('pick slides, ornaments and invisible notes are reported', () => {
    const score = tex(GUITAR);
    const [a, b, c] = [0, 1, 2].map((i) => firstBeat(score, 0, 0, i).notes[0]);
    if (a && b && c) {
      a.slideOutType = alphaTab.model.SlideOutType.PickSlideDown;
      b.ornament = alphaTab.model.NoteOrnament.Turn;
      c.isVisible = false;
    }
    expect(codes(ok(score).diagnostics)).toEqual([
      ['unsupported', 'warning', 'note.effects.slideOut'],
      ['unsupported', 'warning', 'note.effects'],
      ['unsupported', 'warning', 'note'],
    ]);
  });
});

describe('percussion (MUSIC_ENGINE.md §4.2, A12, B1)', () => {
  it('maps articulations to GM keys and drum techniques; an unmapped one keeps its GM key', () => {
    const { doc, diagnostics } = ok(tex(SYNTHETIC_TEX.percussion));
    expect(doc.tracks[0]?.instrument).toMatchObject({ family: 'drums', percussion: true });
    expect(beats(doc).map((b) => [b.notes[0]?.pitch, b.notes[0]?.drumTechnique])).toEqual([
      [42, undefined],
      [46, 'halfOpen'],
      [38, 'rimshot'],
      [51, 'edge'],
      [59, 'edge'],
      [59, undefined],
      [49, 'choke'],
      [51, undefined],
    ]);
    // alphaTex leaves a program-25 instrument automation on the drum track (spike S2 finding).
    expect(codes(diagnostics)).toEqual([
      ['unsupported', 'warning', 'beat.effects'],
      ['unsupported', 'warning', 'note.drumTechnique'],
    ]);
    expect(doc).not.toHaveProperty('extensions');
  });

  it('an articulation without a GM key fails the import', () => {
    const score = tex(SYNTHETIC_TEX.percussion);
    const articulation = score.tracks[0]?.percussionArticulations[0];
    if (articulation) articulation.outputMidiNumber = 200;
    expect(
      failed(score).diagnostics.some((d) => d.severity === 'error' && d.feature === 'note.pitch'),
    ).toBe(true);
  });

  it('a track that mixes percussion and pitched staves fails the import', () => {
    const score = tex(
      String.raw`\title "T" \track "Piano" { instrument 0 } \staff { score } C4.1 \staff { score } C3.1`,
    );
    const staff = score.tracks[0]?.staves[1];
    if (staff) staff.isPercussion = true;
    expect(failed(score).diagnostics.some((d) => d.feature === 'track.instrument.percussion')).toBe(
      true,
    );
  });
});

describe('keyboard, dynamics, rhythm', () => {
  it('maps the sustain pedal, grace notes and dynamics; pppp is reported, no mark (A23)', () => {
    const { doc, diagnostics } = ok(tex(SYNTHETIC_TEX.pianoPedalDynamics));
    expect(codes(diagnostics)).toEqual([['unsupported', 'warning', 'beat.dynamic']]);
    expect(doc.masterBars[0]?.keySignature).toEqual({ fifths: 2, mode: 'major' });
    expect(doc.tracks[0]?.staves[0]?.bars[1]?.sustainPedal).toEqual([
      { position: [0, 1], type: 'down' },
      { position: [1, 2], type: 'up' },
    ]);
    expect(beats(doc).map((b) => b.dynamic)).toEqual([
      undefined,
      'p',
      ...Array<undefined>(7).fill(undefined),
    ]);
    expect(beats(doc)[5]?.grace).toBe('beforeBeat');
    // No explicit accidental mode in alphaTex: no spelling is invented (K2).
    for (const beat of beats(doc)) expect(beat.notes[0]).not.toHaveProperty('spelling');
  });

  it('a mark in one voice only leaves the other voice at the default f (A23)', () => {
    const score = tex(SYNTHETIC_TEX.voiceDynamics);
    // alphaTex carries the dynamic into the next voice; set the second voice back to F in memory.
    for (const bar of score.tracks[0]?.staves[0]?.bars ?? []) {
      for (const beat of bar.voices[1]?.beats ?? []) beat.dynamics = alphaTab.model.DynamicValue.F;
    }
    const { doc } = ok(score);
    expect(beats(doc, 0, 0)[0]?.dynamic).toBe('mp');
    expect(beats(doc, 0, 1).every((b) => b.dynamic === undefined)).toBe(true);
  });

  it('maps triplet feel changes and tuplets', () => {
    const { doc } = ok(tex(SYNTHETIC_TEX.tripletFeelTuplets));
    expect(doc.masterBars.map((m) => m.tripletFeel)).toEqual(['8th', 'none', undefined]);
    expect(beats(doc)[5]?.duration).toEqual({
      value: 8,
      dots: 0,
      tuplet: { actual: 5, normal: 4 },
    });
  });

  it('bend graces, durations MHD lacks and more than two dots fail the import', () => {
    for (const change of [
      (b: alphaTab.model.Beat) => (b.graceType = alphaTab.model.GraceType.BendGrace),
      (b: alphaTab.model.Beat) => (b.duration = alphaTab.model.Duration.TwoHundredFiftySixth),
      (b: alphaTab.model.Beat) => (b.dots = 3),
    ]) {
      const score = tex(PIANO);
      change(firstBeat(score));
      const failure = failed(score);
      expect(failure.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(1);
      expect(failure.issues).toEqual([]);
    }
  });

  it('a non-empty fifth voice fails the import; it is never dropped or merged', () => {
    const voices = [1, 2, 3, 4, 5].map((v) => String.raw`\voice C${v}.1`).join(' ');
    const score = tex(
      String.raw`\title "T" \track "Piano" { instrument 0 } \staff { score } ${voices}`,
    );
    expect(codes(failed(score).diagnostics)).toEqual([['unsupported', 'error', 'bar.voices']]);
  });

  it('an empty beat inside a voice becomes a rest with a warning; a dead slap without notes fails', () => {
    const score = tex(PIANO);
    const beat = firstBeat(score, 0, 0, 1);
    beat.isEmpty = true;
    const { doc, diagnostics } = ok(score);
    expect(beats(doc)[1]).toMatchObject({ rest: true, notes: [] });
    expect(codes(diagnostics)).toEqual([['approximated', 'warning', 'beat.rest']]);

    const slap = tex(PIANO);
    const target = firstBeat(slap, 0, 0, 1);
    target.notes.splice(0);
    target.deadSlapped = true;
    expect(failed(slap).diagnostics.some((d) => d.feature === 'beat.notes')).toBe(true);
  });

  it('reports ottava changes inside a bar and maps a bar-wide ottava', () => {
    const score = tex(PIANO);
    firstBeat(score, 0, 0, 0).ottava = alphaTab.model.Ottavia._8va;
    for (const beat of score.tracks[0]?.staves[0]?.bars[1]?.voices[0]?.beats ?? []) {
      beat.ottava = alphaTab.model.Ottavia._8vb;
    }
    const { doc, diagnostics } = ok(score);
    expect(doc.tracks[0]?.staves[0]?.bars.map((b) => b.ottava)).toEqual([undefined, '8vb']);
    expect(codes(diagnostics)).toEqual([['unsupported', 'warning', 'bar.ottava']]);
  });

  it('reports beat legato (K10), arpeggios, chord diagrams and automations without converting them', () => {
    const score = tex(PIANO);
    firstBeat(score, 0, 0, 0).isLegatoOrigin = true;
    firstBeat(score, 0, 0, 1).brushType = alphaTab.model.BrushType.ArpeggioUp;
    firstBeat(score, 0, 0, 2).chordId = 'c1';
    const automation = new alphaTab.model.Automation();
    automation.type = alphaTab.model.AutomationType.Volume;
    automation.value = 5;
    firstBeat(score, 0, 1, 0).automations.push(automation);
    const { doc, diagnostics } = ok(score);
    expect(diagnostics.map((d) => d.detail)).toEqual([
      expect.stringContaining('Beat legato'),
      expect.stringContaining('Arpeggio'),
      expect.stringContaining('Chord diagrams'),
      expect.stringContaining('automations'),
    ]);
    expect(doc.tracks[0]).not.toHaveProperty('slurs');
  });
});

describe('master bars', () => {
  it('reports a second direction and directions MHD lacks; keeps the first one', () => {
    const score = tex(PIANO);
    const bar = score.masterBars[0];
    bar?.addDirection(alphaTab.model.Direction.TargetCoda);
    bar?.addDirection(alphaTab.model.Direction.TargetSegno);
    score.masterBars[1]?.addDirection(alphaTab.model.Direction.JumpDaDoubleCoda);
    const result = run(score);
    // segno and coda without a jump are valid MHD; the double-coda jump has no MHD form.
    expect(result.diagnostics.map((d) => [d.feature, d.location?.bar])).toEqual([
      ['masterBar.direction', 0],
      ['masterBar.direction', 1],
    ]);
    if (result.ok) expect(result.document.masterBars[0]?.direction).toBe('segno');
  });

  it('approximates a tempo change that is not on a whole tick and a repeat end played once', () => {
    const score = tex(PIANO);
    const automation = score.masterBars[0]?.tempoAutomations[0];
    const extra = new alphaTab.model.Automation();
    extra.type = alphaTab.model.AutomationType.Tempo;
    extra.value = 100;
    extra.ratioPosition = 1 / 7; // 548.57 ticks of 3840: not a whole tick, placed on 549
    if (automation) score.masterBars[1]?.tempoAutomations.push(extra);
    const second = score.masterBars[1];
    if (second) second.repeatCount = 1;
    const { doc, diagnostics } = ok(score);
    expect(codes(diagnostics)).toEqual([
      ['approximated', 'warning', 'masterBar.tempoChanges'],
      ['approximated', 'warning', 'masterBar.repeatEnd'],
    ]);
    expect(doc.masterBars[1]?.tempoChanges).toEqual([{ position: [183, 1280], bpm: 100 }]);
    expect(doc.masterBars[1]).not.toHaveProperty('repeatEnd');
  });
});

describe('concert keys (K3) and spellings (K2)', () => {
  it('converts a transposing staff’s written keys and spellings to concert and sounding', () => {
    const { doc, diagnostics } = ok(tex(SYNTHETIC_TEX.clarinet));
    expect(diagnostics).toEqual([]);
    expect(doc.masterBars.map((m) => m.keySignature)).toEqual([
      { fifths: 0, mode: 'major' },
      // written E♭ (−3): concert D♭ (−5) and C♯ (7) both derive it; fewest accidentals wins.
      { fifths: -5, mode: 'major' },
    ]);
    expect(beats(doc).map((b) => b.notes[0]?.spelling)).toEqual([
      undefined,
      { step: 'F', alter: 1 },
      { step: 'G', alter: -1 },
      undefined,
      undefined,
      undefined,
      { step: 'A', alter: -1 },
      undefined,
    ]);
  });

  const twoTracks = (first: string, second: string) =>
    tex(String.raw`\title "T" ${first} ${second}`);
  const clarinet = (key: string) =>
    String.raw`\track "Clarinet" { instrument 71 } \staff { score } \displaytranspose (2) \ks (${key}) C4.1`;
  const piano = (key: string) =>
    String.raw`\track "Piano" { instrument 0 } \staff { score } \ks (${key}) C4.1`;
  const guitar = (key: string) =>
    String.raw`\track "Guitar" { instrument 25 } \staff { tabs } \tuning (e4 b3 g3 d3 a2 e2) \ks (${key}) 3.1.1`;

  it('the first staff with transposition 0 mod 12 is authoritative; a disagreeing staff is reported', () => {
    const { doc, diagnostics } = ok(twoTracks(clarinet('c'), piano('c')));
    expect(doc.masterBars[0]?.keySignature).toEqual({ fifths: 0, mode: 'major' });
    expect(diagnostics.map((d) => [d.code, d.feature, d.location])).toEqual([
      ['approximated', 'masterBar.keySignature', { track: 0, staff: 0, bar: 0 }],
    ]);
  });

  it('an octave-only transposition counts as key-neutral (K3)', () => {
    const { doc, diagnostics } = ok(twoTracks(guitar('g'), clarinet('a')));
    expect(doc.tracks[0]?.staves[0]?.transpositionPitch).toBe(-12);
    expect(doc.masterBars[0]?.keySignature).toEqual({ fifths: 1, mode: 'major' });
    expect(diagnostics).toEqual([]);
  });

  it('without a key-neutral staff the first staff decides; a ±6 tie follows the written sign', () => {
    // Written A♭ (−4) for a B♭ instrument: concert F♯ (6) and G♭ (−6) both derive it.
    const { doc } = ok(tex(String.raw`\title "T" ${clarinet('ab')}`));
    expect(doc.masterBars[0]?.keySignature).toEqual({ fifths: -6, mode: 'major' });
  });

  it('a written key no concert key derives is kept deterministically and reported', () => {
    // Written C♯ (7) for a B♭ instrument is never derived by A22 (it derives D♭).
    const { doc, diagnostics } = ok(tex(String.raw`\title "T" ${clarinet('c#')}`));
    expect(doc.masterBars[0]?.keySignature).toEqual({ fifths: 5, mode: 'major' });
    expect(codes(diagnostics)).toEqual([['approximated', 'warning', 'masterBar.keySignature']]);
  });

  it('a hidden accidental is reported as info and no spelling is set', () => {
    const score = tex(PIANO);
    const note = firstBeat(score).notes[0];
    if (note) note.accidentalMode = alphaTab.model.NoteAccidentalMode.ForceNone;
    const { doc, diagnostics } = ok(score);
    expect(codes(diagnostics)).toEqual([['unsupported', 'info', 'note.spelling']]);
    expect(beats(doc)[0]?.notes[0]).not.toHaveProperty('spelling');
  });
});

describe('tracks, families and fallbacks (K4, K5)', () => {
  it('uses fallbacks for a missing title and track name, with info diagnostics', () => {
    const score = tex(PIANO);
    score.title = '';
    const track = score.tracks[0];
    if (track) track.name = ' ';
    const { doc, diagnostics } = ok(score);
    expect(doc.meta.title).toBe('Untitled');
    expect(doc.tracks[0]?.name).toBe('Track 1');
    expect(codes(diagnostics)).toEqual([
      ['approximated', 'info', 'meta.title'],
      ['approximated', 'info', 'track.name'],
    ]);
  });

  it('a program without an MHD family becomes other with an info diagnostic', () => {
    const { doc, diagnostics } = ok(
      tex(String.raw`\title "T" \track "Organ" { instrument 19 } \staff { score } C4.1`),
    );
    expect(doc.tracks[0]?.instrument).toMatchObject({ family: 'other', midiProgram: 19 });
    expect(codes(diagnostics)).toEqual([['approximated', 'info', 'track.instrument.family']]);
  });

  it('assigns track colours by index, cycling after track.12', () => {
    const tracks = Array.from(
      { length: 13 },
      (_, i) => String.raw`\track "T${i}" { instrument 0 } \staff { score } C4.1`,
    ).join(' ');
    const { doc } = ok(tex(String.raw`\title "T" ${tracks}`));
    expect(doc.tracks.map((t) => t.color)).toEqual([
      ...Array.from({ length: 12 }, (_, i) => `track.${i + 1}`),
      'track.1',
    ]);
  });

  it('maps the mixer and keeps the program', () => {
    const score = tex(PIANO);
    const info = score.tracks[0]?.playbackInfo;
    if (info) {
      info.volume = 8;
      info.balance = 16;
      info.isMute = true;
    }
    expect(ok(score).doc.tracks[0]?.mixer).toEqual({
      volume: 0.5,
      pan: 1,
      mute: true,
      solo: false,
    });
  });
});

describe('validation gate (K6)', () => {
  it('fails the whole import when the converted document is invalid, with the validator issues', () => {
    const score = tex(PIANO);
    const note = firstBeat(score, 0, 0, 0).notes[0];
    if (note) note.isTieDestination = true; // no previous beat to tie from
    const failure = failed(score);
    expect(codes(failure.diagnostics)).toEqual([['invalid-document', 'error', 'document']]);
    expect(failure.issues.map((i) => i.code)).toEqual(['tie-without-origin']);
  });

  it('keeps validation issues out of the conversion diagnostics', () => {
    const failure = fromAlphaTab(tex(PIANO), {
      documentId: 'not-a-uuid',
      generateId: sequentialIds(),
    });
    expect(failure.ok).toBe(false);
    expect(failure.issues.map((i) => [i.code, i.path])).toEqual([
      ['schema.invalid_format', ['id']],
    ]);
    expect(failure.diagnostics.every((d) => d.code !== ('schema.invalid_format' as never))).toBe(
      true,
    );
  });

  it('rejects scores over the MHD limits before converting them', () => {
    const score = tex(PIANO);
    const track = score.tracks[0];
    if (track) score.tracks = Array.from({ length: 65 }, () => track);
    expect(codes(failed(score).diagnostics)).toEqual([['limit-exceeded', 'error', 'tracks']]);
  });
});

describe('remaining mappings and reports', () => {
  it('maps sections, the pickup bar and fermata types; reports display-only bar data', () => {
    const score = tex(PIANO.replace('C4 D4 E4 F4', 'C4 D4 E4 F4 | C4 D4 E4 F4'));
    const [first, second, third] = score.masterBars;
    if (!first || !second || !third) throw new Error('bars');
    const section = new alphaTab.model.Section();
    section.marker = 'A';
    section.text = 'Verse';
    second.section = section;
    second.addFermata(
      0,
      Object.assign(new alphaTab.model.Fermata(), { type: alphaTab.model.FermataType.Short }),
    );
    second.addFermata(
      1920,
      Object.assign(new alphaTab.model.Fermata(), { type: alphaTab.model.FermataType.Long }),
    );
    second.timeSignatureCommon = true;
    second.isDoubleBar = true;
    third.isFreeTime = true;
    third.isAnacrusis = true;
    const result = run(score);
    expect(result.diagnostics.map((d) => [d.severity, d.feature, d.location?.bar])).toEqual([
      ['info', 'masterBar.timeSignature', 1],
      ['info', 'masterBar', 1],
      ['warning', 'masterBar.isAnacrusis', 2],
      ['warning', 'masterBar.timeSignature', 2],
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.masterBars[1]).toMatchObject({
      section: { letter: 'A', text: 'Verse' },
      fermatas: [
        { position: [0, 1], type: 'short' },
        { position: [1, 2], type: 'long' },
      ],
    });
    expect(result.document.masterBars[2]).not.toHaveProperty('isAnacrusis');
  });

  it('adds the alphaTab default tempo when the score has none at its start', () => {
    const score = tex(PIANO);
    score.masterBars[0]?.tempoAutomations.splice(0);
    const { doc, diagnostics } = ok(score);
    expect(doc.masterBars[0]?.tempoChanges).toEqual([{ position: [0, 1], bpm: 120 }]);
    expect(codes(diagnostics)).toEqual([['approximated', 'info', 'masterBar.tempoChanges']]);
  });

  it('reports pedal hold markers, clef ottavas and pedal positions off the tick grid', () => {
    const score = tex(SYNTHETIC_TEX.pianoPedalDynamics.replace('{dy pppp}', ''));
    const bar = score.tracks[0]?.staves[0]?.bars[1];
    if (!bar) throw new Error('bar');
    const [down, up] = bar.sustainPedals;
    if (!down || !up) throw new Error('pedals');
    const hold = new alphaTab.model.SustainPedalMarker();
    hold.pedalType = alphaTab.model.SustainPedalMarkerType.Hold;
    hold.ratioPosition = 0.25;
    hold.bar = bar;
    bar.sustainPedals.splice(1, 0, hold);
    up.ratioPosition = 1 / 7;
    bar.clefOttava = alphaTab.model.Ottavia._8va;
    const { diagnostics } = ok(score);
    expect(codes(diagnostics)).toEqual([
      ['unsupported', 'warning', 'bar'],
      ['unsupported', 'warning', 'bar.sustainPedal'],
      ['approximated', 'warning', 'bar.sustainPedal'],
    ]);
  });

  it('maps whammy, brushes without a span, fade-in; reports fade-out, golpe and odd tremolos', () => {
    const score = tex(GUITAR);
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => firstBeat(score, 0, 0, i));
    if (!a || !b || !c || !d) throw new Error('beats');
    a.addWhammyBarPoint(Object.assign(new alphaTab.model.BendPoint(), { offset: 0, value: 0 }));
    a.addWhammyBarPoint(Object.assign(new alphaTab.model.BendPoint(), { offset: 60, value: -4 }));
    a.whammyBarType = alphaTab.model.WhammyType.Custom;
    b.brushType = alphaTab.model.BrushType.BrushDown;
    b.brushDuration = 0;
    b.fade = alphaTab.model.FadeType.FadeIn;
    c.fade = alphaTab.model.FadeType.FadeOut;
    c.golpe = alphaTab.model.GolpeType.Thumb;
    const tremolo = new alphaTab.model.TremoloPickingEffect();
    tremolo.marks = 4;
    d.tremoloPicking = tremolo;
    const { doc, diagnostics } = ok(score);
    expect(beats(doc)[0]?.effects).toEqual({
      whammy: [
        { offset: 0, value: 0 },
        { offset: 60, value: -4 },
      ],
    });
    expect(beats(doc)[1]?.effects).toEqual({ brush: { direction: 'down' }, fadeIn: true });
    expect(diagnostics.map((x) => x.detail)).toEqual([
      expect.stringContaining('Fade-out'),
      expect.stringContaining('Golpe'),
      expect.stringContaining('4 marks'),
    ]);
  });

  it('reports trills on pitched staves, unknown harmonic frets, right finger NoOrDead and durations %', () => {
    const score = tex(PIANO);
    const [a, b, c] = [0, 1, 2].map((i) => firstBeat(score, 0, 0, i).notes[0]);
    if (!a || !b || !c) throw new Error('notes');
    a.trillValue = 62;
    a.trillSpeed = alphaTab.model.Duration.Sixteenth;
    b.harmonicType = alphaTab.model.HarmonicType.Artificial;
    b.harmonicValue = 14.7;
    c.rightHandFinger = alphaTab.model.Fingers.NoOrDead;
    c.durationPercent = 0.5;
    const result = run(score);
    expect(result.diagnostics.map((x) => [x.code, x.feature])).toEqual([
      ['unsupported', 'note.effects.trill'],
      ['approximated', 'note.effects.harmonic.fret'],
      ['unsupported', 'note.effects.fingering.right'],
      ['unsupported', 'note'],
    ]);
  });

  it('applies alphaTab’s sounding transposition on a pitched staff and reports it', () => {
    const score = tex(PIANO);
    const staff = score.tracks[0]?.staves[0];
    if (staff) staff.transpositionPitch = 12;
    const { doc, diagnostics } = ok(score);
    expect(beats(doc)[0]?.notes[0]?.pitch).toBe(48);
    expect(codes(diagnostics)).toEqual([['unsupported', 'warning', 'staff.transpositionPitch']]);
  });

  it('a note with string and fret on a staff without tuning fails the import', () => {
    const score = tex(PIANO);
    const note = firstBeat(score).notes[0];
    if (note) {
      note.string = 1;
      note.fret = 0;
    }
    expect(codes(failed(score).diagnostics)).toEqual([['unsupported', 'error', 'note.pitch']]);
  });

  it('reports a slur that ends on another track; MHD slurs stay within a track', () => {
    const score = tex(
      String.raw`\title "T" \track "A" { instrument 0 } \staff { score } C4.1 \track "B" { instrument 0 } \staff { score } C4.1`,
    );
    const from = score.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0];
    const to = score.tracks[1]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0];
    if (!from || !to) throw new Error('notes');
    from.slurDestination = to;
    to.slurOrigin = from;
    to.isSlurDestination = true;
    const { doc, diagnostics } = ok(score);
    expect(codes(diagnostics)).toEqual([['unsupported', 'warning', 'track.slurs']]);
    expect(doc.tracks.every((t) => t.slurs === undefined)).toBe(true);
  });
});
