// alphaTab MasterBar (+ per-staff keys) → MHD MasterBar (MUSIC_ENGINE.md §4.1a).
import type * as alphaTab from '@coderline/alphatab';
import { PPQ, writtenKeySignature, type KeySignature, type MasterBar } from '@musichub/music-model';
import type { ImportContext } from './context.js';
import {
  DIRECTIONS,
  DIRECTION_NAMES,
  FERMATA_LONG,
  FERMATA_SHORT,
  KEY_MINOR,
  TRIPLET_FEELS,
} from './enums.js';
import { concertKeyFor, isKeyNeutral } from './keys.js';
import { positionOf } from './positions.js';

type Score = alphaTab.model.Score;
type AtMasterBar = alphaTab.model.MasterBar;
type AtStaff = alphaTab.model.Staff;

/** Nominal bar length in ticks of a master bar's time signature. */
export function nominalTicks(masterBar: AtMasterBar): number {
  return (PPQ * 4 * masterBar.timeSignatureNumerator) / masterBar.timeSignatureDenominator;
}

function staffKey(staff: AtStaff, barIndex: number): KeySignature | undefined {
  const bar = staff.bars[barIndex];
  if (!bar) return undefined;
  return {
    fifths: bar.keySignature as number,
    mode: (bar.keySignatureType as number) === KEY_MINOR ? 'minor' : 'major',
  };
}

/** Ending numbers of alphaTab's 32-bit alternate-endings mask (bit n − 1 = ending n). */
export function endingsOf(mask: number): number[] {
  const endings: number[] = [];
  for (let bit = 0; bit < 32; bit++) {
    if ((mask >>> bit) & 1) endings.push(bit + 1);
  }
  return endings;
}

const sameKey = (a: KeySignature | undefined, b: KeySignature | undefined): boolean =>
  a?.fifths === b?.fifths && a?.mode === b?.mode;

const keyText = (key: KeySignature): string => `${key.fifths} fifths ${key.mode}`;

/** MHD requires a key on the first bar (invariant 8); without pitched staves C major is used. */
const NEUTRAL_KEY: KeySignature = { fifths: 0, mode: 'major' };

/**
 * Concert key per master bar (A26 K3). Only pitched staves count: percussion staves never decide the
 * key and are never reported as conflicts. The authoritative staff is the first pitched staff whose
 * transposition is 0 modulo 12, else the first pitched staff. Disagreeing pitched staves are
 * reported. Without any pitched staff every bar gets C major, with one `info` diagnostic.
 */
export function concertKeys(score: Score, context: ImportContext): KeySignature[] {
  const staves = score.tracks.flatMap((track) =>
    track.staves
      .filter((staff) => !staff.isPercussion)
      .map((staff) => ({ staff, track: track.index })),
  );
  const authority =
    staves.find(({ staff }) => isKeyNeutral(context.transpositionOf(staff))) ?? staves[0];
  if (!authority) {
    context.approximated(
      'masterBar.keySignature',
      'The score has no pitched staff; MHD needs a key on the first bar, so C major is used',
      { bar: 0 },
      { aspect: 'notation', severity: 'info' },
    );
    return score.masterBars.map(() => NEUTRAL_KEY);
  }
  const keys: KeySignature[] = [];
  let previousWritten: KeySignature | undefined;
  let current: KeySignature = NEUTRAL_KEY;
  score.masterBars.forEach((_, barIndex) => {
    const written = staffKey(authority.staff, barIndex);
    if (written && (barIndex === 0 || !sameKey(written, previousWritten))) {
      const result = concertKeyFor(written, context.transpositionOf(authority.staff));
      current = result.key;
      if (!result.reproduced) {
        context.approximated(
          'masterBar.keySignature',
          `Written key ${keyText(written)} cannot be derived from any concert key for transposition ${context.transpositionOf(authority.staff)}; concert key ${keyText(current)} is used`,
          { track: authority.track, staff: authority.staff.index, bar: barIndex },
          { aspect: 'notation' },
        );
      }
    }
    previousWritten = written;
    keys.push(current);
  });

  for (const { staff, track } of staves) {
    if (staff === authority.staff) continue;
    let reported: string | undefined;
    keys.forEach((concert, barIndex) => {
      const actual = staffKey(staff, barIndex);
      if (!actual) return;
      const expected = writtenKeySignature(concert, context.transpositionOf(staff));
      const state = sameKey(actual, expected)
        ? undefined
        : `${keyText(actual)}|${keyText(expected)}`;
      if (state !== undefined && state !== reported) {
        context.approximated(
          'masterBar.keySignature',
          `Staff key ${keyText(actual)} differs from the key ${keyText(expected)} derived from the concert key; the staff is shown in ${keyText(expected)}`,
          { track, staff: staff.index, bar: barIndex },
          { aspect: 'notation' },
        );
      }
      reported = state;
    });
  }
  return keys;
}

