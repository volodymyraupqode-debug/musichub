// The load-stable scroll handler (scroll-handler.ts): cursor-following while playing identical to
// alphaTab 1.9.0's continuous handler; no scroll to a cursor that is already visible when the
// player is not playing (after a render, e.g. a load; a pause). Node tests with a fake alphaTab
// API; the browser behaviour is checked by apps/web/e2e/studio-local-scroll.spec.ts.
import * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { LoadStableScrollHandler, type ScrollApi } from './scroll-handler.js';

type Call = ['y' | 'x', number, number];
const { Playing, Paused } = alphaTab.synth.PlayerState;

/** A beat whose system has the given real top (visual top + 10) and height, in container coordinates. */
function beat(y: number, h = 150, x = 0): alphaTab.rendering.BeatBounds {
  return {
    barBounds: {
      masterBarBounds: {
        realBounds: { x, y, w: 100, h },
        visualBounds: { x, y: y + 10, w: 100, h },
      },
    },
  } as unknown as alphaTab.rendering.BeatBounds;
}

function setup(
  options: { containerTop?: number; innerHeight?: number; settings?: alphaTab.Settings } = {},
) {
  const calls: Call[] = [];
  // The score container is 300 px below the top of the document.
  const offset = { x: 0, y: 300, w: 1000, h: 2000 } as unknown as alphaTab.rendering.Bounds;
  const settings = options.settings ?? new alphaTab.Settings();
  const scroll = { id: 'scroll' } as unknown as alphaTab.platform.IContainer;
  const api: { -readonly [K in keyof ScrollApi]: ScrollApi[K] } = {
    settings,
    playerState: Paused,
    container: { id: 'container' } as unknown as alphaTab.platform.IContainer,
    uiFacade: {
      getScrollContainer: () => scroll,
      getOffset: () => offset,
      scrollToY: (_element, value, speed) => calls.push(['y', value, speed]),
      scrollToX: (_element, value, speed) => calls.push(['x', value, speed]),
    },
  };
  const element = { getBoundingClientRect: () => ({ top: options.containerTop ?? 250 }) };
  const handler = new LoadStableScrollHandler(api, element, {
    innerHeight: options.innerHeight ?? 720,
  });
  const play = () => (api.playerState = Playing);
  const pause = () => (api.playerState = Paused);
  return { handler, calls, settings, play, pause, api };
}

/** As `setup`, with a container top that the test changes between calls (the page's layout moving). */
function setupWithTop(top: () => number, innerHeight: number) {
  const base = setup({ innerHeight });
  const calls: Call[] = base.calls;
  const handler = new LoadStableScrollHandler(
    base.api,
    { getBoundingClientRect: () => ({ top: top() }) },
    { innerHeight },
  );
  return { handler, calls, play: base.play, pause: base.pause, settings: base.settings };
}

describe('LoadStableScrollHandler: while playing (alphaTab continuous rule)', () => {
  it('scrolls to the system top + scrollOffsetY at scrollSpeed when the system changes, once per system', () => {
    const { handler, calls, settings, play } = setup();
    play();
    handler.onBeatCursorUpdating(beat(20));
    handler.onBeatCursorUpdating(beat(20)); // same system: no scroll
    handler.onBeatCursorUpdating(beat(200));
    expect(calls).toEqual([
      ['y', 300 + 20 + settings.player.scrollOffsetY, settings.player.scrollSpeed],
      ['y', 300 + 200 + settings.player.scrollOffsetY, settings.player.scrollSpeed],
    ]);
  });

  it('scrolls to a new system even when it is visible (following is not changed)', () => {
    const { handler, calls, play } = setup({ innerHeight: 5000 });
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toHaveLength(1);
  });

  it('respects scrollOffsetY and scrollSpeed', () => {
    const settings = new alphaTab.Settings();
    settings.player.scrollOffsetY = -40;
    settings.player.scrollSpeed = 120;
    const { handler, calls, play } = setup({ settings });
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([['y', 300 + 20 - 40, 120]]);
  });

  it('with ScrollMode.Off never scrolls', () => {
    const settings = new alphaTab.Settings();
    settings.player.scrollMode = alphaTab.ScrollMode.Off;
    const { handler, calls, play } = setup({ settings });
    handler.onBeatCursorUpdating(beat(5000));
    handler.forceScrollTo(beat(5000));
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([]);
  });
});

