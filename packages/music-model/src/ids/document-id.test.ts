import { describe, expect, it, vi } from 'vitest';
import { DocumentIdSchema } from '../schema/document.js';
import { createDocumentIdGenerator, generateDocumentId } from './document-id.js';
import type { RandomBytesSource } from './id.js';

/** A deterministic byte source: every call fills the buffer with `fill(call)`. */
function bytesOf(fill: (call: number) => number): RandomBytesSource {
  let call = 0;
  return (bytes) => {
    bytes.fill(fill(call++));
    return bytes;
  };
}

const ZEROS = bytesOf(() => 0);
const ONES = bytesOf(() => 0xff);

/** The 48-bit timestamp of a UUIDv7. */
const timestampOf = (id: string) => Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16);
/** The 74 random bits (rand_a and rand_b without version and variant). */
function randomOf(id: string): bigint {
  const hex = id.replaceAll('-', '');
  const randA = BigInt(`0x${hex.slice(13, 16)}`);
  const randB = BigInt(`0x${hex.slice(16)}`) & ((1n << 62n) - 1n);
  return (randA << 62n) | randB;
}

describe('createDocumentIdGenerator', () => {
  it('formats the RFC 9562 example timestamp with zero and all-one random bits', () => {
    const at = 0x017f22e279b0; // RFC 9562 Appendix A.6: 2022-02-22 19:22:22 UTC
    expect(createDocumentIdGenerator({ now: () => at, randomBytes: ZEROS })()).toBe(
      '017f22e2-79b0-7000-8000-000000000000',
    );
    expect(createDocumentIdGenerator({ now: () => at, randomBytes: ONES })()).toBe(
      '017f22e2-79b0-7fff-bfff-ffffffffffff',
    );
  });

  it('places the version and the variant and passes DocumentIdSchema', () => {
    for (const fill of [0x00, 0x5a, 0xa5, 0xff]) {
      const id = createDocumentIdGenerator({
        now: () => 1_700_000_000_000,
        randomBytes: bytesOf(() => fill),
      })();
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(DocumentIdSchema.safeParse(id).success).toBe(true);
      expect(timestampOf(id)).toBe(1_700_000_000_000);
    }
  });

  it('encodes the timestamp at both ends of the 48-bit range', () => {
    expect(createDocumentIdGenerator({ now: () => 0, randomBytes: ZEROS })()).toBe(
      '00000000-0000-7000-8000-000000000000',
    );
    expect(createDocumentIdGenerator({ now: () => 2 ** 48 - 1, randomBytes: ZEROS })()).toBe(
      'ffffffff-ffff-7000-8000-000000000000',
    );
  });

  it('is deterministic for the same sources', () => {
    const make = () => {
      let t = 1_000;
      const generate = createDocumentIdGenerator({
        now: () => t++,
        randomBytes: bytesOf((c) => c * 37),
      });
      return Array.from({ length: 5 }, () => generate());
    };
    expect(make()).toEqual(make());
  });

  it('orders ids by timestamp, also when a later millisecond draws smaller random bits', () => {
    const times = [10, 11, 500, 2 ** 40];
    let i = 0;
    const generate = createDocumentIdGenerator({
      now: () => times[i++] ?? 0,
      randomBytes: bytesOf((call) => 0xff - call * 0x40), // decreasing random bits
    });
    const ids = times.map(() => generate());
    expect([...ids].sort()).toEqual(ids);
    expect(ids.map(timestampOf)).toEqual(times);
  });

  it('increments the random bits within one millisecond (strictly increasing, unique)', () => {
    const generate = createDocumentIdGenerator({ now: () => 42, randomBytes: bytesOf(() => 0x11) });
    const ids = Array.from({ length: 1000 }, () => generate());
    expect(new Set(ids).size).toBe(1000);
    expect([...ids].sort()).toEqual(ids);
    expect(ids.every((id) => timestampOf(id) === 42)).toBe(true);
    expect(randomOf(ids[1] ?? '') - randomOf(ids[0] ?? '')).toBe(1n);
    for (const id of ids) expect(DocumentIdSchema.safeParse(id).success).toBe(true);
  });

  it('keeps its last time when the clock goes back', () => {
    const times = [1_000, 900, 1_000, 1_001];
    let i = 0;
    const generate = createDocumentIdGenerator({ now: () => times[i++] ?? 0, randomBytes: ZEROS });
    const ids = times.map(() => generate());
    expect(ids.map(timestampOf)).toEqual([1_000, 1_000, 1_000, 1_001]);
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(4);
  });

  it('moves to the next millisecond when the random bits overflow', () => {
    const generate = createDocumentIdGenerator({ now: () => 7, randomBytes: ONES });
    const first = generate();
    const second = generate();
    expect(first).toBe('00000000-0007-7fff-bfff-ffffffffffff');
    expect(timestampOf(second)).toBe(8);
    expect(second > first).toBe(true);
    expect(DocumentIdSchema.safeParse(second).success).toBe(true);
  });

  it('floors a fractional time', () => {
    const id = createDocumentIdGenerator({ now: () => 1234.9, randomBytes: ZEROS })();
    expect(timestampOf(id)).toBe(1234);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 48])(
    'rejects the time %s with a RangeError',
    (value) => {
      const generate = createDocumentIdGenerator({ now: () => value, randomBytes: ZEROS });
      expect(() => generate()).toThrow(RangeError);
    },
  );

  it('fails when the last possible id is used up', () => {
    const generate = createDocumentIdGenerator({ now: () => 2 ** 48 - 1, randomBytes: ONES });
    generate();
    expect(() => generate()).toThrow(RangeError);
  });

  it('draws 10 random bytes only for a new millisecond', () => {
    const randomBytes = vi.fn<RandomBytesSource>((bytes) => bytes.fill(0));
    let t = 5;
    const generate = createDocumentIdGenerator({ now: () => t, randomBytes });
    generate();
    generate();
    t = 6;
    generate();
    expect(randomBytes).toHaveBeenCalledTimes(2);
    expect(randomBytes.mock.calls[0]?.[0]).toHaveLength(10);
  });
});

describe('generateDocumentId', () => {
  it('returns valid, unique, ordered UUIDv7 ids from Date.now and Web Crypto', () => {
    const before = Date.now();
    const ids = Array.from({ length: 10_000 }, () => generateDocumentId());
    const after = Date.now();
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
    for (const id of ids) expect(DocumentIdSchema.safeParse(id).success).toBe(true);
    expect(timestampOf(ids[0] ?? '')).toBeGreaterThanOrEqual(before);
    expect(timestampOf(ids[0] ?? '')).toBeLessThanOrEqual(after + 1);
  });

  it('uses crypto.getRandomValues, not Math.random', () => {
    const random = vi.spyOn(Math, 'random');
    const webCrypto = (
      globalThis as unknown as { crypto: { getRandomValues(bytes: Uint8Array): Uint8Array } }
    ).crypto;
    const getRandomValues = vi.spyOn(webCrypto, 'getRandomValues');
    const now = vi.spyOn(Date, 'now').mockReturnValue(2 ** 47); // a new millisecond: new random bits
    generateDocumentId();
    expect(random).not.toHaveBeenCalled();
    expect(getRandomValues).toHaveBeenCalled();
    now.mockRestore();
    getRandomValues.mockRestore();
    random.mockRestore();
  });
});
