import type { PlaybackLoadResult } from '@musichub/music-engine';
import type { MhdDocument } from '@musichub/music-model';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDocument } from './load-failure-seam';

const doc = (title: string) => ({ id: 'x', meta: { title } }) as unknown as MhdDocument;
const OK: PlaybackLoadResult = { ok: true, documentId: 'x', diagnostics: [] };
const controller = () => {
  const calls: string[] = [];
  return {
    calls,
    load: async (d: MhdDocument) => {
      calls.push(d.meta.title);
      return OK;
    },
  };
};

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.__MUSICHUB_TEST_LOADS__;
});

describe('loadDocument (test seam)', () => {
  it('is a pass-through without the build flag, even when the page sets the controls', async () => {
    vi.stubEnv('NEXT_PUBLIC_MUSICHUB_TEST_HOOKS', '');
    window.__MUSICHUB_TEST_LOADS__ = { fail: { Song: 'render-failed' } };
    const c = controller();
    await expect(loadDocument(c, doc('Song'))).resolves.toBe(OK);
    expect(c.calls).toEqual(['Song']);
  });

  it('is a pass-through in a test build when the page sets nothing', async () => {
    vi.stubEnv('NEXT_PUBLIC_MUSICHUB_TEST_HOOKS', '1');
    await expect(loadDocument(controller(), doc('Song'))).resolves.toBe(OK);
  });

  it('in a test build: loads for real, then reports a listed title as failed', async () => {
    vi.stubEnv('NEXT_PUBLIC_MUSICHUB_TEST_HOOKS', '1');
    window.__MUSICHUB_TEST_LOADS__ = { fail: { Song: 'render-failed' } };
    const c = controller();
    await expect(loadDocument(c, doc('Song'))).resolves.toMatchObject({
      ok: false,
      reason: 'render-failed',
    });
    expect(c.calls).toEqual(['Song']); // the real load ran
    await expect(loadDocument(c, doc('Other'))).resolves.toBe(OK);
  });

  it('in a test build: holds a gated title until the test releases it', async () => {
    vi.stubEnv('NEXT_PUBLIC_MUSICHUB_TEST_HOOKS', '1');
    let release = () => {};
    window.__MUSICHUB_TEST_LOADS__ = {
      gate: { Song: new Promise<void>((resolve) => (release = resolve)) },
    };
    let settled = false;
    const pending = loadDocument(controller(), doc('Song')).then((r) => {
      settled = true;
      return r;
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);
    release();
    await expect(pending).resolves.toBe(OK);
  });
});