describe('LoadStableScrollHandler: not playing (after a render, e.g. a load)', () => {
  it('never scrolls: a loaded score does not move the page', () => {
    const { handler, calls } = setup({ containerTop: 250, innerHeight: 720 });
    handler.onBeatCursorUpdating(beat(20)); // fully visible
    handler.onBeatCursorUpdating(beat(400)); // partly visible (250 + 410 … 810)
    handler.onBeatCursorUpdating(beat(2000)); // out of view
    expect(calls).toEqual([]);
  });

  it('a visible system counts as shown: Play moves the page only at the next system', () => {
    const { handler, calls, play } = setup();
    handler.onBeatCursorUpdating(beat(20));
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([]);
    handler.onBeatCursorUpdating(beat(200));
    expect(calls).toHaveLength(1);
  });

  it('a partly visible system counts as shown too (a borderline first system)', () => {
    const { handler, calls, play } = setup({ containerTop: 600, innerHeight: 720 });
    handler.onBeatCursorUpdating(beat(20)); // 610 … 760
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([]);
  });

  it('the window at Play decides, not the layout of the render: a system moved into view since is shown', () => {
    // The Studio removes a hint above the score when it becomes ready, after alphaTab rendered: the
    // render measured the first system below the window, Play finds it partly in the window.
    let top = 600; // container top during the render: the system (visual top 630) is below 600
    const { handler, calls, play } = setupWithTop(() => top, 600);
    handler.onBeatCursorUpdating(beat(20));
    top = 540; // the layout above the score shrank by 60 px: the system starts at 570
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([]);
    handler.onBeatCursorUpdating(beat(200)); // the next system: followed as always
    expect(calls).toHaveLength(1);
  });

  it('a system still out of the window at Play is scrolled to (the render verdict was right)', () => {
    let top = 600;
    const { handler, calls, play } = setupWithTop(() => top, 600);
    handler.onBeatCursorUpdating(beat(20)); // visual top 630: below the window
    top = 640; // the layout above grew: still below (670)
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toHaveLength(1);
  });

  it('a system out of the window is scrolled to when Play starts', () => {
    const { handler, calls, settings, play } = setup({ containerTop: 900, innerHeight: 720 });
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([]);
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([
      ['y', 300 + 20 + settings.player.scrollOffsetY, settings.player.scrollSpeed],
    ]);
  });
});

describe('LoadStableScrollHandler: scrollToCursor after playback (the user pauses)', () => {
  /** A score rendered with its first system in the window, played, then paused. */
  function playedAndPaused(options: Parameters<typeof setupWithTop>[1] = 720) {
    let top = 250;
    const h = setupWithTop(() => top, options);
    h.handler.onBeatCursorUpdating(beat(20)); // render: in the window
    h.play();
    h.handler.onBeatCursorUpdating(beat(20)); // playing on in the shown system: no scroll
    h.pause();
    return { ...h, setTop: (value: number) => (top = value) };
  }

  it('does not scroll when the cursor system is fully or partly in the window', () => {
    const { handler, calls } = playedAndPaused();
    handler.forceScrollTo(beat(20)); // fully
    expect(calls).toEqual([]);
    const again = playedAndPaused();
    again.handler.forceScrollTo(beat(400)); // partly: 660 … 810
    expect(again.calls).toEqual([]);
  });

  it('scrolls like the default when the system is below the window', () => {
    const { handler, calls, settings } = playedAndPaused();
    handler.forceScrollTo(beat(2000));
    expect(calls).toEqual([
      ['y', 300 + 2000 + settings.player.scrollOffsetY, settings.player.scrollSpeed],
    ]);
  });

  it('scrolls when the system is above the window (the user scrolled past it)', () => {
    const { handler, calls, setTop } = playedAndPaused();
    setTop(-900);
    handler.forceScrollTo(beat(20));
    expect(calls).toHaveLength(1);
  });

  it('a system in the window counts as shown: playing on in it does not scroll, the next one does', () => {
    const { handler, calls, play, pause } = setup();
    play();
    handler.onBeatCursorUpdating(beat(20)); // the first playing update: scrolls (key unknown)
    pause();
    handler.forceScrollTo(beat(20)); // visible: nothing
    play();
    handler.onBeatCursorUpdating(beat(20)); // same system: nothing
    handler.onBeatCursorUpdating(beat(400)); // next system: scrolls
    expect(calls).toHaveLength(2);
  });

  it('after a pause scrolled towards a system, Play does not scroll again once it is in the window', () => {
    const { handler, calls, play, setTop } = playedAndPaused(600);
    setTop(600); // the user scrolled: the system (visual top 630) is below the window
    handler.forceScrollTo(beat(20));
    expect(calls).toHaveLength(1);
    setTop(100); // the scroll arrived
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toHaveLength(1);
    handler.onBeatCursorUpdating(beat(200)); // the next system: followed
    expect(calls).toHaveLength(2);
  });

  it('after a pause scrolled to a system still out of the window, the next playing update scrolls again (as the default)', () => {
    const { handler, calls, play } = playedAndPaused();
    handler.forceScrollTo(beat(2000));
    play();
    handler.onBeatCursorUpdating(beat(2000));
    expect(calls).toHaveLength(2);
  });

  it('a second scrollToCursor without playback in between does not scroll (nothing moved)', () => {
    const { handler, calls } = playedAndPaused();
    handler.forceScrollTo(beat(20));
    handler.forceScrollTo(beat(2000));
    expect(calls).toEqual([]);
  });
});

