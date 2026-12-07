// Strategy B regression oracle (ADR-0002 A1, A27; MUSIC_ENGINE.md §4.1b). Strategy A is the
// production `toAlphaTab`; Strategy B generates alphaTex from MHD with independent test support
// (`src/test-support/strategy-b`) and lets alphaTab's own alphaTex importer build the Score. The
// two complete serialized models are compared field by field, alphaTab's generated ids excluded and
// MIDI channels normalised (A5: alphaTex has no channel syntax; A27: the Render Score keeps 0/0).
//
// What alphaTex 1.9.0 cannot express is an oracle gap: it is removed from a copy of the input and
// both strategies are compared on that copy; the gaps of every input are pinned below. A difference
// that remains is either a known, reported discrepancy (pinned below, never silently accepted) or a
// failure that names the input, the model path, the MHD id and both values.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { createBuilder } from '../test-support/mhd-builder.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { RENDER_SYNTHETIC } from '../test-support/render-synthetic.js';
import { writtenAlter, writtenKey, staffDynamics } from '../test-support/strategy-b/alphatex.js';
import {
  compareScores,
  describe as describeDiscrepancies,
  midiEvents,
  placeholderChannels,
  type Discrepancy,
} from '../test-support/strategy-b/compare.js';
import { strategyB, strategyBPlayback } from '../test-support/strategy-b/oracle.js';
import { PLAYBACK_SYNTHETIC } from '../test-support/playback-synthetic.js';
import { toPlaybackScore } from '../playback/to-playback-score.js';
import { toAlphaTab } from './to-alphatab.js';

/**
 * Differences the oracle found that are reported to the owner and not fixed in this test-only PR.
 * Each must still occur exactly as listed; a new or changed difference fails.
 */
const KNOWN_DISCREPANCIES: Readonly<Record<string, readonly Discrepancy[]>> = {
  // None. D1 (natural harmonic without `harmonic.fret`, mhd-guitar-basic note GA0000000307) was
  // found here and fixed in the adapter by owner decision D1; the agreement test now covers it.
};

/** Oracle gaps per input: what alphaTex 1.9.0 cannot express (kind and MHD ids). */
const EXPECTED_GAPS: Readonly<Record<string, readonly string[]>> = {
  // GM keys without a built-in alphaTab articulation (alphaTex names built-in ones only).
  'synthetic-percussion': ['percussion-custom PC0000000021', 'percussion-custom PC0000000023'],
  // Ending 32: alphaTex `\ae` accepts 1–31.
  'synthetic-endings-32': ['ending EN0000000002'],
  // alphaTex links a slur within one staff, from the note written first.
  'synthetic-slurs': [
    'slur SL0000000052 SL0000000006 SL0000000009',
    'slur SL0000000053 SL0000000012 SL0000000007',
  ],
  'mhd-notation-semantics': ['slur NS0000000087 NS0000000060 NS0000000050'],
  // Left-hand finger 0 (open string / no finger, A49): alphaTex `lf` takes 1–5 (thumb … little).
  'synthetic-fingering': ['fingering FG0000000002', 'fingering FG0000000024'],
};

function run(load: () => MhdDocument) {
  const oracle = strategyB(load());
  if (!oracle.ok) throw new Error(`Strategy B failed: ${oracle.reason}`);
  const production = toAlphaTab(oracle.expressed);
  if (!production.ok) {
    throw new Error(`Strategy A failed: ${JSON.stringify(production.diagnostics)}`);
  }
  const discrepancies = compareScores(production.score, oracle.score, (object) =>
    production.idMap.mhdIdOf(object),
  );
  return { oracle, production, discrepancies };
}

describe.each(RENDER_INPUTS)('Strategy B oracle: $name', ({ name, load }) => {
  const { oracle, production, discrepancies } = run(load);

  it('agrees with Strategy A on the complete serialized model (ids excluded, channels normalised)', () => {
    const known = KNOWN_DISCREPANCIES[name] ?? [];
    expect(describeDiscrepancies(name, discrepancies)).toBe(describeDiscrepancies(name, known));
  });

  it('has exactly the pinned alphaTex gaps, and only they are removed from the compared copy', () => {
    const gaps = oracle.gaps.map((gap) => `${gap.kind} ${gap.mhdIds.join(' ')}`);
    expect(gaps).toEqual(EXPECTED_GAPS[name] ?? []);
    if (gaps.length === 0) expect(oracle.expressed).toEqual(load());
  });

  it('Strategy A keeps the A27 placeholder channels 0/0 (the one normalised field)', () => {
    expect(placeholderChannels(production.score)).toEqual([]);
  });

  it('is deterministic: the same alphaTex and the same comparison on a second run', () => {
    const again = run(load);
    expect(again.oracle.ok && again.oracle.tex).toBe(oracle.ok && oracle.tex);
    expect(again.discrepancies).toEqual(discrepancies);
  });
});

