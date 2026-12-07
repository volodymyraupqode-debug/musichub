// Strategy B oracle: the copy of an input that alphaTex can express. Every `OracleGap` removes
// exactly the elements it names, and nothing else; both strategies are then compared on this copy.
// Test support only; not part of the build.
import type { MhdDocument } from '@musichub/music-model';
import type { OracleGap } from './alphatex.js';
import { MAX_TEX_ENDING } from './alphatex.js';

export function reduceToGaps(doc: MhdDocument, gaps: readonly OracleGap[]): MhdDocument {
  const copy = structuredClone(doc);
  const slurs = new Set(gaps.filter((gap) => gap.kind === 'slur').map((gap) => gap.mhdIds[0]));
  const notes = new Set(
    gaps.filter((gap) => gap.kind === 'percussion-custom').flatMap((gap) => gap.mhdIds),
  );
  const harmonics = new Set(
    gaps.filter((gap) => gap.kind === 'harmonic').flatMap((gap) => gap.mhdIds),
  );
  const fingerings = new Set(
    gaps.filter((gap) => gap.kind === 'fingering').flatMap((gap) => gap.mhdIds),
  );
  const bars = new Set(gaps.filter((gap) => gap.kind === 'ending').flatMap((gap) => gap.mhdIds));
  for (const masterBar of copy.masterBars) {
    if (!bars.has(masterBar.id) || !masterBar.alternateEndings) continue;
    const kept = masterBar.alternateEndings.filter((ending) => ending <= MAX_TEX_ENDING);
    if (kept.length > 0) masterBar.alternateEndings = kept;
    else delete masterBar.alternateEndings;
  }
  for (const track of copy.tracks) {
    for (const staff of track.staves) {
      for (const bar of staff.bars) {
        for (const voice of bar.voices) {
          for (const beat of voice.beats) {
            for (const note of beat.notes) {
              // A natural harmonic whose own fret alphaTex cannot write keeps the harmonic at the
              // note's fret (owner decision D1).
              if (harmonics.has(note.id) && note.effects?.harmonic)
                delete note.effects.harmonic.fret;
              // A left-hand finger alphaTex cannot write (0, A49) is removed; the right hand stays.
              if (fingerings.has(note.id) && note.effects?.fingering) {
                delete note.effects.fingering.left;
                if (note.effects.fingering.right === undefined) delete note.effects.fingering;
                if (Object.keys(note.effects).length === 0) delete note.effects;
              }
            }
            if (!beat.notes.some((note) => notes.has(note.id))) continue;
            beat.notes = beat.notes.filter((note) => !notes.has(note.id));
            if (beat.notes.length === 0) beat.rest = true;
          }
        }
      }
    }
    if (track.slurs) {
      const kept = track.slurs.filter(
        (slur) => !slurs.has(slur.id) && !notes.has(slur.from) && !notes.has(slur.to),
      );
      if (kept.length > 0) track.slurs = kept;
      else delete track.slurs;
    }
  }
  return copy;
}
