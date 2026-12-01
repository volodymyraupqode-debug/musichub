// MHD master-bar fermatas → alphaTab (ADR-0002 A4). alphaTab keys a fermata by an integer tick
// offset in the master bar and draws it only on a beat whose playback start is exactly that tick.
// The position is never rounded or moved: a fermata that is not on a whole tick, or where no
// non-grace beat starts, is not created and is reported. After `finish()` the placement is checked
// against the beats alphaTab actually attached it to.
import * as alphaTab from '@coderline/alphatab';
import { PPQ, type Duration, type MhdDocument, type Position } from '@musichub/music-model';
import type { RenderContext } from './context.js';
import { FERMATA_TYPE } from './enums.js';
import { resolvedTimeSignatures } from './master-bars.js';

type Fraction = readonly [number, number];

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

function fraction(numerator: number, denominator: number): Fraction {
  const divisor = gcd(numerator, denominator) || 1;
  return [numerator / divisor, denominator / divisor];
}

function add(a: Fraction, b: Fraction): Fraction {
  return fraction(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
}

/** Exact ticks of an MHD duration (tuplets need not be whole ticks). */
export function durationFraction(duration: Duration): Fraction {
  let ticks = fraction(PPQ * 4, duration.value);
  let step = ticks;
  for (let dot = 0; dot < duration.dots; dot++) {
    step = fraction(step[0], step[1] * 2);
    ticks = add(ticks, step);
  }
  return duration.tuplet
    ? fraction(ticks[0] * duration.tuplet.normal, ticks[1] * duration.tuplet.actual)
    : ticks;
}

/** True when a non-grace beat of any voice, staff or track starts exactly at `tick`. */
function beatStartsAt(doc: MhdDocument, barIndex: number, tick: number): boolean {
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      for (const voice of staff.bars[barIndex]?.voices ?? []) {
        let start: Fraction = [0, 1];
        for (const beat of voice.beats) {
          if (beat.grace) continue;
          if (start[1] === 1 && start[0] === tick) return true;
          start = add(start, durationFraction(beat.duration));
        }
      }
    }
  }
  return false;
}

type Placed = { barIndex: number; tick: number; fermata: alphaTab.model.Fermata; at: string };

const positionText = (position: Position): string => `[${position.join(', ')}]`;

/** Adds every placeable fermata before `finish()`; returns them for the check after `finish()`. */
export function placeFermatas(
  doc: MhdDocument,
  score: alphaTab.model.Score,
  context: RenderContext,
): Placed[] {
  const times = resolvedTimeSignatures(doc);
  const placed: Placed[] = [];
  doc.masterBars.forEach((mhd, barIndex) => {
    const time = times[barIndex] ?? { numerator: 4, denominator: 4 };
    for (const fermata of mhd.fermatas ?? []) {
      const at = positionText(fermata.position);
      const exact = fraction(
        fermata.position[0] * PPQ * 4 * time.numerator,
        fermata.position[1] * time.denominator,
      );
      const report = (detail: string) => {
        context.unsupported({
          feature: 'masterBar.fermatas',
          aspect: 'notation',
          mhdIds: [mhd.id],
          location: { bar: barIndex },
          detail,
        });
      };
      if (exact[1] !== 1) {
        report(`The fermata at ${at} is not on a whole alphaTab tick; it is not placed`);
        continue;
      }
      const tick = exact[0];
      if (!beatStartsAt(doc, barIndex, tick)) {
        report(
          `No beat starts at the fermata at ${at} (tick ${tick}); alphaTab cannot draw it, so it is not placed`,
        );
        continue;
      }
      const target = score.masterBars[barIndex];
      if (!target) continue;
      const created = new alphaTab.model.Fermata();
      created.type = FERMATA_TYPE[fermata.type ?? 'medium'] as alphaTab.model.FermataType;
      target.addFermata(tick, created);
      placed.push({ barIndex, tick, fermata: created, at });
    }
  });
  return placed;
}

/**
 * After `finish()`: a fermata no beat received (alphaTab's tick for the beat differs from the exact
 * MHD onset, e.g. through tuplet rounding) is removed again and reported, so the Render Score never
 * holds an undrawable fermata. The Score has not been rendered yet.
 */
export function checkFermatas(
  doc: MhdDocument,
  score: alphaTab.model.Score,
  placed: readonly Placed[],
  context: RenderContext,
): void {
  const attached = new Set<alphaTab.model.Fermata>();
  for (const track of score.tracks) {
    for (const staff of track.staves) {
      for (const bar of staff.bars) {
        for (const voice of bar.voices) {
          for (const beat of voice.beats) if (beat.fermata) attached.add(beat.fermata);
        }
      }
    }
  }
  for (const { barIndex, tick, fermata, at } of placed) {
    if (attached.has(fermata)) continue;
    score.masterBars[barIndex]?.fermata?.delete(tick);
    const mhd = doc.masterBars[barIndex];
    context.unsupported({
      feature: 'masterBar.fermatas',
      aspect: 'notation',
      mhdIds: mhd ? [mhd.id] : [],
      location: { bar: barIndex },
      detail: `alphaTab attached the fermata at ${at} (tick ${tick}) to no beat; it is not placed`,
    });
  }
}