describe('Strategy B oracle: inputs', () => {
  it('runs on every Render Score input (11 synthetic, 4 MHD fixtures, 14 MusicXML imports)', () => {
    expect(RENDER_INPUTS).toHaveLength(29);
    expect(
      Object.keys(KNOWN_DISCREPANCIES).every((name) =>
        RENDER_INPUTS.some((input) => input.name === name),
      ),
    ).toBe(true);
    expect(
      Object.keys(EXPECTED_GAPS).every((name) =>
        RENDER_INPUTS.some((input) => input.name === name),
      ),
    ).toBe(true);
  });

  it('a gap removes only the elements it names', () => {
    const load = RENDER_SYNTHETIC['slurs'];
    if (!load) throw new Error('input missing');
    const original = load();
    const result = strategyB(original);
    if (!result.ok) throw new Error(result.reason);
    const removed = new Set(result.gaps.map((gap) => gap.mhdIds[0]));
    const slurIds = (doc: MhdDocument) =>
      doc.tracks.flatMap((track) => (track.slurs ?? []).map((slur) => slur.id));
    expect(slurIds(result.expressed)).toEqual(slurIds(original).filter((id) => !removed.has(id)));
    const withoutSlurs = (doc: MhdDocument) => ({
      ...doc,
      tracks: doc.tracks.map((track) => ({ ...track, slurs: undefined })),
    });
    expect(withoutSlurs(result.expressed)).toEqual(withoutSlurs(original));
  });

  it('endings above 32: Strategy A fails closed and Strategy B builds no Score either', () => {
    const b = createBuilder();
    const doc = b.document(
      [
        b.firstBar({ repeatStart: true }),
        b.masterBar({ alternateEndings: [33], repeatEnd: { count: 2 } }),
        b.masterBar(),
      ],
      [b.track('Piano', [b.staff([0, 1, 2].map(() => b.bar([b.quarters(60)])))])],
    );
    expect(toAlphaTab(doc).ok).toBe(false);
    const oracle = strategyB(doc);
    expect(oracle.ok).toBe(false);
    expect(oracle.ok ? '' : oracle.reason).toBe('endings above 32: 33');
  });
});

