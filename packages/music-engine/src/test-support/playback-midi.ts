// Test support for the Playback Score (PR 4c): what alphaTab's `loadMidiForScore` generates from
// the rendered Score, the hook's rewrite of it, note pairs of a MIDI file, an offline synthesizer
// (alphaTab's own AlphaSynth with its bundled soundfont, pull-driven, deterministic) and event
// emitters for a fake `AlphaTabApi`. Not part of the build.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { rewriteMidiFile } from '../playback/hook.js';
import type { PlaybackMidi } from '../playback/midi.js';
import { toPlaybackScore } from '../playback/to-playback-score.js';
import type { PlaybackBuild } from '../playback/types.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import type { RenderScore } from '../render/types.js';

export function quietSettings(): alphaTab.Settings {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return settings;
}

/** What `AlphaTabApiBase.loadMidiForScore` generates from the rendered Score (alphaTab 1.9.0). */
export type RenderMidi = {
  file: alphaTab.midi.MidiFile;
  lookup: alphaTab.midi.MidiTickLookup;
  transpositionPitches: Map<number, number>;
  tickShift: number;
};

export function renderMidi(score: alphaTab.model.Score, settings = quietSettings()): RenderMidi {
  const file = new alphaTab.midi.MidiFile();
  const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(file);
  const generator = new alphaTab.midi.MidiFileGenerator(score, settings, handler);
  generator.applyTranspositionPitches = false;
  generator.generate();
  return {
    file,
    lookup: generator.tickLookup,
    transpositionPitches: new Map(generator.transpositionPitches),
    tickShift: handler.tickShift,
  };
}

