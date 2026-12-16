// JSON number and nesting limits at the file layer: a characterization of the CURRENT behaviour
// (docs/audits/2026-12-16-mhd-v1-stability-readiness.md §6). Extension values are open JSON (M12),
// but MusicHub reads them with `JSON.parse` (IEEE-754 doubles) and validates them recursively, so:
// - an integer outside ±(2^53 − 1) opens and is rewritten as the nearest double (a silent change);
// - a number that overflows to Infinity is refused (extension values must be finite JSON);
// - −0 is rewritten as 0 (writer choice, A56);
// - very deep nesting is refused, but the depth where that starts depends on the JavaScript
//   engine's stack (≈ 1 700 levels in Node 26), and the error code is `migration-failed`.
// None of this is an approved contract rule yet; these tests pin it so a decision changes it on
// purpose. Depths below are far from the engine-dependent boundary.
import { describe, expect, it } from 'vitest';
import type { MhdDocument } from '../schema/document.js';
import { fixture } from '../test-support/file-cases.js';
import { parseDocument } from './parse.js';
import { serializeDocument } from './serialize.js';

const BASE = (() => {
  const written = serializeDocument(fixture('guitar-basic'));
  if (!written.ok) throw new Error(written.error.message);
  return written.text.trimEnd();
})();
/** The fixture's canonical text with `extensions` set to raw JSON text. */
const withExtensions = (raw: string) => `${BASE.slice(0, -1)},"extensions":${raw}}\n`;
const rewritten = (text: string): string => {
  const read = parseDocument(text);
  if (!read.ok) throw new Error(read.error.message);
  const written = serializeDocument(read.document);
  if (!written.ok) throw new Error(written.error.message);
  return written.text;
};
const extensionsOf = (text: string) => text.slice(text.indexOf('"extensions":'), -2);

describe('JSON number limits in extensions (current behaviour; no approved rule yet)', () => {
  it('keeps every integer within ±(2^53 − 1) exactly', () => {
    const raw = '{"acme.n":[9007199254740991,-9007199254740991,0,1,123456789]}';
    expect(extensionsOf(rewritten(withExtensions(raw)))).toBe(`"extensions":${raw}`);
  });

  it('rewrites an integer above 2^53 as the nearest double: the value changes silently', () => {
    const text = rewritten(withExtensions('{"acme.n":9007199254740993}'));
    expect(extensionsOf(text)).toBe('"extensions":{"acme.n":9007199254740992}');
  });

  it('refuses a number that overflows to Infinity', () => {
    const read = parseDocument(withExtensions('{"acme.n":1e400}'));
    expect(read.ok).toBe(false);
    expect(!read.ok && read.error.code).toBe('invalid-document');
  });

  it('rewrites −0 and 1.0 in their shortest JSON form (0 and 1)', () => {
    expect(extensionsOf(rewritten(withExtensions('{"acme.n":[-0,-0.0,1.0,1e2]}')))).toBe(
      '"extensions":{"acme.n":[0,0,1,100]}',
    );
  });

  it('refuses a lone surrogate written as an escape (M3), as PHP json_decode does', () => {
    const read = parseDocument(withExtensions('{"acme.t":"\\ud800"}'));
    expect(read.ok).toBe(false);
    expect(!read.ok && read.error.issues?.some((i) => i.code === 'text-not-well-formed')).toBe(
      true,
    );
  });
});

describe('nesting depth in extensions (current behaviour; no approved maximum)', () => {
  const nested = (depth: number) => `{"acme.deep":${'['.repeat(depth)}${']'.repeat(depth)}}`;

  it('opens and rewrites 600 levels unchanged (deeper than PHP json_decode’s default 512)', () => {
    const raw = nested(600);
    expect(extensionsOf(rewritten(withExtensions(raw)))).toBe(`"extensions":${raw}`);
  });

  it('refuses 20 000 levels without throwing; the code is migration-failed (misleading)', () => {
    let result: ReturnType<typeof parseDocument> | undefined;
    expect(() => {
      result = parseDocument(withExtensions(nested(20_000)));
    }).not.toThrow();
    expect(result?.ok).toBe(false);
    expect(result && !result.ok && result.error.code).toBe('migration-failed');
  });

  it('the canonical writer refuses a document it cannot validate at that depth', () => {
    const doc: MhdDocument = fixture('guitar-basic');
    let value: unknown = [];
    for (let d = 0; d < 20_000; d++) value = [value];
    doc.extensions = { 'acme.deep': value } as MhdDocument['extensions'];
    const written = serializeDocument(doc);
    expect(written.ok).toBe(false);
  });
});
