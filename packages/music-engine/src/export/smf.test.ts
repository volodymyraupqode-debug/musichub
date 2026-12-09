// The Standard MIDI File writer (MUSIC_ENGINE.md §4.5; ADR-0002 A50). Expected bytes are written
// out by hand from the SMF 1.0 specification, not produced by the writer.
import { describe, expect, it } from 'vitest';
import { EVENT_RANK, SmfError, orderEvents, vlq, writeSmf, type SmfEvent } from './smf.js';

const hex = (bytes: Uint8Array | number[]) =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join(' ');

describe('variable-length quantities', () => {
  it.each([
    [0, [0x00]],
    [0x40, [0x40]],
    [0x7f, [0x7f]],
    [0x80, [0x81, 0x00]],
    [0x2000, [0xc0, 0x00]],
    [0x3fff, [0xff, 0x7f]],
    [0x4000, [0x81, 0x80, 0x00]],
    [0x1fffff, [0xff, 0xff, 0x7f]],
    [0x200000, [0x81, 0x80, 0x80, 0x00]],
    [0x0fffffff, [0xff, 0xff, 0xff, 0x7f]],
  ])('%i is written as the specification example', (value, bytes) => {
    expect(vlq(value)).toEqual(bytes);
  });

  it.each([-1, 0x10000000, 1.5, Number.NaN])('%s is refused', (value) => {
    expect(() => vlq(value)).toThrow(SmfError);
  });
});

describe('file structure', () => {
  it('writes the header, a track chunk with its length and End of Track at the end tick', () => {
    const bytes = writeSmf({
      format: 1,
      division: 960,
      tracks: [
        { events: [{ tick: 0, type: 'trackName', text: 'A' }], endTick: 3840 },
        {
          events: [
            { tick: 0, type: 'noteOn', channel: 0, key: 60, velocity: 100 },
            { tick: 960, type: 'noteOff', channel: 0, key: 60, velocity: 64 },
          ],
          endTick: 0, // earlier than the last event: End of Track follows the last event
        },
      ],
    });
    expect(hex(bytes)).toBe(
      [
        '4d 54 68 64 00 00 00 06 00 01 00 02 03 c0', // MThd, 6, format 1, 2 tracks, 960
        '4d 54 72 6b 00 00 00 0a', // MTrk, 10 bytes
        '00 ff 03 01 41', // track name "A"
        '9e 00 ff 2f 00', // End of Track after 3840 ticks (0x1e00 → 9e 00)
        '4d 54 72 6b 00 00 00 0d', // MTrk, 13 bytes
        '00 90 3c 64', // note-on, no running status
        '87 40 80 3c 40', // 960 ticks (0x3c0 → 87 40), note-off velocity 64
        '00 ff 2f 00',
      ].join(' '),
    );
  });

  it('writes tempo, time and key signatures and UTF-8 text with a variable-length meta length', () => {
    const long = 'é'.repeat(70); // 140 bytes: a two-byte length
    const bytes = writeSmf({
      format: 0,
      division: 480,
      tracks: [
        {
          events: [
            { tick: 0, type: 'tempo', microsecondsPerQuarter: 500_000 },
            { tick: 0, type: 'timeSignature', numerator: 6, denominator: 8 },
            { tick: 0, type: 'keySignature', fifths: -3, minor: true },
            { tick: 0, type: 'copyright', text: long },
          ],
          endTick: 0,
        },
      ],
    });
    const text = hex(bytes);
    expect(text).toContain('00 ff 51 03 07 a1 20'); // 500000 µs
    expect(text).toContain('00 ff 58 04 06 03 18 08'); // 6/8: 2^3, 24 clocks, 8 32nds
    expect(text).toContain('00 ff 59 02 fd 01'); // three flats, minor
    expect(text).toContain(`00 ff 02 81 0c ${'c3 a9 '.repeat(70).trim()}`);
    expect(text.slice(0, 41)).toBe('4d 54 68 64 00 00 00 06 00 00 00 01 01 e0');
  });

  it('is byte-identical for equal input', () => {
    const file = {
      format: 1 as const,
      division: 960,
      tracks: [{ events: [{ tick: 5, type: 'trackName' as const, text: 'x' }], endTick: 10 }],
    };
    expect(writeSmf(file)).toEqual(writeSmf(structuredClone(file)));
  });
});

describe('long timelines', () => {
  it('absolute ticks beyond a four-byte VLQ are fine; only the delta between events is limited', () => {
    const far = 0x0fffffff + 1000; // 268 436 455: past what one delta can hold
    const bytes = writeSmf({
      format: 0,
      division: 960,
      tracks: [
        {
          events: [
            { tick: 0x0ffffff0, type: 'noteOn', channel: 0, key: 60, velocity: 90 },
            { tick: far, type: 'noteOff', channel: 0, key: 60, velocity: 64 },
          ],
          endTick: far,
        },
      ],
    });
    expect(hex(bytes.slice(22))).toBe(
      // 0x0ffffff0 → ff ff ff 70; delta 1015 = 7 × 128 + 119 → 87 77
      ['ff ff ff 70 90 3c 5a', '87 77 80 3c 40', '00 ff 2f 00'].join(' '),
    );
  });

  it('a gap longer than one delta can hold is refused, never written wrong', () => {
    expect(() =>
      writeSmf({
        format: 0,
        division: 960,
        tracks: [{ events: [{ tick: 0, type: 'trackName', text: 'x' }], endTick: 0x10000000 }],
      }),
    ).toThrow(SmfError);
  });
});

