// Standard MIDI File writer (SMF 1.0; MUSIC_ENGINE.md §4.5; ADR-0002 A50). Internal. It knows MIDI
// only: no MHD, no alphaTab. The MIDI export projection (`midi-projection.ts`) builds the tracks;
// this module orders their events and writes the bytes.
//
// - Header `MThd`: length 6, format 0 or 1, the track count, the division (ticks per quarter note,
//   1–32767; SMPTE divisions are never written).
// - Track `MTrk`: events in ascending absolute tick, each with its delta time as a variable-length
//   quantity (at most 0x0FFFFFFF ticks between two events; absolute ticks are not limited); no
//   running status (every channel event carries its status byte); `End of Track`
//   (FF 2F 00) last, at `endTick` or at the last event, whichever is later.
// - Equal ticks (deterministic): events sort by `rank` (`EVENT_RANK`), then by their order in the
//   input. At one tick a note-off always comes before a note-on, so a key struck again on its own
//   end tick is never ended by the old note's note-off.
// - Text meta events are UTF-8.

/** Largest metrical division (ticks per quarter note); bit 15 set would mean SMPTE time. */
export const MAX_DIVISION = 0x7fff;
/** Largest value of a variable-length quantity (four bytes). */
export const MAX_VLQ = 0x0fffffff;
/** Microseconds per quarter note: a 24-bit value. */
export const MAX_TEMPO_US = 0xffffff;

export type SmfEvent =
  | { tick: number; type: 'trackName'; text: string }
  | { tick: number; type: 'copyright'; text: string }
  | { tick: number; type: 'tempo'; microsecondsPerQuarter: number }
  | { tick: number; type: 'timeSignature'; numerator: number; denominator: number }
  | { tick: number; type: 'keySignature'; fifths: number; minor: boolean }
  | { tick: number; type: 'controlChange'; channel: number; controller: number; value: number }
  | { tick: number; type: 'programChange'; channel: number; program: number }
  | { tick: number; type: 'noteOff'; channel: number; key: number; velocity: number }
  | { tick: number; type: 'noteOn'; channel: number; key: number; velocity: number };

export type SmfTrack = {
  events: readonly SmfEvent[];
  /** End of Track no earlier than this tick. */
  endTick: number;
};

export type SmfFile = {
  format: 0 | 1;
  division: number;
  tracks: readonly SmfTrack[];
};

/**
 * Order of events at one tick. Meta events first (the copyright notice first of all, as SMF 1.0
 * asks: "the first event in the first track chunk, at time 0"); channel set-up (bank select MSB,
 * then LSB, then the program change, as General MIDI requires; then volume and pan) before any
 * note; note-offs before the sustain pedal and the pedal before note-ons, so a note struck with the
 * pedal going down is held.
 */
export const EVENT_RANK = {
  copyright: 0,
  trackName: 1,
  timeSignature: 2,
  keySignature: 3,
  tempo: 4,
  bankSelectMsb: 5,
  bankSelectLsb: 6,
  programChange: 7,
  channelSetup: 8,
  noteOff: 9,
  sustain: 10,
  noteOn: 11,
} as const;

const BANK_SELECT_MSB = 0;
const BANK_SELECT_LSB = 32;
const SUSTAIN = 64;

function rank(event: SmfEvent): number {
  switch (event.type) {
    case 'controlChange':
      if (event.controller === BANK_SELECT_MSB) return EVENT_RANK.bankSelectMsb;
      if (event.controller === BANK_SELECT_LSB) return EVENT_RANK.bankSelectLsb;
      return event.controller === SUSTAIN ? EVENT_RANK.sustain : EVENT_RANK.channelSetup;
    default:
      return EVENT_RANK[event.type];
  }
}

export class SmfError extends Error {
  override readonly name = 'SmfError';
}

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new SmfError(message);
}

const isInt = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** A variable-length quantity: 7 bits per byte, most significant first, high bit = more bytes. */
export function vlq(value: number): number[] {
  check(isInt(value, 0, MAX_VLQ), `VLQ out of range: ${value}`);
  const bytes = [value & 0x7f];
  for (let rest = value >>> 7; rest > 0; rest >>>= 7) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
}

const utf8 = new TextEncoder();

function meta(type: number, data: readonly number[]): number[] {
  return [0xff, type, ...vlq(data.length), ...data];
}

