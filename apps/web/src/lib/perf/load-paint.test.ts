import type { RenderProgress, RenderStage } from '@musichub/music-engine';
import { describe, expect, it } from 'vitest';
import { createLoadPaintProbe, type LoadPaintClock } from './load-paint';

/** A clock whose animation frames and timers run only when the test says so. */
function fakeClock() {
  let now = 0;
  let frames: { run: () => void; live: boolean }[] = [];
  const timers: { at: number; run: () => void; live: boolean }[] = [];
  const clock: LoadPaintClock = {
    now: () => now,
    frame: (run) => {
      const entry = { run, live: true };
      frames.push(entry);
      return () => {
        entry.live = false;
      };
    },
    timeout: (run, ms) => {
      const entry = { at: now + ms, run, live: true };
      timers.push(entry);
      return () => {
        entry.live = false;
      };
    },
  };
  return {
    clock,
    set: (t: number) => {
      now = t;
    },
    /** One animation frame at `t`: every callback queued before it runs. */
    frame: (t: number) => {
      now = t;
      const due = frames;
      frames = [];
      for (const entry of due) if (entry.live) entry.run();
    },
    advance: (t: number) => {
      now = t;
      for (const timer of timers) {
        if (timer.live && timer.at <= t) {
          timer.live = false;
          timer.run();
        }
      }
    },
    pending: () => frames.filter((f) => f.live).length + timers.filter((t) => t.live).length,
  };
}

const progress = (generation: number, stage: RenderStage, time: number, selfStarted = false) =>
  ({ generation, stage, time, selfStarted }) satisfies RenderProgress;

/** A whole load: render steps of `generation`, the load resolving and the viewer's ready state. */
function setup() {
  const f = fakeClock();
  const probe = createLoadPaintProbe({ clock: f.clock, timeoutMs: 10_000, capacity: 3 });
  let viewport = false;
  const render = (generation: number, stage: RenderStage, time: number, selfStarted = false) => {
    f.set(time);
    probe.render(progress(generation, stage, time, selfStarted), () => viewport);
  };
  return {
    f,
    probe,
    render,
    viewport: (value: boolean) => {
      viewport = value;
    },
  };
}