describe('Strategy B oracle: it detects deliberately introduced discrepancies', () => {
  const guitar = RENDER_INPUTS.find((input) => input.name === 'mhd-guitar-basic');
  const band = RENDER_INPUTS.find((input) => input.name === 'mhd-band-repeats');
  if (!guitar || !band) throw new Error('inputs missing');

  it('a wrong fret in the Strategy A Score: names the path, the MHD note and both values', () => {
    const { oracle, production } = run(guitar.load);
    const note = production.score.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0];
    if (!note) throw new Error('note missing');
    note.fret += 1;
    const found = compareScores(production.score, oracle.score, (object) =>
      production.idMap.mhdIdOf(object),
    );
    const fret = found.find(
      (d) => d.path === 'tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret',
    );
    expect(fret).toEqual({
      path: 'tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret',
      a: note.fret,
      b: note.fret - 1,
      mhdId: production.idMap.mhdIdOf(note),
    });
    const message = describeDiscrepancies('mhd-guitar-basic', found);
    expect(message).toContain('mhd-guitar-basic:');
    expect(message).toContain(
      `notes[0].fret (MHD ${String(production.idMap.mhdIdOf(note))}): A=${note.fret} B=${note.fret - 1}`,
    );
  });

  it('a wrongly registered percussion articulation (the S2 id 59 defect class)', () => {
    const { oracle, production } = run(band.load);
    const drums = production.score.tracks.find((track) => track.staves[0]?.isPercussion);
    const articulation = drums?.percussionArticulations[0];
    if (!drums || !articulation) throw new Error('no percussion articulation');
    articulation.outputMidiNumber += 1;
    const found = compareScores(production.score, oracle.score);
    expect(found.map((d) => d.path)).toEqual([
      `tracks[${drums.index}].percussionarticulations[0].outputmidinumber`,
    ]);
  });

  it('a wrapped alternate-endings mask on a master bar', () => {
    const { oracle, production } = run(band.load);
    const index = production.score.masterBars.findIndex((bar) => bar.alternateEndings !== 0);
    const masterBar = production.score.masterBars[index];
    if (!masterBar) throw new Error('no endings');
    const before = masterBar.alternateEndings;
    masterBar.alternateEndings = before ^ 0b1000_0000;
    const found = compareScores(production.score, oracle.score, (object) =>
      production.idMap.mhdIdOf(object),
    );
    expect(found).toEqual([
      {
        path: `masterbars[${index}].alternateendings`,
        a: before ^ 0b1000_0000,
        b: before,
        mhdId: production.idMap.mhdIdOf(masterBar),
      },
    ]);
  });

  it('a different MHD input on the Strategy B side (a dynamic in one voice only)', () => {
    const doc = band.load();
    const changed = structuredClone(doc);
    const beat = changed.tracks[0]?.staves[0]?.bars[1]?.voices[0]?.beats[0];
    if (!beat) throw new Error('beat missing');
    beat.dynamic = 'pp';
    const production = toAlphaTab(doc);
    const oracle = strategyB(changed);
    if (!production.ok || !oracle.ok) throw new Error('conversion failed');
    const found = compareScores(production.score, oracle.score);
    expect(found.length).toBeGreaterThan(0);
    expect(
      found.every((d) => d.path.startsWith('tracks[0].staves[0].') && d.path.endsWith('.dynamics')),
    ).toBe(true);
    expect(found.every((d) => d.b === alphaTab.model.DynamicValue.PP)).toBe(true);
  });

  it('a slur Strategy A did not link', () => {
    const slurs = RENDER_INPUTS.find((input) => input.name === 'synthetic-slurs');
    if (!slurs) throw new Error('input missing');
    const { oracle, production } = run(slurs.load);
    const notes = production.score.tracks.flatMap((track) =>
      track.staves.flatMap((staff) =>
        staff.bars.flatMap((bar) =>
          bar.voices.flatMap((voice) => voice.beats.flatMap((beat) => beat.notes)),
        ),
      ),
    );
    const destination = notes.find((note) => note.isSlurDestination);
    if (!destination) throw new Error('no slur');
    destination.isSlurDestination = false;
    const found = compareScores(production.score, oracle.score, (object) =>
      production.idMap.mhdIdOf(object),
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.path.endsWith('.isslurdestination')).toBe(true);
    expect(found[0]?.mhdId).toBe(production.idMap.mhdIdOf(destination));
  });
});

describe('Strategy B oracle: left-hand fingering (A49)', () => {
  const input = RENDER_INPUTS.find((entry) => entry.name === 'synthetic-fingering');
  if (!input) throw new Error('input missing');
  const notesOf = (score: alphaTab.model.Score) =>
    score.tracks.flatMap((track) =>
      track.staves.flatMap((staff) =>
        staff.bars.flatMap((bar) =>
          bar.voices.flatMap((voice) => voice.beats.flatMap((beat) => beat.notes)),
        ),
      ),
    );

  it('writes fingers 1–5 through alphaTex lf (thumb first) and agrees with Strategy A', () => {
    const { oracle, discrepancies } = run(input.load);
    expect(discrepancies).toEqual([]);
    expect(oracle.tex).toContain('lf 2 rf 4'); // MHD 1 (index) + right a
    expect(oracle.tex).toContain('lf 1'); // MHD 5 (thumb)
    // alphaTab Fingers: Thumb 0 … Little 4. Finger 0 is an oracle gap: removed, so Unknown -2 here.
    expect(notesOf(oracle.score).map((note) => note.leftHandFinger as number)).toEqual([
      -2, 1, 2, 3, 4, 0, -2, -2, -2, 0, -2, -2, -2, -2, -2, -2,
    ]);
  });

  it('the gap removes only the left-hand finger 0, not the note or its other effects', () => {
    const original = input.load();
    const result = strategyB(original);
    if (!result.ok) throw new Error(result.reason);
    const notes = (doc: MhdDocument) =>
      doc.tracks.flatMap((track) =>
        track.staves.flatMap((staff) =>
          staff.bars.flatMap((bar) =>
            bar.voices.flatMap((voice) => voice.beats.flatMap((beat) => beat.notes)),
          ),
        ),
      );
    const before = notes(original);
    const after = notes(result.expressed);
    expect(after.map((note) => note.id)).toEqual(before.map((note) => note.id));
    expect(after.map((note) => note.effects?.fingering)).toEqual(
      before.map((note) =>
        note.effects?.fingering?.left === 0 ? undefined : note.effects?.fingering,
      ),
    );
    const differing = after.filter(
      (note, index) => JSON.stringify(note) !== JSON.stringify(before[index]),
    );
    expect(differing.map((note) => note.id)).toEqual(['FG0000000002', 'FG0000000024']);
  });

  it('detects a thumb / open-string swap in Strategy A', () => {
    const { oracle, production } = run(input.load);
    const thumb = notesOf(production.score).find((note) => (note.leftHandFinger as number) === 0);
    if (!thumb) throw new Error('no thumb');
    thumb.leftHandFinger = -1 as alphaTab.model.Fingers;
    const found = compareScores(production.score, oracle.score, (object) =>
      production.idMap.mhdIdOf(object),
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.path.endsWith('.lefthandfinger')).toBe(true);
    expect(found[0]?.mhdId).toBe(production.idMap.mhdIdOf(thumb));
  });
});

