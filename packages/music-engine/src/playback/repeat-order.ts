// A repeat end without its own repeat start after an earlier repeat (MUSIC_ENGINE.md §3.3
// invariant 7, ADR-0002 A10). MHD repeats from the bar after the previous repeat end; alphaTab
// 1.9.0 repeats from an earlier repeat start or the beginning. The implicit repeat start that
// would fix the Playback Score is deferred (A29): it would desynchronize the Render Score's cursor
// lookup. The Playback Score therefore follows alphaTab's order, and each such bar is reported.
// The MHD order itself is the timeline's (music-model, ADR-0002 A36–A39); this module only reports
// where alphaTab 1.9.0 plays differently (A37), including ending bars after a repeat end (A38).
import { endingGroups, type MhdDocument } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

export function repeatOrderWarnings(doc: MhdDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  /** First bar after the run of ending bars starting at `index`. */
  const afterGroup = (index: number): number => {
    let next = index;
    while (doc.masterBars[next]?.alternateEndings !== undefined) next++;
    return next;
  };
  let previousEnd: number | undefined;
  let startSincePreviousEnd = false;
  doc.masterBars.forEach((bar, index) => {
    if (bar.repeatStart) startSincePreviousEnd = true;
    if (!bar.repeatEnd) return;
    const inOneEndingGroup =
      previousEnd !== undefined &&
      doc.masterBars.slice(previousEnd, index + 1).every((b) => b.alternateEndings !== undefined);
    if (previousEnd !== undefined && !startSincePreviousEnd && !inOneEndingGroup) {
      const first = previousEnd + 1;
      const ambiguous = doc.masterBars[first]?.alternateEndings !== undefined;
      diagnostics.push({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'playback',
        feature: 'masterBar.repeatEnd',
        mhdIds: [bar.id],
        location: { bar: index },
        detail: ambiguous
          ? `The repeat ending at bar ${index + 1} has no repeat start and follows a repeat whose ending group continues at bar ${first + 1}: MHD repeats from bar ${afterGroup(first) + 1}, the bar after that ending group (ADR-0002 A39), but playback uses alphaTab's repeat order, which does not repeat it (A10 deferred, ADR-0002 A29)`
          : `The repeat ending at bar ${index + 1} has no repeat start: MHD repeats from bar ${first + 1} (after the previous repeat end, invariant 7), but playback uses alphaTab's repeat order, which repeats from an earlier start (A10 deferred, ADR-0002 A29)`,
      });
    }
    // Bars of one ending group belong to one repeat (invariant 9): the group's later repeat ends
    // close the same repeat, so the start state is kept until the group is left.
    if (!inOneEndingGroup) startSincePreviousEnd = false;
    previousEnd = index;
  });
  diagnostics.push(...endingAfterRepeatEndWarnings(doc));
  return diagnostics;
}

/**
 * ADR-0002 A38. On the final pass MHD plays an ending bar only when its endings list that pass;
 * alphaTab 1.9.0 stops tracking the repeat at the ending group's last repeat end
 * (`Repeat.onClosing`) and then plays the group's remaining bars whatever their endings. Each such
 * bar is reported; the timeline keeps the MHD order (A37).
 */
function endingAfterRepeatEndWarnings(doc: MhdDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const group of endingGroups(doc.masterBars)) {
    const repeatEnds = group.filter(({ bar }) => bar.repeatEnd);
    const last = repeatEnds[repeatEnds.length - 1];
    const count = last?.bar.repeatEnd?.count;
    if (!last || count === undefined) continue;
    for (const { bar, index } of group) {
      if (index <= last.index || bar.alternateEndings?.includes(count)) continue;
      diagnostics.push({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'playback',
        feature: 'masterBar.alternateEndings',
        mhdIds: [bar.id],
        location: { bar: index },
        detail: `Bar ${index + 1} follows the last repeat end of its ending group and is not an ending of the final pass ${count}: MHD skips it (ADR-0002 A38), but alphaTab plays it on the final pass`,
      });
    }
  }
  return diagnostics;
}