type TempoChange = NonNullable<MasterBar['tempoChanges']>[number];

/**
 * A bar's tempo changes in position order, one per position, as MHD requires. alphaTab 1.9.0 keeps
 * them in reading order and repeats some: its Guitar Pro 3–5 reader puts the header tempo on bar 1
 * with the bar and again after all bars, around the changes the beats hold. A repeat of a tempo
 * already at the position is dropped; of different tempos left at one position the last read is
 * kept (a change on the first beat replaces the header tempo) and reported.
 */
function tempoChangesOf(read: readonly TempoChange[]): {
  tempos: TempoChange[];
  replaced: { bpms: number[]; kept: number }[];
} {
  const positions = new Map<string, TempoChange[]>();
  for (const change of read) {
    const key = change.position.join('/'); // reduced fractions (`positionOf`)
    const there = positions.get(key);
    if (!there) positions.set(key, [change]);
    else if (!there.some((other) => other.bpm === change.bpm)) there.push(change);
  }
  const tempos: TempoChange[] = [];
  const replaced: { bpms: number[]; kept: number }[] = [];
  const at = ({ position: [numerator, denominator] }: TempoChange) => numerator / denominator;
  for (const changes of positions.values()) {
    const kept = changes.at(-1);
    if (!kept) continue;
    tempos.push(kept);
    if (changes.length > 1) replaced.push({ bpms: changes.map((c) => c.bpm), kept: kept.bpm });
  }
  tempos.sort((a, b) => at(a) - at(b));
  return { tempos, replaced };
}

