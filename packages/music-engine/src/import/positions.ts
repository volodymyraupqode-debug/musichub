// Tick offsets in a bar → MHD Position (reduced fraction of the nominal bar length).
import { PPQ, type Duration, type Position } from '@musichub/music-model';

const TOLERANCE = 1e-6;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Position of a tick offset; `exact` is false when the offset was not a whole tick. */
export function positionOf(
  ticks: number,
  barLength: number,
): { position: Position; exact: boolean } {
  const rounded = Math.round(ticks);
  const exact = Math.abs(ticks - rounded) < TOLERANCE;
  if (rounded <= 0) return { position: [0, 1], exact };
  const divisor = gcd(rounded, barLength);
  return { position: [rounded / divisor, barLength / divisor], exact };
}

/** Ticks of an MHD duration without tuplet (brush spans). */
function plainTicks(value: number, dots: number): number {
  let ticks = (PPQ * 4) / value;
  let add = ticks;
  for (let dot = 0; dot < dots; dot++) {
    add /= 2;
    ticks += add;
  }
  return ticks;
}

const BRUSH_CANDIDATES: readonly Duration[] = [1, 2, 4, 8, 16, 32, 64, 128].flatMap((value) =>
  ([0, 1, 2] as const).map((dots) => ({ value: value as Duration['value'], dots })),
);

/**
 * MHD duration for a brush span in ticks (MUSIC_ENGINE.md §4.2): exact when one exists, else the
 * nearest one (the caller reports the approximation).
 */
export function durationForTicks(ticks: number): { duration: Duration; exact: boolean } {
  let best = BRUSH_CANDIDATES[0] as Duration;
  let bestError = Infinity;
  for (const candidate of BRUSH_CANDIDATES) {
    const error = Math.abs(plainTicks(candidate.value, candidate.dots) - ticks);
    if (error < bestError - TOLERANCE) {
      best = candidate;
      bestError = error;
    }
  }
  return { duration: { ...best }, exact: bestError < TOLERANCE };
}
