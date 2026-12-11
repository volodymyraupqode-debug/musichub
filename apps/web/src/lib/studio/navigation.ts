// Score navigation for the Studio (view mode): played bars with their start ticks and times, from
// music-model's timeline (MUSIC_ENGINE.md §3.5) — no second timing engine. Ticks are the score axis
// the PlaybackController seeks on (score tick 0 after a lead-in); milliseconds come from the
// timeline's tempo map, so tempo changes, pickups, repeats, graces and the end of the score are
// the timeline's own. Navigation is unavailable when the timeline refuses the document, or when the
// player follows alphaTab's repeat order instead of MusicHub's (A29, the A10 deferral): bar
// positions would then not match what plays.
import {
  buildTimeline,
  msToTick,
  tickToMs,
  type MhdDocument,
  type Timeline,
} from '@musichub/music-model';

export type NavBar = {
  /** Position in the played order (0-based). */
  index: number;
  /** Written bar number (1-based), as shown in the score. */
  number: number;
  /** 1-based repeat pass (1 outside repeats). */
  pass: number;
  startTick: number;
  endTick: number;
  startMs: number;
  /** "Bar 12", or "Bar 12 (2nd time)" when the bar is played again (a repeat or a jump). */
  label: string;
};

export type Navigation =
  | {
      available: true;
      bars: readonly NavBar[];
      durationMs: number;
      totalTicks: number;
      timeline: Timeline;
    }
  | { available: false; reason: string };

/** The repeat-order warning of the Playback Score (A29): the player's order differs. */
const REPEAT_ORDER_FEATURE = 'masterBar.repeatEnd';

export function navigationOf(
  doc: MhdDocument,
  playbackDiagnostics: readonly { feature: string }[],
): Navigation {
  if (playbackDiagnostics.some((d) => d.feature === REPEAT_ORDER_FEATURE)) {
    return {
      available: false,
      reason:
        'This score’s repeats are played in a different order than they are written, so bar positions are not offered.',
    };
  }
  const result = buildTimeline(doc);
  if (!result.ok) {
    return {
      available: false,
      reason: 'The bar positions of this score cannot be computed.',
    };
  }
  const timeline = result.timeline;
  const bars = timeline.played.map((bar, index): NavBar => {
    const number = bar.bar + 1;
    return {
      index,
      number,
      pass: bar.pass,
      startTick: bar.startTick,
      endTick: bar.startTick + bar.lengthTicks,
      startMs: tickToMs(timeline, bar.startTick),
      label:
        bar.occurrence > 0
          ? `Bar ${number} (${ordinal(bar.occurrence + 1)} time)`
          : `Bar ${number}`,
    };
  });
  return {
    available: true,
    bars,
    durationMs: timeline.durationMs,
    totalTicks: timeline.totalTicks,
    timeline,
  };
}

/** The played bar containing `tick` (the last bar at or after the end). */
export function barAt(bars: readonly NavBar[], tick: number): NavBar | undefined {
  if (bars.length === 0) return undefined;
  let low = 0;
  let high = bars.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((bars[middle]?.startTick ?? Infinity) <= tick) low = middle;
    else high = middle - 1;
  }
  return bars[low];
}

/** The seek tick for a time (ms from the audio origin): an integer score tick, never negative. */
export function tickAtMs(timeline: Timeline, ms: number): number {
  return Math.max(0, Math.min(timeline.totalTicks, Math.round(msToTick(timeline, ms))));
}

/** `m:ss` (or `h:mm:ss`), rounded down to whole seconds. */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const seconds = String(total % 60).padStart(2, '0');
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`;
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}
