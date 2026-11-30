// Properties that must hold for every import, checked on the 14 fixtures and on synthetic
// alphaTex scores: sounding pitch, the A23 dynamics carry, rhythm, input immutability and id
// independence. Each compares MHD against the alphaTab Score it was converted from.
import * as alphaTab from '@coderline/alphatab';
import {
  PPQ,
  effectiveDynamics,
  type Beat,
  type MhdDocument,
  type Staff,
} from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_ID, FIXTURES, fixtureBytes, sequentialIds } from '../test-support/fixtures.js';
import { stripIds } from '../test-support/strip-ids.js';
import { SYNTHETIC_TEX } from '../test-support/synthetic.js';
import { DYNAMICS } from './enums.js';
import { fromAlphaTab } from './from-alphatab.js';

type Score = alphaTab.model.Score;

const SOURCES: [string, () => Score][] = [
  ...FIXTURES.map((file): [string, () => Score] => [
    file,
    () =>
      alphaTab.importer.ScoreLoader.loadScoreFromBytes(fixtureBytes(file), new alphaTab.Settings()),
  ]),
  ...Object.entries(SYNTHETIC_TEX).map(([name, tex]): [string, () => Score] => [
    `alphaTex ${name}`,
    () => alphaTab.importer.ScoreLoader.loadAlphaTex(tex),
  ]),
];

function convert(score: Score, prefix = 'IM'): MhdDocument {
  const result = fromAlphaTab(score, {
    documentId: DOCUMENT_ID,
    generateId: sequentialIds(prefix),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.document;
}

type Pair = {
  atBeat: alphaTab.model.Beat;
  beat: Beat;
  staff: Staff;
  atStaff: alphaTab.model.Staff;
};

/** alphaTab and MHD beats side by side (voice numbers and beat order are kept by the importer). */
function pairs(score: Score, doc: MhdDocument): Pair[] {
  const out: Pair[] = [];
  score.tracks.forEach((atTrack, t) => {
    atTrack.staves.forEach((atStaff, s) => {
      const staff = doc.tracks[t]?.staves[s];
      if (!staff) throw new Error(`staff ${t}/${s} missing`);
      atStaff.bars.forEach((atBar, b) => {
        atBar.voices.forEach((atVoice, v) => {
          const voice = staff.bars[b]?.voices[v];
          if (atVoice.isEmpty) {
            expect(voice?.beats ?? []).toEqual([]);
            return;
          }
          expect(voice?.beats).toHaveLength(atVoice.beats.length);
          atVoice.beats.forEach((atBeat, i) => {
            const beat = voice?.beats[i];
            if (beat) out.push({ atBeat, beat, staff, atStaff });
          });
        });
      });
    });
  });
  return out;
}

function mhdTicks(beat: Beat): number {
  let ticks = (PPQ * 4) / beat.duration.value;
  let add = ticks;
  for (let dot = 0; dot < beat.duration.dots; dot++) {
    add /= 2;
    ticks += add;
  }
  const tuplet = beat.duration.tuplet;
  return tuplet ? (ticks * tuplet.normal) / tuplet.actual : ticks;
}

describe.each(SOURCES)('import properties: %s', (_, load) => {
  it('keeps the sounding pitch of every note', () => {
    const score = load();
    for (const { atBeat, beat, staff } of pairs(score, convert(score))) {
      expect(beat.notes).toHaveLength(atBeat.notes.length);
      atBeat.notes.forEach((atNote, n) => {
        const note = beat.notes[n];
        const sounding =
          staff.stringed && note?.string !== undefined && note.fret !== undefined
            ? (staff.stringed.tuning[note.string - 1] ?? NaN) + staff.stringed.capo + note.fret
            : note?.pitch;
        expect(sounding).toBe(atNote.calculateRealValue(true, false));
      });
    }
  });

  it('derives the alphaTab dynamic of every beat from the imported marks (A23)', () => {
    const score = load();
    const doc = convert(score);
    const derived = new Map<string, string>();
    for (const track of doc.tracks) {
      for (const staff of track.staves)
        for (const [id, value] of effectiveDynamics(staff)) derived.set(id, value);
    }
    for (const { atBeat, beat } of pairs(score, doc)) {
      const expected = DYNAMICS[atBeat.dynamics as number];
      if (expected !== undefined) expect(derived.get(beat.id)).toBe(expected);
    }
  });

  it('keeps the notated rhythm of every beat', () => {
    const score = load();
    for (const { atBeat, beat } of pairs(score, convert(score))) {
      expect(beat.duration.value).toBe(atBeat.duration as number);
      expect(beat.duration.dots).toBe(atBeat.dots);
      expect(beat.grace !== undefined).toBe((atBeat.graceType as number) !== 0);
      if (!beat.grace) expect(Math.abs(mhdTicks(beat) - atBeat.displayDuration)).toBeLessThan(1);
    }
  });

  it('never changes the alphaTab Score', () => {
    const score = load();
    const before = JSON.stringify(alphaTab.model.JsonConverter.scoreToJsObject(score));
    convert(score);
    expect(JSON.stringify(alphaTab.model.JsonConverter.scoreToJsObject(score))).toBe(before);
  });

  it('is deterministic and independent of the id source', () => {
    const score = load();
    const first = fromAlphaTab(score, { documentId: DOCUMENT_ID, generateId: sequentialIds() });
    const again = fromAlphaTab(score, { documentId: DOCUMENT_ID, generateId: sequentialIds() });
    const other = fromAlphaTab(score, { documentId: DOCUMENT_ID, generateId: sequentialIds('QZ') });
    expect(JSON.stringify(again)).toBe(JSON.stringify(first));
    expect(stripIds(other)).toEqual(stripIds(first));
  });

  it('gives every element a fresh, unique id from the injected source', () => {
    const score = load();
    const ids: string[] = [];
    const source = sequentialIds();
    convert(score);
    const doc = fromAlphaTab(score, {
      documentId: DOCUMENT_ID,
      generateId: () => {
        const id = source();
        ids.push(id);
        return id;
      },
    });
    expect(doc.ok).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    const text = JSON.stringify(doc.ok ? doc.document : null);
    for (const id of ids) expect(text).toContain(id);
  });
});
