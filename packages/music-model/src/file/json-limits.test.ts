// JSON number and nesting limits (owner decisions S-5 and S-6 of 2026-12-16, ADR-0002 A57;
// MUSIC_ENGINE.md §3.4b). Extension values are open JSON (M12), with two limits that keep every
// reader in agreement:
// - S-5: an extension number that is an integer outside ±(2^53 − 1) is refused
//   (`extension-number-unsafe`), because IEEE-754 readers (JavaScript) would change it;
// - S-6: the nesting depth is at most 512 as PHP's `json_decode` counts it — at most 511 arrays and
//   objects inside each other, the root object included. The reader refuses deeper files before
//   parsing (`too-deep`), the validator refuses deeper documents (`nesting-too-deep`).
// Unchanged: a number that overflows to Infinity is refused; −0 and 1.0 are written as 0 and 1.
// These cases replace the 2026-12-16 characterization of the earlier behaviour.
import { describe, expect, it } from 'vitest';
import type { MhdDocument } from '../schema/document.js';
import { fixture } from '../test-support/file-cases.js';
import { ISSUE_CODES } from '../validate/issues.js';
import { validateDocument } from '../validate/validate-document.js';
import { parseDocument } from './parse.js';
import { serializeDocument } from './serialize.js';
import { MHD_MAX_NESTING_DEPTH } from './structure.js';

const BASE = (() => {
  const written = serializeDocument(fixture('guitar-basic'));
  if (!written.ok) throw new Error(written.error.message);
  return written.text.trimEnd();
})();
/** The fixture's canonical text with `extensions` set to raw JSON text. */
const withExtensions = (raw: string) => `${BASE.slice(0, -1)},"extensions":${raw}}\n`;
const rewritten = (text: string): string => {
  const read = parseDocument(text);
  if (!read.ok) throw new Error(JSON.stringify(read.error));
  const written = serializeDocument(read.document);
  if (!written.ok) throw new Error(written.error.message);
  return written.text;
};
const extensionsOf = (text: string) => text.slice(text.indexOf('"extensions":'), -2);
const issueCodes = (text: string) => {
  const read = parseDocument(text);
  return read.ok ? [] : (read.error.issues ?? []).map((issue) => issue.code);
};

describe('S-5: extension numbers', () => {
  it('keeps every integer within ±(2^53 − 1) exactly, and non-integers as JSON.stringify writes them', () => {
    const raw = '{"acme.n":[9007199254740991,-9007199254740991,0,1,123456789,0.5,1e-7,1.5e-300]}';
    expect(extensionsOf(rewritten(withExtensions(raw)))).toBe(`"extensions":${raw}`);
  });

  it.each([
    ['2^53', '9007199254740992'],
    ['2^53 + 1 (read as 2^53)', '9007199254740993'],
    ['minus 2^53', '-9007199254740992'],
    ['1e21', '1e21'],
    ['a large exponent', '1.5e300'],
  ])('refuses %s with extension-number-unsafe at its path', (_name, number) => {
    const read = parseDocument(withExtensions(`{"acme.n":{"deep":[1,${number}]}}`));
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.error.code).toBe('invalid-document');
    expect(read.error.issues).toEqual([
      expect.objectContaining({
        code: ISSUE_CODES.extensionNumberUnsafe,
        path: ['extensions', 'acme.n', 'deep', 1],
        severity: 'error',
      }),
    ]);
  });

  it('the writer refuses an unsafe integer too (the canonical form never contains one)', () => {
    const doc = fixture('guitar-basic');
    doc.extensions = { 'acme.n': 2 ** 60 };
    const written = serializeDocument(doc);
    expect(written.ok).toBe(false);
    expect(!written.ok && written.error.issues?.map((i) => i.code)).toEqual([
      ISSUE_CODES.extensionNumberUnsafe,
    ]);
  });

  it('reports at most 20 unsafe numbers', () => {
    const raw = `{"acme.n":[${Array.from({ length: 50 }, () => '1e30').join(',')}]}`;
    expect(issueCodes(withExtensions(raw))).toHaveLength(20);
  });

  it('still refuses a number that overflows to Infinity, as before', () => {
    const read = parseDocument(withExtensions('{"acme.n":1e400}'));
    expect(!read.ok && read.error.code).toBe('invalid-document');
  });

  it('writes −0 and 1.0 in their shortest JSON form (0 and 1), as before (A56)', () => {
    expect(extensionsOf(rewritten(withExtensions('{"acme.n":[-0,-0.0,1.0,1e2]}')))).toBe(
      '"extensions":{"acme.n":[0,0,1,100]}',
    );
  });

  it('refuses a lone surrogate written as an escape (M3), as PHP json_decode does', () => {
    expect(issueCodes(withExtensions('{"acme.t":"\\ud800"}'))).toContain(
      ISSUE_CODES.textNotWellFormed,
    );
  });
});

