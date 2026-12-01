// Strategy B oracle: full serialized-model comparison of two alphaTab Scores (ADR-0002 A1:
// `JsonConverter.scoreToJsObject`, alphaTab's generated ids excluded). Test support only; not part
// of the build.
//
// The one normalisation: the MIDI channels of every track (`playbackInfo.primaryChannel`,
// `secondaryChannel`). alphaTex has no channel syntax and alphaTab's importer assigns its own
// (ADR-0002 A5), while the Render Score keeps the placeholder 0/0 (A27). The channels of the
// Strategy A Score are checked separately against that placeholder (`placeholderChannels`).
// Every other field of the model is compared.
import type * as alphaTab from '@coderline/alphatab';
import * as alphaTabRuntime from '@coderline/alphatab';
import { serializeScore } from '../alphatab-json.js';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type Discrepancy = {
  /** Path in the serialized model, e.g. `tracks[0].staves[0].bars[2].voices[0].beats[1].notes[0].fret`. */
  path: string;
  a: Json | undefined;
  b: Json | undefined;
  /** MHD id of the deepest Strategy A object on the path, when the id map knows it. */
  mhdId?: string;
};

const CHANNEL_FIELDS = ['primarychannel', 'secondarychannel'];

function withoutChannels(model: Json): Json {
  if (model === null || typeof model !== 'object' || Array.isArray(model)) return model;
  for (const track of Array.isArray(model['tracks']) ? model['tracks'] : []) {
    if (track === null || typeof track !== 'object' || Array.isArray(track)) continue;
    const info = track['playbackinfo'];
    if (info === null || typeof info !== 'object' || Array.isArray(info)) continue;
    for (const field of CHANNEL_FIELDS) Reflect.deleteProperty(info, field);
  }
  return model;
}

function walk(a: Json | undefined, b: Json | undefined, path: string, out: Discrepancy[]): void {
  const objectA = a !== null && typeof a === 'object';
  const objectB = b !== null && typeof b === 'object';
  if (!objectA || !objectB || Array.isArray(a) !== Array.isArray(b)) {
    if (!(Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)))) out.push({ path, a, b });
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let index = 0; index < Math.max(a.length, b.length); index++) {
      walk(a[index], b[index], `${path}[${index}]`, out);
    }
    return;
  }
  const recordA = a as { [key: string]: Json };
  const recordB = b as { [key: string]: Json };
  const keys = [...new Set([...Object.keys(recordA), ...Object.keys(recordB)])].sort();
  for (const key of keys) walk(recordA[key], recordB[key], path ? `${path}.${key}` : key, out);
}

const LEVELS: Readonly<Record<string, string>> = {
  tracks: 'tracks',
  staves: 'staves',
  bars: 'bars',
  voices: 'voices',
  beats: 'beats',
  notes: 'notes',
  masterbars: 'masterBars',
};

/** The deepest Strategy A model object a serialized path points into. */
export function objectAt(score: alphaTab.model.Score, path: string): object | undefined {
  let current: unknown = score;
  let found: object | undefined;
  for (const match of path.matchAll(/([a-z]+)\[(\d+)\]/g)) {
    const property = LEVELS[match[1] ?? ''];
    if (!property || current === null || typeof current !== 'object') break;
    const list: unknown = Reflect.get(current, property);
    if (!Array.isArray(list)) break;
    current = list[Number(match[2])];
    if (current === null || typeof current !== 'object') break;
    found = current;
  }
  return found;
}

/**
 * Every field where the Strategy B Score differs from the Strategy A Score, after removing the
 * MIDI channels. `mhdIdOf` (Strategy A's id map) names the MHD element of each difference.
 */
export function compareScores(
  a: alphaTab.model.Score,
  b: alphaTab.model.Score,
  mhdIdOf?: (object: object) => string | undefined,
  channels: 'normalise' | 'compare' = 'normalise',
): Discrepancy[] {
  const out: Discrepancy[] = [];
  const prepare = channels === 'normalise' ? withoutChannels : (model: Json) => model;
  walk(prepare(serializeScore(a)), prepare(serializeScore(b)), '', out);
  if (!mhdIdOf) return out;
  return out.map((discrepancy) => {
    const object = objectAt(a, discrepancy.path);
    const mhdId = object ? mhdIdOf(object) : undefined;
    return mhdId ? { ...discrepancy, mhdId } : discrepancy;
  });
}

/** Tracks of a Strategy A Render Score whose channels are not the A27 placeholder 0/0. */
export function placeholderChannels(score: alphaTab.model.Score): string[] {
  return score.tracks
    .filter(
      (track) =>
        track.playbackInfo.primaryChannel !== 0 || track.playbackInfo.secondaryChannel !== 0,
    )
    .map(
      (track) =>
        `track ${track.index}: channels ${track.playbackInfo.primaryChannel}/${track.playbackInfo.secondaryChannel}`,
    );
}

/** One line per discrepancy: input, path, MHD id and both values. */
export function describe(input: string, discrepancies: readonly Discrepancy[]): string {
  if (discrepancies.length === 0) return `${input}: Strategy A and Strategy B agree`;
  return [
    `${input}: ${discrepancies.length} difference(s) between Strategy A and Strategy B`,
    ...discrepancies.map(
      ({ path, a, b, mhdId }) =>
        `  ${path}${mhdId ? ` (MHD ${mhdId})` : ''}: A=${JSON.stringify(a)} B=${JSON.stringify(b)}`,
    ),
  ].join('\n');
}

/**
 * Note, tempo and program events of the MIDI alphaTab's generator makes from a Score (no tick
 * shift override, no pedal), one line each, in event order. Used to compare the Playback MIDI of
 * both strategies; the pedal is checked by event-level tests instead (it is applied after
 * generation and alphaTex has no MIDI pedal).
 */
export function midiEvents(score: alphaTab.model.Score): string[] {
  const file = new alphaTabRuntime.midi.MidiFile();
  const generator = new alphaTabRuntime.midi.MidiFileGenerator(
    score,
    new alphaTabRuntime.Settings(),
    new alphaTabRuntime.midi.AlphaSynthMidiFileHandler(file),
  );
  generator.applyTranspositionPitches = false;
  generator.generate();
  return file.events.flatMap((event) => {
    if (
      event instanceof alphaTabRuntime.midi.NoteOnEvent ||
      event instanceof alphaTabRuntime.midi.NoteOffEvent
    ) {
      const kind = event instanceof alphaTabRuntime.midi.NoteOnEvent ? 'on' : 'off';
      return [
        `${event.tick} ${kind} t${event.track} c${event.channel} k${event.noteKey} v${event.noteVelocity}`,
      ];
    }
    if (event instanceof alphaTabRuntime.midi.TempoChangeEvent)
      return [`${event.tick} tempo ${event.beatsPerMinute}`];
    if (event instanceof alphaTabRuntime.midi.ProgramChangeEvent) {
      return [`${event.tick} program t${event.track} c${event.channel} p${event.program}`];
    }
    return [];
  });
}
