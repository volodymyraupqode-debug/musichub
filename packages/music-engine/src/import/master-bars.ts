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
    staves.find(({ staff }) => isKeyNeutral(staff.displayTranspositionPitch)) ?? staves[0];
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
      const result = concertKeyFor(written, authority.staff.displayTranspositionPitch);
      current = result.key;
      if (!result.reproduced) {
        context.approximated(
          'masterBar.keySignature',
          `Written key ${keyText(written)} cannot be derived from any concert key for transposition ${authority.staff.displayTranspositionPitch}; concert key ${keyText(current)} is used`,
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
      const expected = writtenKeySignature(concert, staff.displayTranspositionPitch);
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
    const tempos: NonNullable<MasterBar['tempoChanges']> = [];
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
      tempos.push({
        position: placed.position,
        bpm: automation.value,
        ...(automation.text ? { label: automation.text } : {}),
      });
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
