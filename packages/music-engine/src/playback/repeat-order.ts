// A repeat end without its own repeat start after an earlier repeat (MUSIC_ENGINE.md §3.3
// invariant 7, ADR-0002 A10). MHD repeats from the bar after the previous repeat end; alphaTab
// 1.9.0 repeats from an earlier repeat start or the beginning. The implicit repeat start that
// would fix the Playback Score is deferred (A29): it would desynchronize the Render Score's cursor
// lookup. The Playback Score therefore follows alphaTab's order, and each such bar is reported.
import type { MhdDocument } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

export function repeatOrderWarnings(doc: MhdDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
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
          ? `The repeat ending at bar ${index + 1} has no repeat start and follows a repeat whose ending group continues at bar ${first + 1}; MHD leaves this order undefined (invariant 14) and playback uses alphaTab's repeat order (A10 deferred, ADR-0002 A29)`
          : `The repeat ending at bar ${index + 1} has no repeat start: MHD repeats from bar ${first + 1} (after the previous repeat end, invariant 7), but playback uses alphaTab's repeat order, which repeats from an earlier start (A10 deferred, ADR-0002 A29)`,
      });
    }
    // Bars of one ending group belong to one repeat (invariant 9): the group's later repeat ends
    // close the same repeat, so the start state is kept until the group is left.
    if (!inOneEndingGroup) startSincePreviousEnd = false;
    previousEnd = index;
  });
  return diagnostics;
}