describe('LoadStableScrollHandler: loading never scrolls the page', () => {
  it.each([
    ['render update, then scrollToCursor (observed in Firefox)', ['update', 'force'] as const],
    ['scrollToCursor, then render update', ['force', 'update'] as const],
  ])('after a load (%s), Play does not move the page in the shown system', (_name, order) => {
    const { handler, calls, play } = setup();
    for (const call of order) {
      if (call === 'update') handler.onBeatCursorUpdating(beat(20));
      else handler.forceScrollTo(beat(20));
    }
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([]);
    handler.onBeatCursorUpdating(beat(400));
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['render update, then scrollToCursor', ['update', 'force'] as const],
    ['scrollToCursor, then render update', ['force', 'update'] as const],
  ])(
    'a post-load scrollToCursor never scrolls, even to a system below the window (%s)',
    (_name, order) => {
      const { handler, calls, settings, play } = setup();
      for (const call of order) {
        if (call === 'update') handler.onBeatCursorUpdating(beat(2000));
        else handler.forceScrollTo(beat(2000));
      }
      expect(calls).toEqual([]);
      // Play brings a system still out of the window into view.
      play();
      handler.onBeatCursorUpdating(beat(2000));
      expect(calls).toEqual([
        ['y', 300 + 2000 + settings.player.scrollOffsetY, settings.player.scrollSpeed],
      ]);
    },
  );

  it('the Firefox case: judged below the window while loading, in the window once ready: no scroll at load, ready or Play', () => {
    let top = 600; // the loading layout: the hint above the score, the system (630) below 600
    const { handler, calls, play } = setupWithTop(() => top, 600);
    handler.onBeatCursorUpdating(beat(20)); // render while loading
    handler.forceScrollTo(beat(20)); // alphaTab's post-load scrollToCursor
    expect(calls).toEqual([]);
    top = 540; // ready: the hint is gone, the system (570) is in the window
    handler.onBeatCursorUpdating(beat(20)); // a render after ready (the order varies)
    expect(calls).toEqual([]);
    play();
    handler.onBeatCursorUpdating(beat(20));
    expect(calls).toEqual([]);
    handler.onBeatCursorUpdating(beat(200)); // following is unchanged
    expect(calls).toHaveLength(1);
  });

  it("replacing a score after playback: the new score's load does not scroll", () => {
    const { handler, calls, play, pause } = setup();
    handler.onBeatCursorUpdating(beat(20));
    play();
    handler.onBeatCursorUpdating(beat(20));
    handler.onBeatCursorUpdating(beat(400)); // followed: 1 scroll
    pause();
    // A new score: alphaTab renders it (the player stopped), then may call scrollToCursor.
    handler.onBeatCursorUpdating(beat(2000));
    handler.forceScrollTo(beat(2000));
    expect(calls).toHaveLength(1);
  });

  it('a failed load and its rollback do not scroll; the restored score plays as before', () => {
    const { handler, calls, settings, play } = setup();
    // The failing load renders nothing of its own here; the rollback renders the committed score.
    handler.forceScrollTo(beat(2000)); // a late automatic call from the failed attempt
    handler.onBeatCursorUpdating(beat(2000)); // the restored score, first system below the window
    handler.forceScrollTo(beat(2000)); // and its post-load call
    expect(calls).toEqual([]);
    play();
    handler.onBeatCursorUpdating(beat(2000));
    expect(calls).toEqual([
      ['y', 300 + 2000 + settings.player.scrollOffsetY, settings.player.scrollSpeed],
    ]);
  });
});

