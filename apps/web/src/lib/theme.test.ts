import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES } from './theme';
import { themeNames } from '@musichub/design-tokens';

describe('theme', () => {
  it('uses exactly the token package themes', () => {
    expect([...THEMES]).toEqual([...themeNames]);
  });

  it('renders the light theme by default (owner decision 2026-12-03)', () => {
    expect(DEFAULT_THEME).toBe('light');
  });
});