describe('Strategy B oracle: owner decision D1 (natural harmonic without a harmonic fret)', () => {
  const b = createBuilder('HB');
  const tuning = [64, 59, 55, 50, 45, 40];
  const harmonics = (
    notes: MhdDocument['tracks'][number]['staves'][number]['bars'][number]['voices'][number]['beats'][number]['notes'],
  ) =>
    b.document(
      [b.firstBar()],
      [
        b.track(
          'Guitar',
          [
            b.staff([b.bar([notes.map((note) => b.beat([note]))])], {
              display: { standard: true, tab: true, slash: false, numbered: false },
              stringed: { tuning, capo: 0, fretCount: 24 },
            }),
          ],
          { instrument: { family: 'guitar', midiProgram: 24, percussion: false } },
        ),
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

  it('GA0000000307 (the D1 fixture): Strategy A now agrees with alphaTab’s own alphaTex import', () => {
    const input = RENDER_INPUTS.find((candidate) => candidate.name === 'mhd-guitar-basic');
    if (!input) throw new Error('input missing');
    const { oracle, production, discrepancies } = run(input.load);
    expect(discrepancies).toEqual([]);
    // Strategy B writes only `nh`; alphaTab's importer derives the value from the note's fret.
    expect(oracle.tex).toMatch(/12\.1 \{[^}]*\bnh\b/);
    const a = production.idMap.get<alphaTab.model.Note>('GA0000000307');
    const bNote = oracle.score.tracks[0]?.staves[0]?.bars[2]?.voices[0]?.beats[2]?.notes[0];
    expect([bNote?.harmonicValue, bNote?.displayValue]).toEqual([12, 90]);
    expect([a?.harmonicValue, a?.displayValue]).toEqual([
      bNote?.harmonicValue,
      bNote?.displayValue,
    ]);
  });

  it('agrees on natural harmonics at note frets 5, 7 and 12 and on a note with no fret', () => {
    const doc = harmonics(
      [5, 7, 12, 0].map((fret, index) =>
        index < 3
          ? b.note({ string: 1, fret, effects: { harmonic: { type: 'natural' } } })
          : b.note({ string: 1, fret }),
      ),
    );
    const { oracle, discrepancies } = run(() => doc);
    expect(oracle.gaps).toEqual([]);
    expect(describeDiscrepancies('d1-frets', discrepancies)).toBe(
      'd1-frets: Strategy A and Strategy B agree',
    );
  });

  it('a natural harmonic whose own fret differs from the note fret cannot be written in alphaTex (gap)', () => {
    const doc = harmonics([
      b.note({ string: 1, fret: 12, effects: { harmonic: { type: 'natural', fret: 7 } } }),
      ...[0, 0, 0].map(() => b.note({ string: 1, fret: 0 })),
    ]);
    const id = doc.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0]?.id ?? '';
    const { oracle, discrepancies } = run(() => doc);
    expect(oracle.gaps.map((gap) => `${gap.kind} ${gap.mhdIds.join(' ')}`)).toEqual([
      `harmonic ${id}`,
    ]);
    expect(
      oracle.expressed.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0]?.notes[0]?.effects,
    ).toEqual({
      harmonic: { type: 'natural' },
    });
    expect(discrepancies).toEqual([]);
  });
});