describe('load-to-first-painted-frame probe', () => {
  it('measures a load: stages, generation, and frame boundaries after each output', async () => {
    const { f, probe, render, viewport } = setup();
    f.set(100);
    const run = probe.begin('perf-300');
    f.set(110);
    run.mark('load-start');
    render(7, 'requested', 120);
    render(7, 'started', 130);
    render(7, 'layout-finished', 200);
    render(7, 'finished', 210); // laid out; nothing on screen drawn yet (lazy loading)
    render(7, 'partial-committed', 250); // the first part, the viewport not yet complete
    f.frame(260);
    viewport(true);
    render(7, 'partial-committed', 270); // the last on-screen part
    f.frame(280); // first: nextFrame of firstNotation's second… see below
    f.set(300);
    run.loadResolved(true);
    f.set(305);
    run.uiReady();
    f.frame(316);
    f.frame(333);
    const record = await run.done;
    expect(record).toMatchObject({
      outcome: 'measured',
      scenario: 'perf-300',
      generation: 7,
      partialsCommitted: 2,
      staleEvents: 0,
      marks: {
        'load-start': 10,
        'render-requested': 20,
        'render-started': 30,
        'layout-finished': 100,
        'render-finished': 110,
        'first-partial': 150,
        'viewport-rendered': 170,
        'load-resolved': 200,
        'ui-ready': 205,
      },
      frames: {
        firstNotation: { committed: 150, nextFrame: 160, presented: 180 },
        viewport: { committed: 170, nextFrame: 180, presented: 216 },
        ready: { committed: 205, nextFrame: 216, presented: 233 },
      },
      loadToViewportPresented: 206,
    });
    expect(f.pending()).toBe(0); // the timeout and every frame request are gone
  });

  it('a viewport already complete when the layout finishes is marked at that event', async () => {
    const { f, probe, render, viewport } = setup();
    const run = probe.begin('small');
    run.mark('load-start');
    render(1, 'requested', 1);
    render(1, 'partial-committed', 5);
    viewport(true);
    render(1, 'finished', 8);
    run.loadResolved(true);
    run.uiReady();
    f.frame(10);
    f.frame(20);
    const record = await run.done;
    expect(record.marks['viewport-rendered']).toBe(8);
    expect(record.frames.viewport?.committed).toBe(8);
  });

  it('events of another generation are stale: counted, never attributed', async () => {
    const { f, probe, render, viewport } = setup();
    const run = probe.begin('stale');
    render(3, 'finished', 1); // the previous document's render, before this load started
    run.mark('load-start');
    render(3, 'partial-committed', 2); // still the old one (no request yet)
    render(4, 'requested', 3);
    render(3, 'partial-committed', 4); // late part of the old render
    viewport(true);
    render(4, 'finished', 5);
    run.loadResolved(true);
    run.uiReady();
    f.frame(6);
    f.frame(7);
    render(4, 'partial-committed', 8);
    f.frame(9);
    f.frame(10);
    const record = await run.done;
    expect(record).toMatchObject({ generation: 4, staleEvents: 3, outcome: 'measured' });
    expect(record.marks['first-partial']).toBe(8);
  });

  it('a render alphaTab starts by itself (resize) is counted, not taken as the render start', async () => {
    const { probe, render } = setup();
    const run = probe.begin('resize');
    run.mark('load-start');
    render(2, 'requested', 1);
    render(2, 'started', 2, true);
    render(2, 'started', 3);
    probe.dispose();
    const record = await run.done;
    expect(record.selfStartedRenders).toBe(1);
    expect(record.marks['render-started']).toBe(3);
  });

  it('a failed load ends the run as load-failed; a load without render as no-render', async () => {
    const { probe, render } = setup();
    const failed = probe.begin('invalid');
    failed.mark('load-start');
    failed.loadResolved(false, 'invalid-document');
    const record = await failed.done;
    expect(record).toMatchObject({ outcome: 'load-failed', detail: 'invalid-document' });
    expect(record.loadToViewportPresented).toBeUndefined();
    const none = probe.begin('nothing');
    none.mark('load-start');
    none.loadResolved(true);
    await expect(none.done).resolves.toMatchObject({ outcome: 'no-render', generation: null });
    render(9, 'requested', 1); // no active run: ignored
    expect(probe.active).toBeNull();
  });

  it('a later run supersedes the active one; its frames and timer are cancelled', async () => {
    const { f, probe, render } = setup();
    const first = probe.begin('first');
    first.mark('load-start');
    render(1, 'requested', 1);
    render(1, 'partial-committed', 2); // a frame boundary is pending
    const second = probe.begin('second');
    await expect(first.done).resolves.toMatchObject({ outcome: 'superseded' });
    expect(probe.active).toBe(second);
    f.frame(3);
    f.frame(4);
    const records = probe.records();
    expect(records).toHaveLength(1);
    expect(records[0]?.frames.firstNotation?.nextFrame).toBeNaN(); // cancelled, never filled
    second.mark('load-start');
    render(2, 'requested', 5);
    render(1, 'finished', 6); // the superseded generation
    probe.dispose();
    await expect(second.done).resolves.toMatchObject({ outcome: 'disposed', staleEvents: 1 });
  });

  it('times out when the score is never presented; nothing is left pending', async () => {
    const { f, probe, render } = setup();
    const run = probe.begin('stuck');
    run.mark('load-start');
    render(1, 'requested', 1);
    render(1, 'partial-committed', 2);
    f.advance(10_000);
    await expect(run.done).resolves.toMatchObject({ outcome: 'timeout' });
    f.frame(10_001);
    expect(f.pending()).toBe(0);
  });

  it('dispose: the active run ends as disposed, later runs end at once, nothing pending', async () => {
    const { f, probe } = setup();
    const run = probe.begin('open');
    probe.dispose();
    await expect(run.done).resolves.toMatchObject({ outcome: 'disposed' });
    const late = probe.begin('late');
    await expect(late.done).resolves.toMatchObject({ outcome: 'disposed' });
    expect(f.pending()).toBe(0);
    probe.dispose(); // idempotent
  });

  it('repeated runs keep at most `capacity` records and no pending work', async () => {
    const { f, probe, render, viewport } = setup();
    viewport(true);
    for (let i = 1; i <= 5; i++) {
      const run = probe.begin(`run ${i}`);
      run.mark('load-start');
      render(i, 'requested', i);
      render(i, 'partial-committed', i);
      render(i, 'finished', i);
      run.loadResolved(true);
      run.uiReady();
      f.frame(i + 0.1);
      f.frame(i + 0.2);
      await expect(run.done).resolves.toMatchObject({ outcome: 'measured' });
      expect(f.pending()).toBe(0);
    }
    expect(probe.records().map((r) => r.scenario)).toEqual(['run 3', 'run 4', 'run 5']);
    probe.clear();
    expect(probe.records()).toEqual([]);
  });

  it('missing boundaries: uiReady before the load resolved and marks after the end change nothing', async () => {
    const { probe } = setup();
    const run = probe.begin('early');
    run.uiReady(); // not a ready state of this load
    run.mark('load-start');
    probe.dispose();
    const record = await run.done;
    expect(record.marks['ui-ready']).toBeUndefined();
    run.mark('import-done');
    expect(probe.records()[0]?.marks['import-done']).toBeUndefined();
  });
});
