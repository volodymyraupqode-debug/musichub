import { describe, expect, it } from 'vitest';
import { createReplacementCoordinator } from './replacement';

type S = { name: string };
const session = (name: string): S => ({ name });

/** A coordinator with `name` committed through a successful load. */
function committedWith(name: string) {
  const c = createReplacementCoordinator<S>();
  const t = c.begin();
  c.beforePlayerLoad(t, () => null);
  c.commit(t);
  return { c, name };
}

describe('createReplacementCoordinator: latest request wins, one committed fallback', () => {
  it('starts with nothing committed; a failure is the failed state', () => {
    const c = createReplacementCoordinator<S>();
    expect(c.clean).toBe(false);
    expect(c.hasCommitted).toBe(false);
    const t = c.begin();
    expect(c.onFailure(t)).toEqual({ kind: 'fail' });
  });

  it('a newer attempt makes every older one stale: no step of the older one is accepted', () => {
    const c = createReplacementCoordinator<S>();
    const first = c.begin();
    const second = c.begin();
    expect(c.isCurrent(first)).toBe(false);
    expect(c.isCurrent(second)).toBe(true);
    expect(c.beforePlayerLoad(first, () => session('x'))).toBe(false);
    expect(c.onFailure(first)).toBeNull();
    expect(c.commit(first)).toBe(false);
    expect(c.restored(first)).toBe(false);
    expect(c.lost(first)).toBe(false);
    expect(c.hasCommitted).toBe(false);
  });

  it('commits exactly once per attempt and drops the fallback', () => {
    const { c } = committedWith('A');
    expect(c.clean).toBe(true);
    const t = c.begin();
    c.beforePlayerLoad(t, () => session('A'));
    expect(c.clean).toBe(false);
    expect(c.commit(t)).toBe(true);
    expect(c.clean).toBe(true);
    // A second failure of an attempt that already committed keeps the (new) committed score.
    expect(c.onFailure(t)).toEqual({ kind: 'keep' });
  });

  it('a failure before the player is touched keeps the committed score', () => {
    const { c } = committedWith('A');
    const t = c.begin();
    expect(c.onFailure(t)).toEqual({ kind: 'keep' });
    expect(c.clean).toBe(true);
  });

  it('a failed player load restores the fallback captured when the player was first touched', () => {
    const { c } = committedWith('A');
    const t = c.begin();
    let captures = 0;
    c.beforePlayerLoad(t, () => {
      captures++;
      return session('A');
    });
    expect(c.onFailure(t)).toEqual({ kind: 'restore', fallback: session('A') });
    expect(c.restored(t)).toBe(true);
    expect(c.clean).toBe(true);
    expect(captures).toBe(1);
  });

  it('D-1: a file that fails while another replacement is loading restores the committed score', () => {
    const { c } = committedWith('A');
    const loading = c.begin();
    c.beforePlayerLoad(loading, () => session('A')); // B is in the player
    const broken = c.begin(); // a newer file fails while B loads
    expect(c.onFailure(broken)).toEqual({ kind: 'restore', fallback: session('A') });
    expect(c.onFailure(loading)).toBeNull(); // B's late result is stale
  });

  it('a newer attempt inherits the fallback instead of capturing the uncommitted player content', () => {
    const { c } = committedWith('A');
    const b = c.begin();
    c.beforePlayerLoad(b, () => session('A'));
    const d = c.begin();
    let captured = false;
    c.beforePlayerLoad(d, () => {
      captured = true;
      return session('B (not committed)');
    });
    expect(captured).toBe(false);
    expect(c.onFailure(d)).toEqual({ kind: 'restore', fallback: session('A') });
  });

  it('a failure during a restore restores the same fallback again; the old restore is stale', () => {
    const { c } = committedWith('A');
    const x = c.begin();
    c.beforePlayerLoad(x, () => session('A'));
    expect(c.onFailure(x)).toEqual({ kind: 'restore', fallback: session('A') }); // restore runs
    const y = c.begin(); // a broken file during the restore
    expect(c.onFailure(y)).toEqual({ kind: 'restore', fallback: session('A') });
    expect(c.restored(x)).toBe(false);
    expect(c.restored(y)).toBe(true);
    expect(c.clean).toBe(true);
  });

  it('a successful newer attempt during a restore commits; the fallback is gone', () => {
    const { c } = committedWith('A');
    const x = c.begin();
    c.beforePlayerLoad(x, () => session('A'));
    c.onFailure(x);
    const z = c.begin();
    c.beforePlayerLoad(z, () => session('never'));
    expect(c.commit(z)).toBe(true);
    const w = c.begin();
    expect(c.onFailure(w)).toEqual({ kind: 'keep' });
  });

  it('a restore that fails loses the committed score: later failures are the failed state', () => {
    const { c } = committedWith('A');
    const x = c.begin();
    c.beforePlayerLoad(x, () => session('A'));
    c.onFailure(x);
    expect(c.lost(x)).toBe(true);
    expect(c.hasCommitted).toBe(false);
    expect(c.onFailure(c.begin())).toEqual({ kind: 'fail' });
  });

  it('nothing committed and the player touched: a failure is the failed state (no fallback)', () => {
    const c = createReplacementCoordinator<S>();
    const t = c.begin();
    c.beforePlayerLoad(t, () => session('none'));
    expect(c.onFailure(t)).toEqual({ kind: 'fail' });
  });

  it('invalidateAll makes pending attempts stale but later attempts work (StrictMode remount)', () => {
    const { c } = committedWith('A');
    const pending = c.begin();
    c.invalidateAll();
    expect(c.isCurrent(pending)).toBe(false);
    const next = c.begin();
    expect(c.isCurrent(next)).toBe(true);
    expect(c.onFailure(next)).toEqual({ kind: 'keep' });
  });
});
