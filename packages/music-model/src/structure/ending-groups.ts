// Ending groups (MUSIC_ENGINE.md §3.3 invariant 9), shared by validation and the timeline so both
// use one definition: consecutive bars with alternate endings form a group; a one-bar repeat
// section with endings (`|:1. A :|`) opens its own group; a bar that carries an ending and opens the
// next repeat (`|2. C |: …`) is the last bar of the current group.
import type { MasterBar } from '../schema/document.js';

export type IndexedBar = { bar: MasterBar; index: number };

export function endingGroups(masterBars: readonly MasterBar[]): IndexedBar[][] {
  const groups: IndexedBar[][] = [];
  let current: IndexedBar[] = [];
  const flush = (): void => {
    if (current.length > 0) groups.push(current);
    current = [];
  };
  masterBars.forEach((bar, index) => {
    if (!bar.alternateEndings) {
      flush();
      return;
    }
    // A one-bar repeat section (`|:1. A :|`) opens its own group.
    if (bar.repeatStart === true && bar.repeatEnd) flush();
    current.push({ bar, index });
    // A bar that opens the next repeat (`|2. C |: …`) is the last ending of the current group.
    if (bar.repeatStart === true && !bar.repeatEnd) flush();
  });
  flush();
  return groups;
}