describe('LoadStableScrollHandler: user actions', () => {
  it('a manual scroll while paused is kept: Play continuing in the same system does not scroll back', () => {
    let top = 250;
    const { handler, calls, play, pause } = setupWithTop(() => top, 720);
    handler.onBeatCursorUpdating(beat(20));
    play();
    handler.onBeatCursorUpdating(beat(20));
    pause();
    handler.forceScrollTo(beat(20)); // the pause: in the window, nothing
    top = -900; // the user scrolled down past the system
    play();
    handler.onBeatCursorUpdating(beat(20)); // the same system: the user's scroll stays
    expect(calls).toEqual([]);
  });

  it('a seek during playback to another system is followed', () => {
    const { handler, calls, play } = setup();
    handler.onBeatCursorUpdating(beat(20));
    play();
    handler.onBeatCursorUpdating(beat(20));
    handler.onBeatCursorUpdating(beat(1200)); // the user went to a later bar
    expect(calls).toHaveLength(1);
  });
});

describe('LoadStableScrollHandler: horizontal layout (Studio view mode)', () => {
  it('without a score scroller: behaves like the default continuous handler', () => {
    const settings = new alphaTab.Settings();
    settings.display.layoutMode = alphaTab.LayoutMode.Horizontal;
    const { handler, calls, play } = setup({ settings });
    handler.forceScrollTo(beat(0, 150, 500));
    play();
    handler.onBeatCursorUpdating(beat(0, 150, 700));
    expect(calls.map(([axis]) => axis)).toEqual(['x', 'x']);
  });

  it("with the score's own scroller: scrolls it sideways, bar by bar, and never the page", () => {
    const settings = new alphaTab.Settings();
    settings.display.layoutMode = alphaTab.LayoutMode.Horizontal;
    settings.player.scrollOffsetX = -20;
    const calls: Call[] = [];
    const lefts: number[] = [];
    const api = {
      settings,
      playerState: Playing,
      container: {} as alphaTab.platform.IContainer,
      uiFacade: {
        getScrollContainer: () => ({}) as alphaTab.platform.IContainer,
        getOffset: () => ({ x: 0, y: 0, w: 0, h: 0 }) as unknown as alphaTab.rendering.Bounds,
        scrollToY: (_e: unknown, v: number, sp: number) => calls.push(['y', v, sp]),
        scrollToX: (_e: unknown, v: number, sp: number) => calls.push(['x', v, sp]),
      },
    } as unknown as ScrollApi;
    const handler = new LoadStableScrollHandler(
      api,
      { getBoundingClientRect: () => ({ top: 0 }) },
      { innerHeight: 720 },
      () => ({ scrollTo: ({ left }) => lefts.push(left) }),
    );
    handler.onBeatCursorUpdating(beat(0, 150, 10));
    handler.onBeatCursorUpdating(beat(0, 150, 10)); // the same bar: no scroll
    handler.onBeatCursorUpdating(beat(0, 150, 900));
    expect(lefts).toEqual([0, 880]); // never before the start
    expect(calls).toEqual([]);
  });
});

describe('alphaTab interface', () => {
  it("implements alphaTab's public IScrollHandler (compile-time) and disposes", () => {
    const { handler } = setup();
    const asHandler: alphaTab.IScrollHandler = handler;
    expect(() => asHandler[Symbol.dispose]()).not.toThrow();
  });
});
