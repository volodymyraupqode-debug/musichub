// Studio view-mode state that is not playback (pure; tested without React): the track view
// (order, hidden tracks, selection), zoom steps, speed choices and the A-B loop draft. Display and
// session preferences only: nothing here changes the MHD document.
import type { NavBar } from './navigation';

// ── Track view ────────────────────────────────────────────────────────────────────────────────

export type TrackView = {
  /** MHD track ids in display order. */
  order: readonly string[];
  hidden: readonly string[];
  selected: string | null;
};

export function initialTrackView(ids: readonly string[]): TrackView {
  return { order: [...ids], hidden: [], selected: ids[0] ?? null };
}

export type TrackViewChange = { view: TrackView; refused?: string };

/** Hides or shows a track; the last shown track cannot be hidden. */
export function toggleHidden(view: TrackView, id: string): TrackViewChange {
  if (!view.order.includes(id)) return { view };
  if (view.hidden.includes(id)) {
    return { view: { ...view, hidden: view.hidden.filter((h) => h !== id) } };
  }
  const shown = view.order.filter((t) => !view.hidden.includes(t));
  if (shown.length <= 1) {
    return { view, refused: 'At least one track stays shown.' };
  }
  return { view: { ...view, hidden: [...view.hidden, id] } };
}

export function showAll(view: TrackView): TrackView {
  return { ...view, hidden: [] };
}

/** Moves a track to `target` (0-based) in the display order; out-of-range targets are clamped. */
export function moveTrack(view: TrackView, id: string, target: number): TrackView {
  const from = view.order.indexOf(id);
  if (from < 0) return view;
  const to = Math.max(0, Math.min(view.order.length - 1, target));
  if (to === from) return view;
  const order = [...view.order];
  order.splice(from, 1);
  order.splice(to, 0, id);
  return { ...view, order };
}

export function resetOrder(view: TrackView, documentOrder: readonly string[]): TrackView {
  return { ...view, order: [...documentOrder] };
}

export function selectTrack(view: TrackView, id: string): TrackView {
  return view.order.includes(id) ? { ...view, selected: id } : view;
}

// ── Zoom and speed ────────────────────────────────────────────────────────────────────────────

/** Zoom steps (alphaTab `display.scale`), within music-engine's MIN_SCALE–MAX_SCALE. */
export const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;

export function zoomIn(scale: number): number {
  return ZOOM_STEPS.find((step) => step > scale + 1e-9) ?? scale;
}

export function zoomOut(scale: number): number {
  return [...ZOOM_STEPS].reverse().find((step) => step < scale - 1e-9) ?? scale;
}

export function zoomLabel(scale: number): string {
  return `${Math.round(scale * 100)} %`;
}

/** Playback speeds offered (the controller accepts 0.25–2). */
export const SPEEDS = [0.25, 0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2] as const;

export function speedLabel(speed: number): string {
  return `${Math.round(speed * 100)} %`;
}

// ── A-B loop ──────────────────────────────────────────────────────────────────────────────────

/** Loop markers as played-bar indices: A at the start of bar `start`, B at the end of bar `end`. */
export type LoopDraft = { start: number | null; end: number | null; enabled: boolean };

export const EMPTY_LOOP: LoopDraft = { start: null, end: null, enabled: false };

export type LoopRange =
  { ok: true; startTick: number; endTick: number } | { ok: false; message: string };

/** The tick range of a draft, or why it is not a valid loop. */
export function loopRange(bars: readonly NavBar[], draft: LoopDraft): LoopRange {
  if (draft.start === null || draft.end === null) {
    return { ok: false, message: 'Set both loop points, A and B.' };
  }
  const a = bars[draft.start];
  const b = bars[draft.end];
  if (!a || !b) return { ok: false, message: 'A loop point is outside the score.' };
  if (draft.end < draft.start) {
    return { ok: false, message: 'Loop point A must come before loop point B.' };
  }
  return { ok: true, startTick: a.startTick, endTick: b.endTick };
}