describe('Strategy B oracle: independent semantics (ADR-0002 A22, A23 examples)', () => {
  it('A22: concert B major on a B♭ clarinet is written in D♭ and concert B as D♭', () => {
    expect(writtenKey({ fifths: 5, mode: 'major' }, -2)).toEqual({ fifths: -5, mode: 'major' });
    expect(writtenAlter({ step: 'B', alter: 0 }, { fifths: 5, mode: 'major' }, -2)).toBe(-1);
  });

  it('A22: octave transpositions keep the key; a ±6 tie follows the concert sign, sharps for C', () => {
    expect(writtenKey({ fifths: -3, mode: 'minor' }, -12)).toEqual({ fifths: -3, mode: 'minor' });
    expect(writtenKey({ fifths: 0, mode: 'major' }, 6)).toEqual({ fifths: 6, mode: 'major' });
    expect(writtenKey({ fifths: -1, mode: 'major' }, -1)).toEqual({ fifths: -6, mode: 'major' });
    expect(writtenKey({ fifths: -1, mode: 'major' }, -7)).toEqual({ fifths: 0, mode: 'major' });
  });

  it('A23: f before the first mark, per voice number, across bars', () => {
    const b = createBuilder();
    const staff = b.staff([
      b.bar([[b.pitched(60), b.pitched(60, { dynamic: 'p' })], [b.pitched(48)]]),
      b.bar([[b.pitched(60)]]),
      b.bar([[b.pitched(60)], [b.pitched(48)]]),
    ]);
    const dynamics = staff.bars.flatMap((bar) =>
      bar.voices.flatMap((voice) => voice.beats.map((beat) => staffDynamics(staff).get(beat.id))),
    );
    expect(dynamics).toEqual(['f', 'p', 'f', 'p', 'p', 'f']);
  });
});

describe('Strategy B oracle: independence from the production implementation', () => {
  const dir = path.resolve(import.meta.dirname, '../test-support/strategy-b');
  const generation = ['alphatex.ts', 'channels.ts', 'reduce.ts', 'oracle.ts'];

  it('the Strategy B generation imports only alphaTab, music-model types and its own files', () => {
    expect(readdirSync(dir).sort()).toEqual([
      'alphatex.ts',
      'channels.ts',
      'compare.ts',
      'oracle.ts',
      'reduce.ts',
    ]);
    for (const file of generation) {
      const source = readFileSync(path.join(dir, file), 'utf8');
      const imports = [...source.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'([^']+)';/gms)].map(
        (match) => ({ typeOnly: Boolean(match[1]), from: match[2] ?? '' }),
      );
      for (const { typeOnly, from } of imports) {
        const allowed =
          from === '@coderline/alphatab' ||
          (from === '@musichub/music-model' && typeOnly) ||
          /^\.\/[a-z-]+\.js$/.test(from);
        expect(allowed, `${file} imports ${typeOnly ? 'type ' : ''}${from}`).toBe(true);
      }
    }
  });

  it('the Strategy B Score comes from alphaTab’s alphaTex importer, not from the model API', () => {
    for (const file of generation) {
      const source = readFileSync(path.join(dir, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(source).not.toMatch(/new alphaTab\.model\./);
      expect(source).not.toMatch(
        /toAlphaTab|toPlaybackScore|allocateChannels|validateDocument|writtenKeySignature|writtenSpelling|effectiveDynamics/,
      );
    }
  });
});

/**
 * Playback Score (PR 4c; A5, A28). Strategy B builds it from its own channel plan and alphaTex with
 * the Playback brush default (`bu`/`bd` without a value, computed by alphaTab's importer). The full
 * serialized models are compared **with** channels: alphaTex cannot hold channels, so B's channels
 * come from the oracle's second reading of the A5/P2 rules (`strategy-b/channels.ts`), set after
 * the import. The MIDI alphaTab generates from both Scores is compared too. Not covered by B: the
 * playback sustain pedal (applied to the MIDI after generation; alphaTex has no MIDI pedal) and the
 * `midiLoad` hook (covered by `playback/pedal.test.ts` and `playback/hook.test.ts`).
 */
