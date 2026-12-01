// Properties of every Render Score, on all golden inputs: sounding pitch, id-map bijection, rhythm
// ticks, determinism, immutable input and fresh Score instances (ADR-0002 A1, A27).
import * as alphaTab from '@coderline/alphatab';
import { PPQ, type Beat, type MhdDocument, type Staff } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { serializeScore } from '../test-support/alphatab-json.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { soundingPitch } from './bars.js';
import { toAlphaTab } from './to-alphatab.js';
import type { RenderIdMap, RenderScore } from './types.js';

type Rendered = { score: RenderScore; idMap: RenderIdMap };

function render(doc: unknown): Rendered {
  const result = toAlphaTab(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

/** Every MHD id of a document with its kind. */
function allIds(doc: MhdDocument): [string, string][] {
  const ids: [string, string][] = doc.masterBars.map((m) => [m.id, 'masterBar']);
  for (const track of doc.tracks) {
    ids.push([track.id, 'track']);
    for (const staff of track.staves) {
      ids.push([staff.id, 'staff']);
      for (const bar of staff.bars) {
        ids.push([bar.id, 'bar']);
        for (const voice of bar.voices) {
          ids.push([voice.id, 'voice']);
          for (const beat of voice.beats) {
            ids.push([beat.id, 'beat']);
            for (const note of beat.notes) ids.push([note.id, 'note']);
          }
        }
      }
    }
  }
  return ids;
}

const KINDS: Readonly<Record<string, new () => object>> = {
  masterBar: alphaTab.model.MasterBar,
  track: alphaTab.model.Track,
  staff: alphaTab.model.Staff,
  bar: alphaTab.model.Bar,
  voice: alphaTab.model.Voice,
  beat: alphaTab.model.Beat,
  note: alphaTab.model.Note,
};

function ticks(beat: Beat): number {
  let value = (PPQ * 4) / beat.duration.value;
  let step = value;
  for (let dot = 0; dot < beat.duration.dots; dot++) {
    step /= 2;
    value += step;
  }
  const tuplet = beat.duration.tuplet;
  return tuplet ? (value * tuplet.normal) / tuplet.actual : value;
}

function eachBeat(
  doc: MhdDocument,
  visit: (beat: Beat, staff: Staff, percussion: boolean) => void,
) {
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      for (const bar of staff.bars) {
        for (const voice of bar.voices) {
          for (const beat of voice.beats) visit(beat, staff, track.instrument.percussion);
        }
      }
    }
  }
}

/** Freezes a value deeply, so any write to the input throws in strict mode. */
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}

describe.each(RENDER_INPUTS)('Render Score properties: $name', ({ load }) => {
  it('keeps the sounding pitch of every note (A22: written data is display-only)', () => {
    const doc = load();
    const { idMap } = render(doc);
    eachBeat(doc, (beat, staff, percussion) => {
      for (const note of beat.notes) {
        const target = idMap.get<alphaTab.model.Note>(note.id);
        const real = target?.calculateRealValue(true, false);
        if (percussion) {
          // A12: GM 42 + halfOpen is held as alphaTab's half-open articulation, GM 46.
          const halfOpen42 = note.pitch === 42 && note.drumTechnique === 'halfOpen';
          expect(real).toBe(halfOpen42 ? 46 : note.pitch);
        } else {
          expect(real).toBe(soundingPitch(note, staff));
          expect(target?.beat.voice.bar.staff.transpositionPitch).toBe(0);
        }
      }
    });
  });

  it('maps every MHD element to exactly one alphaTab object of the right kind and back', () => {
    const doc = load();
    const { idMap } = render(doc);
    const ids = allIds(doc);
    const objects = new Set<object>();
    for (const [id, kind] of ids) {
      const target = idMap.get<object>(id);
      expect(target, `${kind} ${id}`).toBeInstanceOf(KINDS[kind] as new () => object);
      if (!target) continue;
      expect(idMap.mhdIdOf(target)).toBe(id);
      objects.add(target);
    }
    expect(objects.size).toBe(ids.length);
    expect(idMap.byId.size).toBe(ids.length);
  });

  it('keeps the notated rhythm of every beat (display ticks; tuplets within alphaTab rounding)', () => {
    const doc = load();
    const { idMap } = render(doc);
    eachBeat(doc, (beat) => {
      const target = idMap.get<alphaTab.model.Beat>(beat.id);
      if (!target || beat.grace) return;
      // Notated length. alphaTab's playback length of a beat before a before-beat grace group is
      // shortened by the graces; that is playback timing (PR 4c), not notation.
      expect(Math.abs(target.displayDuration - ticks(beat))).toBeLessThan(1);
      expect(target.dots).toBe(beat.duration.dots);
      expect(target.duration as number).toBe(beat.duration.value);
    });
  });

  it('is deterministic', () => {
    const first = render(load());
    const second = render(load());
    expect(JSON.stringify(serializeScore(second.score))).toBe(
      JSON.stringify(serializeScore(first.score)),
    );
  });

  it('never changes the MHD input (deeply frozen) and never touches the input objects', () => {
    const doc = load();
    const before = JSON.stringify(doc);
    expect(() => render(deepFreeze(doc))).not.toThrow();
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('builds a fresh Score with fresh objects on every call', () => {
    const doc = load();
    const first = render(doc);
    const second = render(doc);
    expect(second.score).not.toBe(first.score);
    const firstObjects = new Set(first.idMap.byId.values());
    for (const object of second.idMap.byId.values()) expect(firstObjects.has(object)).toBe(false);
    first.score.tracks.forEach((track, index) => {
      const other = second.score.tracks[index];
      for (const articulation of track.percussionArticulations) {
        expect(other?.percussionArticulations).not.toContain(articulation);
      }
    });
  });
});