export function build(doc: MhdDocument): PlaybackBuild {
  const result = toPlaybackScore(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

/** Render Score, its MIDI as alphaTab generates it, and that file after the hook's rewrite. */
export type LoadedPlayback = {
  render: { score: RenderScore; idMap: PlaybackBuild['idMap'] };
  playback: PlaybackBuild;
  /** The file alphaTab generated from the Render Score, after the hook's rewrite. */
  file: alphaTab.midi.MidiFile;
  renderLookup: alphaTab.midi.MidiTickLookup;
  renderTickShift: number;
  /** Notes of the Render Score MIDI before the rewrite. */
  before: PlayedNote[];
  rewritten: PlaybackMidi;
};

export function loadPlayback(doc: MhdDocument): LoadedPlayback {
  const render = toAlphaTab(doc);
  if (!render.ok) throw new Error(JSON.stringify(render.diagnostics));
  const playback = build(doc);
  const base = renderMidi(render.score);
  const before = notes(base.file);
  const rewritten = rewriteMidiFile(base.file, playback, quietSettings());
  return {
    render,
    playback,
    file: base.file,
    renderLookup: base.lookup,
    renderTickShift: base.tickShift,
    before,
    rewritten,
  };
}

export type PlayedNote = { track: number; channel: number; key: number; on: number; off: number };

/** Note pairs of a MIDI file (per track, channel and key in event order), sorted by on, key. */
export function notes(file: alphaTab.midi.MidiFile): PlayedNote[] {
  const open = new Map<string, alphaTab.midi.NoteOnEvent[]>();
  const result: PlayedNote[] = [];
  for (const event of file.events) {
    if (event instanceof alphaTab.midi.NoteOnEvent) {
      const id = `${event.track}:${event.channel}:${event.noteKey}`;
      open.set(id, [...(open.get(id) ?? []), event]);
    } else if (event instanceof alphaTab.midi.NoteOffEvent) {
      const id = `${event.track}:${event.channel}:${event.noteKey}`;
      const on = open.get(id)?.shift();
      if (on) {
        result.push({
          track: on.track,
          channel: on.channel,
          key: on.noteKey,
          on: on.tick,
          off: event.tick,
        });
      }
    }
  }
  return result.sort((a, b) => a.on - b.on || a.track - b.track || a.key - b.key);
}

export class Emitter implements alphaTab.IEventEmitter {
  private readonly listeners = new Set<() => void>();
  on(value: () => void): () => void {
    this.listeners.add(value);
    return () => this.listeners.delete(value);
  }
  off(value: () => void): void {
    this.listeners.delete(value);
  }
  trigger(): void {
    for (const listener of [...this.listeners]) listener();
  }
  get size(): number {
    return this.listeners.size;
  }
}

export class EmitterOfT<T> implements alphaTab.IEventEmitterOfT<T> {
  private readonly listeners = new Set<(arg: T) => void>();
  on(value: (arg: T) => void): () => void {
    this.listeners.add(value);
    return () => this.listeners.delete(value);
  }
  off(value: (arg: T) => void): void {
    this.listeners.delete(value);
  }
  trigger(arg: T): void {
    for (const listener of [...this.listeners]) listener(arg);
  }
  get size(): number {
    return this.listeners.size;
  }
}

export type FakeApi = {
  api: {
    score: alphaTab.model.Score | null;
    settings: alphaTab.Settings;
    player: {
      applyTranspositionPitches: (pitches: Map<number, number>) => void;
      setChannelVolume: (channel: number, volume: number) => void;
    };
    midiLoad: EmitterOfT<alphaTab.midi.MidiFile>;
    playerReady: Emitter;
  };
  calls: string[];
};

/** A fake `AlphaTabApi` for the hook: score, settings, a recording player and the two events. */
export function fakeApi(score: alphaTab.model.Score | null): FakeApi {
  const calls: string[] = [];
  const player = {
    applyTranspositionPitches: (pitches: Map<number, number>) => {
      calls.push(`transpose ${JSON.stringify([...pitches])}`);
    },
    setChannelVolume: (channel: number, volume: number) => {
      calls.push(`volume ${channel} ${volume}`);
    },
  };
  return {
    api: {
      score,
      settings: quietSettings(),
      player,
      midiLoad: new EmitterOfT<alphaTab.midi.MidiFile>(),
      playerReady: new Emitter(),
    },
    calls,
  };
}

class OfflineOutput implements alphaTab.synth.ISynthOutput {
  readonly sampleRate = 44_100;
  readonly ready = new Emitter();
  readonly samplesPlayed = new EmitterOfT<number>();
  readonly sampleRequest = new Emitter();
  readonly chunks: Float32Array[] = [];
  open(): void {}
  play(): void {}
  pause(): void {}
  destroy(): void {}
  resetSamples(): void {}
  activate(): void {}
  addSamples(samples: Float32Array): void {
    this.chunks.push(samples.slice());
  }
  enumerateOutputDevices(): Promise<alphaTab.synth.ISynthOutputDevice[]> {
    return Promise.resolve([]);
  }
  setOutputDevice(): Promise<void> {
    return Promise.resolve();
  }
  getOutputDevice(): Promise<alphaTab.synth.ISynthOutputDevice | null> {
    return Promise.resolve(null);
  }
}

const SOUNDFONT = fileURLToPath(
  new URL('soundfont/sonivox.sf2', import.meta.resolve('@coderline/alphatab')),
);
let soundFont: Uint8Array | undefined;

export type OfflineRender = { sampleRate: number; samples: Float32Array };

/**
 * Plays `midi` to the end with alphaTab's AlphaSynth and its bundled soundfont in Node.
 * OFFLINE SYNTHESIS ONLY: it is the synthesizer alphaTab uses in the browser, but no audio output,
 * browser or listening is involved. `prepare` runs after loading (mute, solo, volume).
 */
export function renderOffline(
  midi: alphaTab.midi.MidiFile,
  prepare: (synth: alphaTab.synth.AlphaSynth) => void = () => {},
): OfflineRender {
  const output = new OfflineOutput();
  const synth = new alphaTab.synth.AlphaSynth(output, 500);
  synth.logLevel = alphaTab.LogLevel.None;
  output.ready.trigger();
  soundFont ??= new Uint8Array(readFileSync(SOUNDFONT));
  synth.loadSoundFont(soundFont, false);
  synth.loadMidiFile(midi);
  if (!synth.isReadyForPlayback) throw new Error('AlphaSynth is not ready for playback');
  prepare(synth);
  let finished = false;
  synth.finished.on(() => {
    finished = true;
  });
  if (!synth.play()) throw new Error('AlphaSynth did not start');
  for (let i = 0; !finished && i < 100_000; i++) {
    const before = output.chunks.length;
    output.sampleRequest.trigger();
    const chunk = output.chunks[before];
    output.samplesPlayed.trigger(chunk ? chunk.length / 2 : 0);
    if (!chunk || chunk.length === 0) break;
  }
  synth.destroy();
  const length = output.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const samples = new Float32Array(length);
  let offset = 0;
  for (const chunk of output.chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }
  return { sampleRate: output.sampleRate, samples };
}

/** An AlphaSynth on the offline output, stepped by the test one audio chunk at a time. */
export type SteppedSynth = {
  synth: alphaTab.synth.AlphaSynth;
  /**
   * Plays one chunk and returns its milliseconds (0 when nothing more is played). `played` runs
   * after the chunk is rendered and before alphaTab is told it was played, so a test clock can
   * advance first: the position events of the chunk then arrive at the time after it, as in a
   * browser.
   */
  step: (played?: (ms: number) => void) => number;
  destroy: () => void;
};

/**
 * An AlphaSynth with alphaTab's bundled soundfont and the offline output, without a MIDI file:
 * the test attaches its listeners, loads MIDI and plays, then calls `step`. OFFLINE ONLY.
 */
export function steppedSynth(): SteppedSynth {
  const output = new OfflineOutput();
  const synth = new alphaTab.synth.AlphaSynth(output, 500);
  synth.logLevel = alphaTab.LogLevel.None;
  output.ready.trigger();
  soundFont ??= new Uint8Array(readFileSync(SOUNDFONT));
  synth.loadSoundFont(soundFont, false);
  return {
    synth,
    step: (played) => {
      const before = output.chunks.length;
      output.sampleRequest.trigger();
      const chunk = output.chunks[before];
      const frames = chunk ? chunk.length / 2 : 0;
      const ms = (frames / output.sampleRate) * 1000;
      played?.(ms);
      output.samplesPlayed.trigger(frames);
      return ms;
    },
    destroy: () => synth.destroy(),
  };
}

/** Sum of squared samples between two times in seconds (stereo interleaved). */
export function energy(render: OfflineRender, from: number, to: number): number {
  const start = Math.floor(from * render.sampleRate) * 2;
  const end = Math.min(render.samples.length, Math.floor(to * render.sampleRate) * 2);
  let sum = 0;
  for (let i = start; i < end; i++) sum += (render.samples[i] ?? 0) ** 2;
  return sum;
}