function channelEvent(status: number, channel: number, data: readonly number[]): number[] {
  check(isInt(channel, 0, 15), `channel out of range: ${channel}`);
  for (const byte of data) check(isInt(byte, 0, 127), `data byte out of range: ${byte}`);
  return [status | channel, ...data];
}

function eventBytes(event: SmfEvent): number[] {
  switch (event.type) {
    case 'trackName':
      return meta(0x03, [...utf8.encode(event.text)]);
    case 'copyright':
      return meta(0x02, [...utf8.encode(event.text)]);
    case 'tempo': {
      const us = event.microsecondsPerQuarter;
      check(isInt(us, 1, MAX_TEMPO_US), `tempo out of range: ${us}`);
      return meta(0x51, [(us >>> 16) & 0xff, (us >>> 8) & 0xff, us & 0xff]);
    }
    case 'timeSignature': {
      const power = Math.log2(event.denominator);
      check(isInt(event.numerator, 1, 255), `numerator out of range: ${event.numerator}`);
      check(isInt(power, 0, 255), `denominator is not a power of two: ${event.denominator}`);
      // 24 MIDI clocks per metronome click (one quarter note), eight 32nds per quarter note.
      return meta(0x58, [event.numerator, power, 24, 8]);
    }
    case 'keySignature':
      check(isInt(event.fifths, -7, 7), `key signature out of range: ${event.fifths}`);
      return meta(0x59, [event.fifths & 0xff, event.minor ? 1 : 0]);
    case 'controlChange':
      return channelEvent(0xb0, event.channel, [event.controller, event.value]);
    case 'programChange':
      return channelEvent(0xc0, event.channel, [event.program]);
    case 'noteOff':
      return channelEvent(0x80, event.channel, [event.key, event.velocity]);
    case 'noteOn':
      check(event.velocity > 0, 'a note-on needs a velocity of at least 1 (0 means note-off)');
      return channelEvent(0x90, event.channel, [event.key, event.velocity]);
  }
}

/** The events of a track in file order (ascending tick, then rank, then input order). */
export function orderEvents(events: readonly SmfEvent[]): SmfEvent[] {
  return events
    .map((event, index) => ({ event, index, rank: rank(event) }))
    .sort((a, b) => a.event.tick - b.event.tick || a.rank - b.rank || a.index - b.index)
    .map(({ event }) => event);
}

function chunk(id: string, data: readonly number[]): number[] {
  const length = data.length;
  check(length <= 0xffffffff, 'a chunk longer than 4 GiB');
  return [
    ...[...id].map((char) => char.charCodeAt(0)),
    (length >>> 24) & 0xff,
    (length >>> 16) & 0xff,
    (length >>> 8) & 0xff,
    length & 0xff,
    ...data,
  ];
}

function trackBytes(track: SmfTrack): number[] {
  const data: number[] = [];
  let previous = 0;
  for (const event of orderEvents(track.events)) {
    check(Number.isSafeInteger(event.tick) && event.tick >= 0, `event tick: ${event.tick}`);
    data.push(...vlq(event.tick - previous), ...eventBytes(event));
    previous = event.tick;
  }
  check(Number.isSafeInteger(track.endTick) && track.endTick >= 0, `end tick: ${track.endTick}`);
  data.push(...vlq(Math.max(track.endTick, previous) - previous), 0xff, 0x2f, 0x00);
  return chunk('MTrk', data);
}

/** The bytes of a Standard MIDI File. Throws `SmfError` for a value MIDI cannot hold. */
export function writeSmf(file: SmfFile): Uint8Array<ArrayBuffer> {
  check(isInt(file.division, 1, MAX_DIVISION), `division out of range: ${file.division}`);
  check(file.tracks.length >= 1 && file.tracks.length <= 0xffff, 'a file needs 1–65535 tracks');
  check(file.format === 1 || file.tracks.length === 1, 'format 0 has exactly one track');
  const header = chunk('MThd', [
    0,
    file.format,
    (file.tracks.length >>> 8) & 0xff,
    file.tracks.length & 0xff,
    (file.division >>> 8) & 0xff,
    file.division & 0xff,
  ]);
  const bytes = [...header];
  for (const track of file.tracks) {
    for (const byte of trackBytes(track)) bytes.push(byte);
  }
  return new Uint8Array(bytes);
}