describe('S-6: nesting depth at most 512 (as PHP json_decode counts it)', () => {
  // The extension value sits inside two objects (the document and `extensions`): with n nested
  // arrays in it, the file nests n + 2 containers.
  const nested = (arrays: number) => `{"acme.deep":${'['.repeat(arrays)}${']'.repeat(arrays)}}`;

  it('is 512', () => {
    expect(MHD_MAX_NESTING_DEPTH).toBe(512);
  });

  it('opens 511 nested containers (509 arrays in an extension) and rewrites them unchanged', () => {
    const raw = nested(509);
    expect(extensionsOf(rewritten(withExtensions(raw)))).toBe(`"extensions":${raw}`);
  });

  it('refuses 512 nested containers before parsing, with too-deep', () => {
    expect(parseDocument(withExtensions(nested(510)))).toEqual({
      ok: false,
      error: {
        code: 'too-deep',
        message: 'The file is nested more than 512 levels deep and cannot be opened.',
      },
    });
  });

  it('refuses 20 000 levels and malformed deep text the same way, without throwing', () => {
    expect(() => parseDocument(withExtensions(nested(20_000)))).not.toThrow();
    const deep = parseDocument(withExtensions(nested(20_000)));
    expect(!deep.ok && deep.error.code).toBe('too-deep');
    const unclosed = parseDocument('['.repeat(1000));
    expect(!unclosed.ok && unclosed.error.code).toBe('too-deep');
  });

  it('the validator and the writer refuse a deeper in-memory document with nesting-too-deep', () => {
    const doc: MhdDocument = fixture('guitar-basic');
    let value: unknown = [];
    for (let d = 1; d < 510; d++) value = [value]; // 510 arrays: 512 containers in all
    doc.extensions = { 'acme.deep': value } as MhdDocument['extensions'];
    const result = validateDocument(doc);
    expect(result.valid).toBe(false);
    expect(result.issues.map((i) => i.code)).toEqual([ISSUE_CODES.nestingTooDeep]);
    const written = serializeDocument(doc);
    expect(!written.ok && written.error.code).toBe('invalid-document');
  });

  it('the validator accepts exactly 511 nested containers', () => {
    const doc: MhdDocument = fixture('guitar-basic');
    let value: unknown = [];
    for (let d = 1; d < 509; d++) value = [value]; // 509 arrays
    doc.extensions = { 'acme.deep': value } as MhdDocument['extensions'];
    expect(validateDocument(doc).valid).toBe(true);
  });

  it('a cyclic extension value is still reported as not JSON, not as too deep', () => {
    const doc: MhdDocument = fixture('guitar-basic');
    const cycle: unknown[] = [];
    cycle.push(cycle);
    doc.extensions = { 'acme.cycle': cycle } as unknown as MhdDocument['extensions'];
    const codes = validateDocument(doc).issues.map((i) => i.code);
    expect(codes).not.toContain(ISSUE_CODES.nestingTooDeep);
    expect(codes.length).toBeGreaterThan(0);
  });
});
