// The MHD playback order of master bars (MUSIC_ENGINE.md §3.2 *Repeats and navigation*, §3.3;
// ADR-0002 A10–A14, A19, A36–A39). MHD rules only: alphaTab's own traversal differs for some
// documents (A29, A37–A39); music-engine reports those differences. Pure; the document is not
// changed.
//
// Repeats. A repeat ends at a repeat-end bar; when that bar is in an ending group (invariant 9), the
// repeat covers the whole group and every repeat end of the group belongs to it (A36). It starts at
// the nearest repeat start after the previous repeat, otherwise right after the previous repeat
// (invariant 7): after the previous repeat's ending group when it has one (A39), or at bar 0.
// Passes run 1…count from the repeat start; a bar of the ending group plays only in the passes its
// endings list (A38); the first played repeat end of a pass returns to the start until the final
// pass, which continues with the next bar.
//
// Navigation ([CONV] rules 1–3, A13; invariant 15: at most one segno and one coda). Directions act
// after their bar is played. D.C. jumps to bar 0, D.S. to the segno; a jump inside a repeat is
// taken on the repeat's final pass only, and each jump once; after a jump, repeats play only their
// final pass; "al Fine" stops after the Fine bar, "al Coda" continues at the coda from To Coda;
// To Coda and Fine do nothing before the jump. `segnoSegno` and `doubleCoda` are markers without a
// jump in MHD v1.
import type { MasterBar } from '../schema/document.js';
import { endingGroups } from '../structure/ending-groups.js';

/** One played master bar. */
export type BarPass = {
  /** Master bar index (written order). */
  bar: number;
  /** How often this master bar was played before (0 = first time). */
  occurrence: number;
  /** 1-based pass of the repeat the bar is in; 1 outside repeats. */
  pass: number;
};

export type PlaybackOrderResult =
  | { ok: true; bars: BarPass[] }
  | {
      ok: false;
      /** A structure whose MHD order no owner decision defines yet. */
      reason: 'unsupported-structure';
      masterBar: number;
      detail: string;
    };

type Repeat = { start: number; end: number; count: number };

/** The repeats of a document in written order (bar ranges and counts). */
export function repeatRanges(masterBars: readonly MasterBar[]): Repeat[] {
  const groupEnd = new Map<number, number>();
  for (const group of endingGroups(masterBars)) {
    const last = group[group.length - 1];
    if (!last) continue;
    for (const { index } of group) groupEnd.set(index, last.index);
  }
  const repeats: Repeat[] = [];
  let boundary = -1; // last bar of the previous repeat
  masterBars.forEach((bar, index) => {
    if (!bar.repeatEnd || index <= boundary) return; // a later repeat end of the same group (A36)
    const end = groupEnd.get(index) ?? index;
    const firstOfGroup = [...groupEnd].find(([, last]) => last === end)?.[0] ?? index;
    let start = boundary + 1;
    for (let i = Math.min(firstOfGroup, index); i > boundary; i--) {
      if (masterBars[i]?.repeatStart) {
        start = i;
        break;
      }
    }
    repeats.push({ start, end, count: bar.repeatEnd.count });
    boundary = end;
  });
  return repeats;
}

const JUMPS = new Set<MasterBar['direction']>([
  'daCapo',
  'daCapoAlFine',
  'daCapoAlCoda',
  'dalSegno',
  'dalSegnoAlFine',
  'dalSegnoAlCoda',
]);

/** The played master bars of a valid document (`validateDocument` without errors). */
export function playbackOrder(masterBars: readonly MasterBar[]): PlaybackOrderResult {
  // An ending bar that also opens the next repeat (`|2. C |:`) is the last bar of the previous
  // ending group and the start of the next repeat; whether its endings apply in the next repeat is
  // not defined by any decision, so the timeline refuses it instead of guessing.
  const opening = masterBars.findIndex(
    (bar) => bar.alternateEndings !== undefined && bar.repeatStart === true && !bar.repeatEnd,
  );
  if (opening !== -1) {
    return {
      ok: false,
      reason: 'unsupported-structure',
      masterBar: opening,
      detail: `Bar ${opening + 1} has alternate endings and opens the next repeat; its playback order is not defined yet`,
    };
  }
  const repeats = repeatRanges(masterBars);
  const repeatAt = (index: number) => repeats.find((r) => r.start <= index && index <= r.end);
  const pass = new Map<Repeat, number>();
  const occurrences = new Map<number, number>();
  const bars: BarPass[] = [];
  const taken = new Set<number>();
  let activeJump: MasterBar['direction'] | undefined;
  let index = 0;
  let guard = 0;
  while (index < masterBars.length) {
    // A valid document always ends (each jump is taken once); this only stops a broken input.
    if (++guard > 1_000_000) throw new Error('The playback order does not end');
    const bar = masterBars[index];
    if (!bar) break;
    const repeat = repeatAt(index);
    if (repeat && !pass.has(repeat)) pass.set(repeat, activeJump ? repeat.count : 1); // [CONV] 1
    const current = repeat ? (pass.get(repeat) ?? 1) : 1;
    const played = bar.alternateEndings === undefined || bar.alternateEndings.includes(current);
    if (played) {
      const occurrence = occurrences.get(index) ?? 0;
      occurrences.set(index, occurrence + 1);
      bars.push({ bar: index, occurrence, pass: current });
      if (bar.repeatEnd && repeat && current < repeat.count) {
        pass.set(repeat, current + 1);
        index = repeat.start;
        continue;
      }
      const direction = bar.direction;
      if (direction) {
        const willRepeat = repeat !== undefined && current < repeat.count;
        if (!activeJump && JUMPS.has(direction) && !taken.has(index) && !willRepeat) {
          taken.add(index); // [CONV] 2: on the final pass only, once
          activeJump = direction;
          pass.clear();
          index = direction.startsWith('daCapo')
            ? 0
            : masterBars.findIndex((candidate) => candidate.direction === 'segno');
          continue;
        }
        if (activeJump?.endsWith('AlFine') && direction === 'fine') break;
        if (activeJump?.endsWith('AlCoda') && direction === 'toCoda') {
          activeJump = undefined;
          pass.clear();
          index = masterBars.findIndex((candidate) => candidate.direction === 'coda');
          continue;
        }
        // [CONV] 3: To Coda and Fine before the jump, and segnoSegno and doubleCoda: no action.
      }
    }
    index++;
  }
  return { ok: true, bars };
}
