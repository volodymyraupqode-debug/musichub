// The structure scan run before `JSON.parse` (S-1 duplicates, S-6 depth; structure.ts).
import { describe, expect, it } from 'vitest';
import { MHD_MAX_NESTING_DEPTH, MHD_MAX_OPEN_CONTAINERS, scanStructure } from './structure.js';

describe('scanStructure: duplicate member names', () => {
  it.each([
    ['no duplicate', '{"a":1,"b":{"a":2},"c":[{"a":1},{"a":2}]}', null],
    ['top level', '{"a":1,"a":2}', 'a'],
    ['nested object', '{"m":{"t":1,"t":2}}', 't'],
    ['object in an array', '{"l":[{"x":1},{"x":1,"x":2}]}', 'x'],
    ['escaped spelling', '{"a":1,"\\u0061":2}', 'a'],
    ['escaped quote and backslash in a name', '{"a\\"b":1,"a\\u0022b":2}', 'a"b'],
    [
      'all simple escapes',
      '{"\\b\\f\\n\\r\\t\\/\\\\":1,"\\u0008\\u000c\\u000a\\u000d\\u0009/\\u005c":2}',
      '\b\f\n\r\t/\\',
    ],
    [
      'braces, brackets, quotes and commas inside strings',
      '{"s":"{\\"a\\":1,\\"a\\":2}","t":"}],{[","u":1}',
      null,
    ],
    ['same name at different depths', '{"a":{"a":{"a":1}}}', null],
    ['__proto__ twice', '{"__proto__":1,"__proto__":2}', '__proto__'],
    ['a value equal to a name', '{"a":"a","b":"a"}', null],
    ['surrogate pair escape and literal', '{"\\ud834\\udd1e":1,"𝄞":2}', '𝄞'],
    ['whitespace everywhere', ' {\n "a" : 1 ,\n\t"a"\r: 2 } ', 'a'],
    ['the first of several duplicates', '{"a":1,"b":1,"b":2,"a":2}', 'b'],
  ])('%s', (_name, text, expected) => {
    JSON.parse(text); // only meaningful for valid JSON
    expect(scanStructure(text)).toEqual({ tooDeep: false, duplicate: expected });
  });
});

describe('scanStructure: depth (as PHP json_decode counts it)', () => {
  const arrays = (n: number) => `${'['.repeat(n)}${']'.repeat(n)}`;

  it('allows 511 open containers: depth 512', () => {
    expect(MHD_MAX_NESTING_DEPTH).toBe(512);
    expect(MHD_MAX_OPEN_CONTAINERS).toBe(511);
    expect(scanStructure(arrays(511)).tooDeep).toBe(false);
    expect(scanStructure(`${'{"a":'.repeat(511)}1${'}'.repeat(511)}`).tooDeep).toBe(false);
  });

  it('refuses 512 open containers, objects and arrays mixed', () => {
    expect(scanStructure(arrays(512)).tooDeep).toBe(true);
    expect(scanStructure(`${'{"a":['.repeat(256)}${']}'.repeat(256)}`).tooDeep).toBe(true);
  });

  it('counts only containers open at the same time, not their total', () => {
    const wide = `[${Array.from({ length: 2000 }, () => arrays(10)).join(',')}]`;
    expect(scanStructure(wide).tooDeep).toBe(false);
  });

  it('ignores brackets inside strings', () => {
    expect(scanStructure(`{"s":"${'['.repeat(5000)}"}`).tooDeep).toBe(false);
  });

  it('terminates on malformed text (unterminated string, unbalanced brackets)', () => {
    expect(scanStructure('{"a":"unterminated').tooDeep).toBe(false);
    expect(scanStructure(']]]}}}').tooDeep).toBe(false);
    expect(scanStructure('['.repeat(600)).tooDeep).toBe(true);
  });
});
