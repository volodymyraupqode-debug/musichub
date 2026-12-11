import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { MhdDocument } from '@musichub/music-model';
import { buildTimeline } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { barAt, formatTime, navigationOf, tickAtMs } from './navigation';
import {
  EMPTY_LOOP,
  initialTrackView,
  loopRange,
  moveTrack,
  resetOrder,
  selectTrack,
  showAll,
  speedLabel,
  toggleHidden,
  zoomIn,
  zoomLabel,
  zoomOut,
  ZOOM_STEPS,
} from './view-state';

/** A pickup, a repeat with two endings, then a 3/4 bar (music-model's own fixture). */
const BAND = JSON.parse(
  readFileSync(
    path.resolve(
      import.meta.dirname,
      '../../../../../packages/music-model/fixtures/v1/band-repeats.mhd.json',
    ),
    'utf8',
  ),
) as MhdDocument;

function nav() {
  const result = navigationOf(BAND, []);
  if (!result.available) throw new Error(result.reason);
  return result;
}

describe('navigation (music-model timeline)', () => {
  it('lists the played bars with passes, ticks and times of the timeline itself', () => {
    const n = nav();
    const timeline = buildTimeline(BAND);
    if (!timeline.ok) throw new Error('timeline');
    // The fixture's played order: the pickup, the repeat with its two endings, and a jump that
    // plays bars 5 and 6 again. A bar played again is labelled by its occurrence.
    expect(n.bars.map((bar) => bar.label)).toEqual([
      'Bar 1',
      'Bar 2',
      'Bar 3',
      'Bar 2 (2nd time)',
      'Bar 4',
      'Bar 5',
      'Bar 6',
      'Bar 7',
      'Bar 5 (2nd time)',
      'Bar 6 (2nd time)',
      'Bar 8',
    ]);
    expect(new Set(n.bars.map((bar) => bar.label)).size).toBe(n.bars.length);
    expect(n.bars.map((bar) => bar.pass)).toEqual(timeline.timeline.played.map((bar) => bar.pass));
    expect(n.bars.map((bar) => bar.startTick)).toEqual(
      timeline.timeline.played.map((bar) => bar.startTick),
    );
    expect(n.durationMs).toBe(timeline.timeline.durationMs);
    expect(n.totalTicks).toBe(timeline.timeline.totalTicks);
    // The pickup is shorter than a 4/4 bar; written bar 7 is in 3/4 (2880 ticks).
    expect((n.bars[0]?.endTick ?? 0) - (n.bars[0]?.startTick ?? 0)).toBeLessThan(3840);
    const seventh = n.bars.find((bar) => bar.number === 7);
    expect((seventh?.endTick ?? 0) - (seventh?.startTick ?? 0)).toBe(2880);
    for (let i = 1; i < n.bars.length; i++) {
      expect(n.bars[i]?.startTick).toBe(n.bars[i - 1]?.endTick);
      expect(n.bars[i]?.startMs).toBeGreaterThan(n.bars[i - 1]?.startMs ?? Infinity);
    }
  });

  it('barAt finds the played bar of a tick, the last one at or past the end', () => {
    const n = nav();
    const third = n.bars[3];
    if (!third) throw new Error('bar');
    expect(barAt(n.bars, third.startTick)).toBe(third);
    expect(barAt(n.bars, third.endTick - 1)).toBe(third);
    expect(barAt(n.bars, 0)?.index).toBe(0);
    expect(barAt(n.bars, n.totalTicks + 10_000)?.index).toBe(n.bars.length - 1);
    expect(barAt([], 0)).toBeUndefined();
  });

  it('a time maps to an integer score tick within the score', () => {
    const n = nav();
    const fourth = n.bars[4];
    if (!fourth) throw new Error('bar');
    expect(tickAtMs(n.timeline, fourth.startMs)).toBe(fourth.startTick);
    expect(tickAtMs(n.timeline, -500)).toBe(0);
    expect(tickAtMs(n.timeline, n.durationMs + 10_000)).toBe(n.totalTicks);
    expect(Number.isInteger(tickAtMs(n.timeline, 1234.5))).toBe(true);
  });

  it('is not offered when the player follows another repeat order (A29) or the timeline refuses', () => {
    const other = navigationOf(BAND, [{ feature: 'masterBar.repeatEnd' }]);
    expect(other).toMatchObject({ available: false });
    const refused = navigationOf({ ...BAND, masterBars: [] } as unknown as MhdDocument, []);
    expect(refused).toMatchObject({ available: false });
  });

  it('formats times as m:ss and h:mm:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(61_999)).toBe('1:01');
    expect(formatTime(3_725_000)).toBe('1:02:05');
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
  });
});

