/**
 * Document ids: lowercase UUIDv7 (RFC 9562 §5.7; DATABASE.md §1, `DocumentIdSchema`). A client
 * creates one for a new document (an import, a new composition) before the server knows it.
 *
 * Layout: 48-bit Unix time in milliseconds, version 7, then 74 bits (`rand_a` and `rand_b`) that
 * are random for a new millisecond. Ids of one generator are strictly increasing (RFC 9562 §6.2,
 * method 3, monotonic random): when the time does not advance (the same millisecond, or a clock
 * that went back), the generator keeps its last time and increments the last 74 bits by one, and
 * moves to the next millisecond when they overflow.
 */
import type { RandomBytesSource } from './id.js';
import { webCryptoSource } from './id.js';

/** Milliseconds since the Unix epoch (same contract as `Date.now`). */
export type MillisecondTimeSource = () => number;

const MAX_TIMESTAMP = 2 ** 48 - 1;
const RANDOM_BITS = 74n;
const RANDOM_MASK = (1n << RANDOM_BITS) - 1n;
const RANDOM_BYTES = 10; // 80 bits, masked to 74

function randomField(randomBytes: RandomBytesSource): bigint {
  const bytes = randomBytes(new Uint8Array(RANDOM_BYTES));
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value & RANDOM_MASK;
}

function format(timestamp: number, random: bigint): string {
  const time = timestamp.toString(16).padStart(12, '0');
  const randA = (random >> 62n).toString(16).padStart(3, '0'); // 12 bits
  const randB = random & ((1n << 62n) - 1n); // 62 bits
  const variant = ((randB >> 48n) | 0x8000n).toString(16); // 0b10 + the top 14 bits
  const node = (randB & ((1n << 48n) - 1n)).toString(16).padStart(12, '0');
  return `${time.slice(0, 8)}-${time.slice(8)}-7${randA}-${variant}-${node}`;
}

/**
 * Creates a document id generator over a time source and a random byte source. Use it to inject a
 * platform source or deterministic sources in tests. The time must be a non-negative integer
 * below 2^48 (fractions are floored); anything else throws a `RangeError`.
 */
export function createDocumentIdGenerator(options: {
  now: MillisecondTimeSource;
  randomBytes: RandomBytesSource;
}): () => string {
  const { now, randomBytes } = options;
  let lastTimestamp = -1;
  let lastRandom = 0n;
  return () => {
    const raw = now();
    if (!Number.isFinite(raw) || raw < 0 || raw > MAX_TIMESTAMP) {
      throw new RangeError(`The time source returned ${String(raw)}, not a UUIDv7 timestamp`);
    }
    const timestamp = Math.floor(raw);
    if (timestamp > lastTimestamp) {
      lastTimestamp = timestamp;
      lastRandom = randomField(randomBytes);
    } else if (lastRandom < RANDOM_MASK) {
      lastRandom += 1n;
    } else {
      if (lastTimestamp >= MAX_TIMESTAMP) {
        throw new RangeError('No UUIDv7 is left after the last possible timestamp');
      }
      lastTimestamp += 1;
      lastRandom = randomField(randomBytes);
    }
    return format(lastTimestamp, lastRandom);
  };
}

let defaultGenerator: (() => string) | undefined;

/**
 * Generates a new document id (lowercase UUIDv7) from `Date.now` and the platform Web Crypto API
 * (`crypto.getRandomValues`).
 */
export function generateDocumentId(): string {
  defaultGenerator ??= createDocumentIdGenerator({
    now: () => Date.now(),
    randomBytes: webCryptoSource(),
  });
  return defaultGenerator();
}
