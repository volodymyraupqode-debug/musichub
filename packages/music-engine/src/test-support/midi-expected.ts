// Test support: what a MIDI export fixture is meant to contain, in a reader-neutral form, for the
// independent reader check (fixtures/export/midi/README.md). Built from the export projection (the
// intended events), never from the written bytes; an independent SMF reader's view of the `.mid`
// file is compared with it by `fixtures/export/midi/check/compare.py`. Not part of the build.
import { orderEvents, type SmfEvent, type SmfFile } from '../export/smf.js';

export type ExpectedMidi = {
  format: 1;
  resolution: number;
  tempo: [tick: number, microsecondsPerQuarter: number][];
  timeSignatures: [tick: number, numerator: number, denominator: number][];
  keySignatures: [tick: number, fifths: number, minor: boolean][];
  tracks: {
    name: string;
    /** End of Track tick (the track's length). */
    endTick: number;
    copyright?: string;
    /** Control changes and program changes: [tick, status byte, data 1, data 2 (0 for program)]. */
    controls: [tick: number, status: number, data1: number, data2: number][];
    /** [tick, channel, key, velocity, duration in ticks], sorted. */
    notes: [tick: number, channel: number, key: number, velocity: number, duration: number][];
  }[];
};

const byTick = <T extends readonly number[]>(a: T, b: T) => {
  for (let i = 0; i < a.length; i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
};

export function expectedMidi(file: SmfFile): ExpectedMidi {
  const expected: ExpectedMidi = {
    format: 1,
    resolution: file.division,
    tempo: [],
    timeSignatures: [],
    keySignatures: [],
    tracks: [],
  };
  for (const track of file.tracks) {
    const last = track.events.reduce((max, event) => Math.max(max, event.tick), 0);
    const entry: ExpectedMidi['tracks'][number] = {
      name: '',
      endTick: Math.max(track.endTick, last),
      controls: [],
      notes: [],
    };
    const open = new Map<string, Extract<SmfEvent, { type: 'noteOn' }>[]>();
    // File order (a note-off before a note-on at one tick), as a reader receives the events.
    const events = orderEvents(track.events);
    for (const event of events) {
      switch (event.type) {
        case 'trackName':
          entry.name = event.text;
          break;
        case 'copyright':
          entry.copyright = event.text;
          break;
        case 'tempo':
          expected.tempo.push([event.tick, event.microsecondsPerQuarter]);
          break;
        case 'timeSignature':
          expected.timeSignatures.push([event.tick, event.numerator, event.denominator]);
          break;
        case 'keySignature':
          expected.keySignatures.push([event.tick, event.fifths, event.minor]);
          break;
        case 'controlChange':
          entry.controls.push([event.tick, 0xb0 | event.channel, event.controller, event.value]);
          break;
        case 'programChange':
          entry.controls.push([event.tick, 0xc0 | event.channel, event.program, 0]);
          break;
        case 'noteOn': {
          const key = `${event.channel}:${event.key}`;
          open.set(key, [...(open.get(key) ?? []), event]);
          break;
        }
        case 'noteOff': {
          const key = `${event.channel}:${event.key}`;
          const on = open.get(key)?.shift();
          if (on) {
            entry.notes.push([on.tick, on.channel, on.key, on.velocity, event.tick - on.tick]);
          }
          break;
        }
      }
    }
    entry.controls.sort(byTick);
    entry.notes.sort(byTick);
    expected.tracks.push(entry);
  }
  return expected;
}