export function convertMasterBars(
  score: Score,
  keys: readonly KeySignature[],
  context: ImportContext,
): MasterBar[] {
  let previous: AtMasterBar | undefined;
  let previousKey: KeySignature | undefined;
  return score.masterBars.map((masterBar, index) => {
    const location = { bar: index };
    const result: MasterBar = { id: context.id() };
    const at = (feature: string, detail: string, severity: 'info' | 'warning' = 'warning') => {
      context.unsupported(feature, detail, location, { mhdIds: [result.id], severity });
    };
    if (
      !previous ||
      previous.timeSignatureNumerator !== masterBar.timeSignatureNumerator ||
      previous.timeSignatureDenominator !== masterBar.timeSignatureDenominator
    ) {
      result.timeSignature = {
        numerator: masterBar.timeSignatureNumerator,
        denominator: masterBar.timeSignatureDenominator as 4,
      };
    }
    const key = keys[index];
    if (key && (!previousKey || !sameKey(key, previousKey))) result.keySignature = { ...key };
    previousKey = key;

    const length = nominalTicks(masterBar);
    const read: TempoChange[] = [];
    for (const automation of masterBar.tempoAutomations) {
      const placed = positionOf(automation.ratioPosition * length, length);
      if (!placed.exact) {
        context.approximated(
          'masterBar.tempoChanges',
          `Tempo change at ${automation.ratioPosition} of the bar is not on a whole tick; placed on the nearest tick`,
          location,
          { mhdIds: [result.id], aspect: 'playback' },
        );
      }
      read.push({
        position: placed.position,
        bpm: automation.value,
        ...(automation.text ? { label: automation.text } : {}),
      });
    }
    const { tempos, replaced } = tempoChangesOf(read);
    for (const { bpms, kept } of replaced) {
      context.approximated(
        'masterBar.tempoChanges',
        `Several tempo changes at one position (${bpms.join(', ')} bpm); ${kept} bpm is kept`,
        location,
        { mhdIds: [result.id], aspect: 'playback' },
      );
    }
    if (index === 0 && (tempos.length === 0 || tempos[0]?.position[0] !== 0)) {
      tempos.unshift({ position: [0, 1], bpm: 120 });
      context.approximated(
        'masterBar.tempoChanges',
        'The score has no tempo at its start; the alphaTab default of 120 bpm is used',
        location,
        { mhdIds: [result.id], aspect: 'playback', severity: 'info' },
      );
    }
    if (tempos.length > 0) result.tempoChanges = tempos;

    const feel = TRIPLET_FEELS[masterBar.tripletFeel as number];
    if (feel && (index === 0 || masterBar.tripletFeel !== previous?.tripletFeel)) {
      result.tripletFeel = feel;
    } else if (index > 0 && masterBar.tripletFeel !== previous?.tripletFeel) {
      result.tripletFeel = 'none';
    }

    if (masterBar.isRepeatStart) result.repeatStart = true;
    if (masterBar.repeatCount >= 2) result.repeatEnd = { count: masterBar.repeatCount };
    else if (masterBar.repeatCount === 1) {
      context.approximated(
        'masterBar.repeatEnd',
        'A repeat end played once has no MHD form; it is imported without the repeat sign',
        location,
        { mhdIds: [result.id], aspect: 'notation' },
      );
    }
    if (masterBar.alternateEndings !== 0) {
      result.alternateEndings = endingsOf(masterBar.alternateEndings) as [number, ...number[]];
    }

    const directions = [...(masterBar.directions ?? [])]
      .map((d) => d as number)
      .sort((a, b) => a - b);
    for (const direction of directions) {
      const mapped = DIRECTIONS[direction];
      const name = DIRECTION_NAMES[direction] ?? String(direction);
      if (!mapped) at('masterBar.direction', `Direction ${name} has no MHD form`);
      else if (result.direction) {
        at('masterBar.direction', `Direction ${name}: MHD holds one direction per bar`);
      } else result.direction = mapped;
    }

    if (masterBar.section) {
      const text = masterBar.section.text || masterBar.section.marker;
      if (text) {
        result.section = {
          ...(masterBar.section.marker ? { letter: masterBar.section.marker } : {}),
          text,
        };
      }
    }

    if (masterBar.fermata && masterBar.fermata.size > 0) {
      result.fermatas = [...masterBar.fermata.entries()]
        .sort(([a], [b]) => a - b)
        .map(([tick, fermata]) => {
          const placed = positionOf(tick, length);
          const type = fermata.type as number;
          return {
            position: placed.position,
            ...(type === FERMATA_SHORT ? { type: 'short' as const } : {}),
            ...(type === FERMATA_LONG ? { type: 'long' as const } : {}),
          };
        });
    }

    if (masterBar.isAnacrusis) {
      if (index === 0) result.isAnacrusis = true;
      else at('masterBar.isAnacrusis', 'Only the first bar may be a pickup bar');
    }
    if (masterBar.timeSignatureCommon) {
      at('masterBar.timeSignature', 'Common-time display (C) is shown as a number', 'info');
    }
    if (masterBar.isFreeTime) at('masterBar.timeSignature', 'Free time has no MHD form');
    if (masterBar.isDoubleBar) at('masterBar', 'Double bar line has no MHD form', 'info');
    if (masterBar.syncPoints && masterBar.syncPoints.length > 0) {
      at('masterBar', 'Backing-track sync points have no MHD form');
    }
    previous = masterBar;
    return result;
  });
}