describe('track view', () => {
  const ids = ['a', 'b', 'c'];

  it('starts with every track shown in document order and the first selected', () => {
    expect(initialTrackView(ids)).toEqual({ order: ids, hidden: [], selected: 'a' });
    expect(initialTrackView([])).toEqual({ order: [], hidden: [], selected: null });
  });

  it('hides and shows tracks; the last shown track cannot be hidden; show all restores', () => {
    let view = initialTrackView(ids);
    view = toggleHidden(view, 'a').view;
    view = toggleHidden(view, 'b').view;
    expect(view.hidden).toEqual(['a', 'b']);
    const refused = toggleHidden(view, 'c');
    expect(refused.view).toBe(view);
    expect(refused.refused).toBe('At least one track stays shown.');
    view = toggleHidden(view, 'a').view;
    expect(view.hidden).toEqual(['b']);
    expect(showAll(view).hidden).toEqual([]);
    expect(toggleHidden(view, 'zzz').view).toBe(view);
  });

  it('moves tracks within the display order and resets it; selection is kept separately', () => {
    let view = initialTrackView(ids);
    view = moveTrack(view, 'c', 0);
    expect(view.order).toEqual(['c', 'a', 'b']);
    view = moveTrack(view, 'c', 99);
    expect(view.order).toEqual(['a', 'b', 'c']);
    expect(moveTrack(view, 'b', 1)).toBe(view);
    expect(moveTrack(view, 'zzz', 0)).toBe(view);
    view = selectTrack(moveTrack(view, 'a', 2), 'b');
    expect(view).toMatchObject({ order: ['b', 'c', 'a'], selected: 'b' });
    expect(resetOrder(view, ids).order).toEqual(ids);
    expect(selectTrack(view, 'zzz')).toBe(view);
  });
});

describe('zoom and speed', () => {
  it('steps through the zoom steps and stops at the ends', () => {
    expect(zoomIn(1)).toBe(1.1);
    expect(zoomOut(1)).toBe(0.9);
    expect(zoomIn(2)).toBe(2);
    expect(zoomOut(0.5)).toBe(0.5);
    expect(zoomIn(1.05)).toBe(1.1); // off-step values snap to the next step
    expect(Math.min(...ZOOM_STEPS)).toBeGreaterThanOrEqual(0.25);
    expect(Math.max(...ZOOM_STEPS)).toBeLessThanOrEqual(3);
    expect(zoomLabel(0.67)).toBe('67 %');
    expect(speedLabel(0.75)).toBe('75 %');
  });
});

describe('A-B loop draft', () => {
  it('needs both points, in order, inside the score; then spans bar A start to bar B end', () => {
    const n = nav();
    expect(loopRange(n.bars, EMPTY_LOOP)).toEqual({
      ok: false,
      message: 'Set both loop points, A and B.',
    });
    expect(loopRange(n.bars, { start: 4, end: 2, enabled: true })).toEqual({
      ok: false,
      message: 'Loop point A must come before loop point B.',
    });
    expect(loopRange(n.bars, { start: 0, end: 99, enabled: true })).toMatchObject({ ok: false });
    expect(loopRange(n.bars, { start: 2, end: 4, enabled: true })).toEqual({
      ok: true,
      startTick: n.bars[2]?.startTick,
      endTick: n.bars[4]?.endTick,
    });
    // One bar: A and B on the same bar.
    expect(loopRange(n.bars, { start: 5, end: 5, enabled: false })).toEqual({
      ok: true,
      startTick: n.bars[5]?.startTick,
      endTick: n.bars[5]?.endTick,
    });
  });
});