describe('event order at one tick', () => {
  const at = (type: SmfEvent['type'], extra: object = {}): SmfEvent =>
    ({ tick: 0, type, channel: 0, key: 60, velocity: 90, ...extra }) as SmfEvent;

  it('note-off before the pedal before note-on; bank select before program before volume', () => {
    const events: SmfEvent[] = [
      at('noteOn'),
      { tick: 0, type: 'controlChange', channel: 0, controller: 64, value: 127 },
      at('noteOff', { velocity: 64 }),
      { tick: 0, type: 'controlChange', channel: 0, controller: 7, value: 100 },
      { tick: 0, type: 'programChange', channel: 0, program: 5 },
      { tick: 0, type: 'controlChange', channel: 0, controller: 32, value: 0 },
      { tick: 0, type: 'controlChange', channel: 0, controller: 0, value: 0 },
      { tick: 0, type: 'tempo', microsecondsPerQuarter: 500_000 },
      { tick: 0, type: 'trackName', text: 't' },
      { tick: 0, type: 'copyright', text: 'c' },
    ];
    expect(
      orderEvents(events).map((e) => (e.type === 'controlChange' ? `cc${e.controller}` : e.type)),
    ).toEqual([
      'copyright', // SMF 1.0: the first event of the first track
      'trackName',
      'tempo',
      'cc0',
      'cc32',
      'programChange',
      'cc7',
      'noteOff',
      'cc64',
      'noteOn',
    ]);
    expect(EVENT_RANK.noteOff).toBeLessThan(EVENT_RANK.noteOn);
  });

  it('a key struck again on its own end tick: the old note-off is written first', () => {
    const bytes = writeSmf({
      format: 0,
      division: 960,
      tracks: [
        {
          events: [
            { tick: 960, type: 'noteOn', channel: 1, key: 62, velocity: 80 },
            { tick: 960, type: 'noteOff', channel: 1, key: 62, velocity: 64 },
            { tick: 0, type: 'noteOn', channel: 1, key: 62, velocity: 80 },
            { tick: 1920, type: 'noteOff', channel: 1, key: 62, velocity: 64 },
          ],
          endTick: 0,
        },
      ],
    });
    expect(hex(bytes.slice(22))).toBe(
      '00 91 3e 50 87 40 81 3e 40 00 91 3e 50 87 40 81 3e 40 00 ff 2f 00',
    );
  });

  it('keeps input order among equal events (stable)', () => {
    const events: SmfEvent[] = [
      { tick: 0, type: 'noteOn', channel: 0, key: 64, velocity: 1 },
      { tick: 0, type: 'noteOn', channel: 0, key: 60, velocity: 127 },
    ];
    expect(orderEvents(events)).toEqual(events);
  });
});

describe('values MIDI cannot hold are refused (SmfError)', () => {
  const one = (event: SmfEvent) => () =>
    writeSmf({ format: 0, division: 960, tracks: [{ events: [event], endTick: 0 }] });

  it.each<[string, SmfEvent]>([
    ['velocity 0 note-on', { tick: 0, type: 'noteOn', channel: 0, key: 60, velocity: 0 }],
    ['velocity 128', { tick: 0, type: 'noteOn', channel: 0, key: 60, velocity: 128 }],
    ['key 128', { tick: 0, type: 'noteOff', channel: 0, key: 128, velocity: 64 }],
    ['channel 16', { tick: 0, type: 'programChange', channel: 16, program: 0 }],
    ['program −1', { tick: 0, type: 'programChange', channel: 0, program: -1 }],
    [
      'controller value 200',
      { tick: 0, type: 'controlChange', channel: 0, controller: 7, value: 200 },
    ],
    ['tempo 0', { tick: 0, type: 'tempo', microsecondsPerQuarter: 0 }],
    ['tempo above 24 bits', { tick: 0, type: 'tempo', microsecondsPerQuarter: 0x1000000 }],
    ['denominator 3', { tick: 0, type: 'timeSignature', numerator: 3, denominator: 3 }],
    ['numerator 256', { tick: 0, type: 'timeSignature', numerator: 256, denominator: 4 }],
    ['key signature 8 sharps', { tick: 0, type: 'keySignature', fifths: 8, minor: false }],
    ['negative tick', { tick: -1, type: 'trackName', text: 'x' }],
    ['fractional tick', { tick: 0.5, type: 'trackName', text: 'x' }],
  ])('%s', (_name, event) => {
    expect(one(event)).toThrow(SmfError);
  });

  it('division, track count and format', () => {
    const track = { events: [], endTick: 0 };
    expect(() => writeSmf({ format: 1, division: 0, tracks: [track] })).toThrow(SmfError);
    expect(() => writeSmf({ format: 1, division: 0x8000, tracks: [track] })).toThrow(SmfError);
    expect(() => writeSmf({ format: 1, division: 960, tracks: [] })).toThrow(SmfError);
    expect(() => writeSmf({ format: 0, division: 960, tracks: [track, track] })).toThrow(SmfError);
  });
});
