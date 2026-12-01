// Checks after `score.finish()` (ADR-0002 A2: never a silent rewrite). alphaTab 1.9.0's finish()
// changes some values it was given (verified in dist/alphaTab.core.mjs, Beat.finish / Note.finish):
// - grace beats get a duration from the size of their grace group (1: eighth, 2: 16th, 3+: 32nd);
// - custom bends and whammy bars are classified, and points are added or removed;
// - a hammer-on or pull-off without a following note on the same string is dropped, as is a shift or
//   legato slide without a target note;
// - a note that starts pre-bent loses its forced accidental (spelling);
// - in song-book notation mode, some notes become invisible and "grad" beat texts are removed.
// Each difference is reported against the MHD element; the Score is not changed back.
import type * as alphaTab from '@coderline/alphatab';
import type { BendPoint, MhdDocument } from '@musichub/music-model';
import type { DiagnosticLocation } from '../diagnostics/diagnostic.js';
import type { RenderContext } from './context.js';
import { SLIDE_OUT, lookup } from './enums.js';

/** Value of a piecewise-linear bend curve at an offset (0–60). */
function valueAt(points: readonly { offset: number; value: number }[], offset: number): number {
  let previous = points[0];
  if (!previous) return 0;
  for (const point of points) {
    if (point.offset > offset) {
      if (point.offset === previous.offset) return previous.value;
      const ratio = (offset - previous.offset) / (point.offset - previous.offset);
      return previous.value + ratio * (point.value - previous.value);
    }
    previous = point;
  }
  return previous.value;
}

/** True when two bend curves draw the same shape (equal values at every offset 0–60). */
export function sameCurve(
  a: readonly { offset: number; value: number }[],
  b: readonly { offset: number; value: number }[],
): boolean {
  for (let offset = 0; offset <= 60; offset++) {
    if (Math.abs(valueAt(a, offset) - valueAt(b, offset)) > 1e-9) return false;
  }
  return true;
}

const curveText = (points: readonly BendPoint[]): string =>
  points.map((point) => `${point.offset}:${point.value}`).join(' ');

export function checkFinished(doc: MhdDocument, context: RenderContext): void {
  const ids = context.idMap();
  doc.tracks.forEach((track, trackIndex) => {
    track.staves.forEach((staff, staffIndex) => {
      staff.bars.forEach((bar, barIndex) => {
        bar.voices.forEach((voice, voiceIndex) => {
          voice.beats.forEach((mhdBeat, beatIndex) => {
            const beat = ids.get<alphaTab.model.Beat>(mhdBeat.id);
            if (!beat) return;
            const location: DiagnosticLocation = {
              track: trackIndex,
              staff: staffIndex,
              bar: barIndex,
              voice: voiceIndex,
              beat: beatIndex,
            };
            const report = (
              feature: string,
              detail: string,
              mhdIds: string[] = [mhdBeat.id],
              where: DiagnosticLocation = location,
            ) => {
              context.approximated({
                feature,
                aspect: 'notation',
                mhdIds,
                location: where,
                detail,
              });
            };
            if (mhdBeat.grace && (beat.duration as number) !== mhdBeat.duration.value) {
              report(
                'beat.duration',
                `alphaTab draws this grace beat as a 1/${beat.duration as number} (from the size of its grace group) instead of 1/${mhdBeat.duration.value}`,
              );
            }
            if ((mhdBeat.text ?? '') !== (beat.text ?? '')) {
              report('beat.text', 'alphaTab removed the beat text in the chosen notation mode');
            }
            const whammy = mhdBeat.effects?.whammy;
            if (whammy && !sameCurve(whammy, beat.whammyBarPoints ?? [])) {
              report(
                'beat.effects.whammy',
                `alphaTab classified the whammy bar and changed its shape from ${curveText(whammy)} to ${curveText(beat.whammyBarPoints ?? [])}`,
              );
            }
            mhdBeat.notes.forEach((mhdNote, noteIndex) => {
              const note = ids.get<alphaTab.model.Note>(mhdNote.id);
              if (!note) return;
              const at = { ...location, note: noteIndex };
              const noteReport = (feature: string, detail: string) => {
                report(feature, detail, [mhdNote.id], at);
              };
              const effects = mhdNote.effects;
              if (effects?.bend && !sameCurve(effects.bend, note.bendPoints ?? [])) {
                noteReport(
                  'note.effects.bend',
                  `alphaTab classified the bend and changed its shape from ${curveText(effects.bend)} to ${curveText(note.bendPoints ?? [])}`,
                );
              }
              if (effects?.hammerPullOrigin && !note.isHammerPullOrigin) {
                noteReport(
                  'note.effects.hammerPullOrigin',
                  'alphaTab found no following note on the same string; the hammer-on or pull-off is not shown',
                );
              }
              if (
                effects?.slideOut &&
                (note.slideOutType as number) !== lookup(SLIDE_OUT, effects.slideOut)
              ) {
                noteReport(
                  'note.effects.slideOut',
                  'alphaTab found no target note for the slide; it is not shown',
                );
              }
              if (
                mhdNote.spelling &&
                !track.instrument.percussion &&
                note.initialBendValue > 0 &&
                (note.accidentalMode as number) === 0
              ) {
                noteReport(
                  'note.spelling',
                  'alphaTab drops the forced accidental of a note that starts pre-bent; the default spelling is shown',
                );
              }
              if (!note.isVisible) {
                noteReport('note', 'alphaTab hides this note in the chosen notation mode');
              }
            });
          });
        });
      });
    });
  });
}
