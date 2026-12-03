import { themeNames } from '@musichub/design-tokens';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DARK_QUERY, DEFAULT_THEME, THEME_SCRIPT, THEMES } from './theme';

/** A matchMedia stub whose `matches` and change listeners the test controls. */
function stubMatchMedia(initial: boolean) {
  const listeners: (() => void)[] = [];
  const query = {
    matches: initial,
    media: DARK_QUERY,
    addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
  };
  const matchMedia = vi.fn(() => query);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    change(matches: boolean) {
      query.matches = matches;
      for (const listener of listeners) listener();
    },
  };
}

const run = () => new Function(THEME_SCRIPT)();

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
});

describe('theme', () => {
  it('uses exactly the token package themes; the server and no-JS fallback is light', () => {
    expect([...THEMES]).toEqual([...themeNames]);
    expect(DEFAULT_THEME).toBe('light');
  });

  it('applies the system setting: dark', () => {
    const media = stubMatchMedia(true);
    run();
    expect(media.matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('applies the system setting: light, and follows later system changes', () => {
    const media = stubMatchMedia(false);
    run();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    media.change(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    media.change(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('leaves the server theme when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    document.documentElement.setAttribute('data-theme', DEFAULT_THEME);
    run();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