const PLAYBACK_INPUTS = [
  ...RENDER_INPUTS.map(({ name, load }) => ({ name, load })),
  ...Object.entries(PLAYBACK_SYNTHETIC).map(([name, load]) => ({ name: `playback-${name}`, load })),
];

function runPlayback(load: () => MhdDocument) {
  const oracle = strategyBPlayback(load());
  if (!oracle.ok) throw new Error(`Strategy B failed: ${oracle.reason}`);
  const production = toPlaybackScore(oracle.expressed);
  if (!production.ok)
    throw new Error(`Strategy A failed: ${JSON.stringify(production.diagnostics)}`);
  const discrepancies = compareScores(
    production.score,
    oracle.score,
    (object) => production.idMap.mhdIdOf(object),
    'compare',
  );
  return { oracle, production, discrepancies };
}

describe.each(PLAYBACK_INPUTS)('Strategy B oracle, Playback Score: $name', ({ name, load }) => {
  const { oracle, production, discrepancies } = runPlayback(load);

  it('agrees with Strategy A on the complete serialized model, channels included', () => {
    expect(describeDiscrepancies(name, discrepancies)).toBe(describeDiscrepancies(name, []));
  });

  it('alphaTab generates the same MIDI from both Playback Scores (notes, channels, programs, tempo)', () => {
    expect(midiEvents(production.score)).toEqual(midiEvents(oracle.score));
  });
});

describe('Strategy B oracle, Playback Score: coverage and detection', () => {
  it('covers the 29 Render inputs and the Playback synthetic documents', () => {
    expect(PLAYBACK_INPUTS.map((input) => input.name)).toEqual(
      expect.arrayContaining([
        'playback-brush',
        'playback-many-tracks',
        'playback-repeat-after-repeat',
        'playback-pedal',
      ]),
    );
    expect(PLAYBACK_INPUTS).toHaveLength(33);
  });

  it('the brush default comes from alphaTab’s importer in B: bare bu/bd for Playback, span 0 for Render', () => {
    const doc = PLAYBACK_SYNTHETIC['brush']?.();
    if (!doc) throw new Error('input missing');
    const playback = strategyBPlayback(doc);
    const render = strategyB(doc);
    if (!playback.ok || !render.ok) throw new Error('oracle failed');
    expect(playback.tex).toMatch(/\{[^}]*\bbd\}/);
    expect(playback.tex).not.toMatch(/\bbd 0\b/);
    expect(render.tex).toMatch(/\bbd 0\b/);
  });

  it('detects a wrong Playback channel (model and MIDI) with path and MHD track id', () => {
    const doc = PLAYBACK_SYNTHETIC['many-tracks']?.();
    if (!doc) throw new Error('input missing');
    const { oracle, production } = runPlayback(() => doc);
    const track = production.score.tracks[2];
    if (!track) throw new Error('track missing');
    track.playbackInfo.primaryChannel = 9;
    const found = compareScores(
      production.score,
      oracle.score,
      (o) => production.idMap.mhdIdOf(o),
      'compare',
    );
    expect(found).toEqual([
      { path: 'tracks[2].playbackinfo.primarychannel', a: 9, b: 2, mhdId: doc.tracks[2]?.id },
    ]);
    expect(midiEvents(production.score)).not.toEqual(midiEvents(oracle.score));
  });

  it('detects a wrong Playback brush span', () => {
    const doc = PLAYBACK_SYNTHETIC['brush']?.();
    if (!doc) throw new Error('input missing');
    const { oracle, production } = runPlayback(() => doc);
    const beat = production.score.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0];
    if (!beat) throw new Error('beat missing');
    beat.brushDuration = 0;
    const found = compareScores(
      production.score,
      oracle.score,
      (o) => production.idMap.mhdIdOf(o),
      'compare',
    );
    expect(found.map((d) => [d.path, d.a, d.b])).toEqual([
      ['tracks[0].staves[0].bars[0].voices[0].beats[0].brushduration', 0, 80],
    ]);
  });

  it('detects a track that should have been excluded from playback', () => {
    const doc = PLAYBACK_SYNTHETIC['many-tracks']?.();
    if (!doc) throw new Error('input missing');
    const { oracle } = runPlayback(() => doc);
    const everything = toAlphaTab(doc);
    if (!everything.ok) throw new Error('render failed');
    const found = compareScores(everything.score, oracle.score, undefined, 'compare');
    expect(found.some((d) => d.path.startsWith('tracks[18]'))).toBe(true);
  });
});
