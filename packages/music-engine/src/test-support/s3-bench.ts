// Test support for the S3 edit-loop audit (ADR-0002 A9, A16): Node stage timings of the Phase 1
// pipeline an edit triggers today. Not part of the build.
//
// WHAT THIS MEASURES: processing time in Node of production functions, each called as the
// PlaybackController's load path calls it (MUSIC_ENGINE.md §5 *Browser playback*; `controller.ts`
// `load`), plus alphaTab's MIDI generation as `loadMidiForScore` performs it (`renderMidi`), the
// `midiLoad` hook (`rewriteMidiFile`) and AlphaSynth's MIDI load. Optionally a headless SVG layout
// (`renderHeadless`, alphaTab's ScoreRenderer in Node, single thread) as a proxy for the render
// worker's layout. It is NOT A9 latency: no browser, render worker, paint, input event,
// `editor-core` command or RenderScheduler is involved.
import * as alphaTab from '@coderline/alphatab';
import { buildTimeline, deriveMeta, type MhdDocument } from '@musichub/music-model';
import { createPlaybackController } from '../playback/controller.js';
import { rewriteMidiFile } from '../playback/hook.js';
import { generatePlaybackMidi } from '../playback/midi.js';
import { applyPedal, pedalIntervals } from '../playback/pedal.js';
import { buildNoteEvents } from '../playback/note-events.js';
import { allTracksRenderer } from '../playback/renderer.js';
import { playbackScoreOf } from '../playback/to-playback-score.js';
import { renderScoreOf } from '../render/to-alphatab.js';
import { validateForConversion } from '../render/validated.js';
import {
  offlineApi,
  quietSettings,
  renderMidi,
  steppedSynth,
  yieldSchedule,
} from './playback-midi.js';
import { renderHeadless } from './render-svg.js';
import type { EditPlan } from './s3-edits.js';

export type Stats = {
  n: number;
  median: number;
  p95: number;
  p99: number;
  max: number;
  min: number;
  mean: number;
};

/** Nearest-rank percentile of sorted samples. */
function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] ?? Number.NaN;
}

export function stats(samples: readonly number[]): Stats {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n: sorted.length,
    median: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted.at(-1) ?? Number.NaN,
    min: sorted[0] ?? Number.NaN,
    mean: sorted.length ? sum / sorted.length : Number.NaN,
  };
}

/** Stage names, in the order the load path runs them. */
export const STAGES = [
  'edit', // modelled command: new immutable MHD with structural sharing
  'validate', // sessions 1, 2, fix-*: one extra validateDocument for attribution (the load ran 3);
  // since O2: the load's own single validation (validateForConversion), part of loadPath
  'toAlphaTab', // sessions before O2: Render Score with its own validation (controller.load then)
  'toPlaybackScore', // sessions before O2: Playback Score, 2 validations + toAlphaTab(subset)
  'renderScore', // since O2: renderScoreOf(validated), the Render Score build (controller.load)
  'playbackScore', // since O2: playbackScoreOf(validated), the Playback Score build
  'renderMidi', // alphaTab loadMidiForScore's generation from the Render Score (inside renderScore)
  'hookRewrite', // midiLoad hook: Playback MIDI + sustain pedal (rewriteMidiFile)
  'synthLoad', // AlphaSynth.loadMidiFile of the rewritten file (player prepared)
  'layoutSvg', // optional: headless ScoreRenderer (SVG, Node, one thread) of every track
  'timeline', // buildTimeline (derived; not on today's load path)
  'noteEvents', // buildNoteEvents (derived; not on today's load path)
  'deriveMeta', // deriveMeta (derived; not on today's load path)
  // Attribution of `hookRewrite` (option `attribute`; recomputed on a fresh Playback MIDI with the
  // same production functions `rewriteMidiFile` calls, so not part of `loadPath`):
  'playbackMidi', // generatePlaybackMidi of the Playback Score on the Render tick shift
  'pedalIntervals', // pedalIntervals of every keyboard track
  'applyPedal', // applyPedal of every keyboard track (note-off moves into the MIDI track)
] as const;
export type Stage = (typeof STAGES)[number];

export type StageRecord = Partial<Record<Stage, number>> & {
  /** Sum of the load-path stages (toAlphaTab … synthLoad): Node lower bound of MIDI readiness. */
  loadPath: number;
  /** Validations and Score builds of this load's conversion (since O2). */
  perLoad?: { validations: number; scoreBuilds: number };
  /** Sizes behind the attribution stages (option `attribute`). */
  counts?: { midiEvents: number; pedalIntervals: number; noteOffsMoved: number };
};

export type StageRun = {
  workload: string;
  plan: string;
  warmup: StageRecord[];
  measured: StageRecord[];
};

const now = () => performance.now();

/** Score builds (`Score.finish` calls) while counting is on; see `countBuilds`. */
const builds = { count: 0 };
const finish = alphaTab.model.Score.prototype.finish;

/** Score builds counted so far (while `countBuilds` is on). */
export const buildCount = (): number => builds.count;

/** Counts Score builds until the returned function is called (benchmark only). */
export function countBuilds(): () => void {
  alphaTab.model.Score.prototype.finish = function (this: alphaTab.model.Score, settings) {
    builds.count++;
    finish.call(this, settings);
  };
  return () => {
    alphaTab.model.Score.prototype.finish = finish;
  };
}

/** Validations so far; the benchmark file injects a counter (`vi.mock` of music-model). */
const counts = { validations: (): number => 0 };
export function countValidationsWith(read: () => number): void {
  counts.validations = read;
}

/**
 * Applies `warmup + count` edits of `plan` one after another to `start`; times every stage on each
 * edited document. Each stage output is checked so a failure cannot pass as a fast stage.
 */
export function runStages(
  workload: string,
  start: MhdDocument,
  plan: EditPlan,
  options: {
    warmup: number;
    count: number;
    layout?: boolean;
    derived?: boolean;
    attribute?: boolean;
  },
): StageRun {
  const synth = steppedSynth();
  const settings = quietSettings();
  const warmup: StageRecord[] = [];
  const measured: StageRecord[] = [];
  let doc = start;
  try {
    for (let i = 0; i < options.warmup + options.count; i++) {
      const record: StageRecord = { loadPath: 0 };
      let t = now();
      doc = plan.apply(doc, i);
      record.edit = now() - t;

      // The conversion exactly as PlaybackController.load runs it (one validation, two builds).
      const before = { validations: counts.validations(), builds: builds.count };
      t = now();
      const checked = validateForConversion(doc);
      record.validate = now() - t;
      if (!checked.ok) throw new Error(`${workload}/${plan.name}: edit ${i} is invalid`);

      t = now();
      const render = renderScoreOf(checked.validated);
      record.renderScore = now() - t;
      if (!render.ok) throw new Error(`${workload}: Render Score failed`);

      t = now();
      const playback = playbackScoreOf(checked.validated);
      record.playbackScore = now() - t;
      if (!playback.ok) throw new Error(`${workload}: Playback Score failed`);
      record.perLoad = {
        validations: counts.validations() - before.validations,
        scoreBuilds: builds.count - before.builds,
      };

      t = now();
      const midi = renderMidi(render.score, settings);
      record.renderMidi = now() - t;

      t = now();
      rewriteMidiFile(midi.file, playback, settings);
      record.hookRewrite = now() - t;
      if (midi.file.tracks.length === 0) throw new Error(`${workload}: empty Playback MIDI`);

      t = now();
      synth.synth.loadMidiFile(midi.file);
      record.synthLoad = now() - t;

      record.loadPath =
        (record.validate ?? 0) +
        (record.renderScore ?? 0) +
        (record.playbackScore ?? 0) +
        (record.renderMidi ?? 0) +
        (record.hookRewrite ?? 0) +
        (record.synthLoad ?? 0);

      if (options.attribute) {
        t = now();
        const fresh = generatePlaybackMidi(playback.score, settings, midi.tickShift);
        record.playbackMidi = now() - t;
        let intervals = 0;
        let moved = 0;
        let intervalTime = 0;
        let applyTime = 0;
        for (const index of playback.keyboardTracks) {
          const track = playback.score.tracks[index];
          if (!track) continue;
          t = now();
          const list = pedalIntervals(track, fresh.tickLookup, fresh.tickShift);
          intervalTime += now() - t;
          intervals += list.length;
          t = now();
          for (const midiTrack of fresh.midi.tracks) moved += applyPedal(midiTrack, index, list);
          applyTime += now() - t;
        }
        record.pedalIntervals = intervalTime;
        record.applyPedal = applyTime;
        record.counts = {
          midiEvents: midi.file.tracks.reduce((sum, track) => sum + track.events.length, 0),
          pedalIntervals: intervals,
          noteOffsMoved: moved,
        };
      }
      if (options.layout) {
        t = now();
        const layout = renderHeadless(render.score);
        record.layoutSvg = now() - t;
        if (layout.errors.length > 0) throw new Error(`${workload}: layout ${layout.errors[0]}`);
      }
      if (options.derived) {
        t = now();
        const timeline = buildTimeline(doc);
        record.timeline = now() - t;
        if (!timeline.ok) throw new Error(`${workload}: timeline failed`);
        t = now();
        const events = buildNoteEvents(doc);
        record.noteEvents = now() - t;
        if (!events.ok) throw new Error(`${workload}: NoteEvents failed`);
        t = now();
        const meta = deriveMeta(doc);
        record.deriveMeta = now() - t;
        if (!meta.ok) throw new Error(`${workload}: deriveMeta failed`);
      }
      (i < options.warmup ? warmup : measured).push(record);
    }
  } finally {
    synth.destroy();
  }
  return { workload, plan: plan.name, warmup, measured };
}

export type ControllerRecord = {
  /** edit start → the renderer is called (controller.load's synchronous conversion). */
  toRenderer: number;
  /**
   * edit start → `midiLoad` handled (Render MIDI generated; the hook silenced it since ADR-0008,
   * rewrote it with the Playback MIDI before).
   */
  toMidiLoad: number;
  /** edit start → `load()` resolved ok (MIDI loaded into AlphaSynth, player ready). */
  toReady: number;
  /** Validations and Score builds during this load (since O2). */
  validations?: number;
  scoreBuilds?: number;
  /** With `play` (ADR-0008): the first Play after this load, and a later one. */
  play?: PlayRecord;
};

/** One first Play and one later Play of the loaded document (ADR-0008), in ms. */
export type PlayRecord = {
  /** `play()` call → it returned (the preparation is scheduled, not run). */
  firstPlayReturns: number;
  /** The preparation's MIDI load: alphaTab's Render MIDI (`loadMidiForScore` → `midiLoad`). */
  firstPlayRenderMidi: number;
  /** The hook in that load: the Playback MIDI and its pedal. */
  firstPlayPlaybackMidi: number;
  /** The player loads the Playback MIDI (AlphaSynth, synchronous in Node). */
  firstPlayPlayerLoad: number;
  /** The player answered → alphaTab's Playing state (position restored, `play()` called). */
  firstPlayStart: number;
  /** The preparation began (the yield done) → Playing: the first Play's work. */
  firstPlayWork: number;
  /** A later Play (Playback MIDI ready): `play()` → Playing. */
  laterPlay: number;
};

export type ControllerRun = {
  workload: string;
  plan: string;
  warmup: ControllerRecord[];
  measured: ControllerRecord[];
};

/**
 * The real PlaybackController (`createPlaybackController`, `allTracksRenderer`) over
 * `offlineApi`, which reproduces alphaTab 1.9.0's MIDI load order around a real AlphaSynth in Node.
 * Each edit: t0 → edit → `controller.load(doc)` resolves. No layout is involved (the offline API
 * has no renderer); this is the Node lower bound of A9's separate MIDI-readiness metric.
 */
export async function runController(
  workload: string,
  start: MhdDocument,
  plan: EditPlan,
  options: {
    warmup: number;
    count: number;
    /** Receives every MIDI file the player loads (after the hook), for equivalence checks. */
    capture?: (
      file: Parameters<Parameters<ReturnType<typeof offlineApi>['midiLoad']['on']>[0]>[0],
    ) => void;
    /** Also time a first Play and a later Play after every load (ADR-0008). */
    play?: boolean;
  },
): Promise<ControllerRun> {
  const offline = offlineApi();
  const timers = yieldSchedule();
  const timeNow = () => now();
  let tRenderer = 0;
  let tMidiLoad = 0;
  let tBeforeHook = 0;
  let tPrepare = 0;
  let tMidiLoaded = 0;
  let tPlaying = 0;
  // Registered before the controller's hook: the Render MIDI is generated, the hook not run yet.
  const offBeforeHook = offline.midiLoad.on(() => {
    tBeforeHook = now();
  });
  const loadMidiForScore = offline.api.loadMidiForScore.bind(offline.api);
  offline.api.loadMidiForScore = () => {
    tPrepare = now();
    loadMidiForScore();
  };
  const offLoaded = offline.synth.midiLoaded.on(() => {
    tMidiLoaded = now();
  });
  const offState = offline.synth.stateChanged.on((e) => {
    if (e.state === alphaTab.synth.PlayerState.Playing) tPlaying = now();
  });
  const inner = allTracksRenderer(offline.api);
  const controller = createPlaybackController({
    api: offline.api,
    renderer: {
      render: (request) => {
        tRenderer = now();
        return inner.render(request);
      },
    },
    time: timeNow,
    schedule: timers.schedule,
  });
  // Registered after the controller's and the hook's listeners: it records the time only (after
  // the hook's rewrite), it does not change the file.
  const offMidiLoad = offline.midiLoad.on((file) => {
    tMidiLoad = now();
    options.capture?.(file);
  });
  const timePlays = async (): Promise<PlayRecord> => {
    tPlaying = 0;
    const t0 = now();
    if (!controller.play()) throw new Error('first Play refused');
    const returned = now() - t0;
    await timers.settle();
    if (tPlaying === 0) throw new Error('the first Play did not start the player');
    const first = {
      firstPlayReturns: returned,
      firstPlayRenderMidi: tBeforeHook - tPrepare,
      firstPlayPlaybackMidi: tMidiLoad - tBeforeHook,
      firstPlayPlayerLoad: tMidiLoaded - tMidiLoad,
      firstPlayStart: tPlaying - tMidiLoaded,
      firstPlayWork: tPlaying - tPrepare,
    };
    controller.pause();
    tPlaying = 0;
    const t1 = now();
    if (!controller.play()) throw new Error('later Play refused');
    const laterPlay = tPlaying - t1;
    controller.pause();
    return { ...first, laterPlay };
  };
  const warmup: ControllerRecord[] = [];
  const measured: ControllerRecord[] = [];
  let doc = start;
  try {
    for (let i = 0; i < options.warmup + options.count; i++) {
      const t0 = now();
      doc = plan.apply(doc, i);
      const before = { validations: counts.validations(), builds: builds.count };
      const result = await controller.load(doc);
      const loadCounts = {
        validations: counts.validations() - before.validations,
        scoreBuilds: builds.count - before.builds,
      };
      const tReady = now();
      if (!result.ok) throw new Error(`${workload}/${plan.name}: load failed (${result.reason})`);
      const record: ControllerRecord = {
        toRenderer: tRenderer - t0,
        toMidiLoad: tMidiLoad - t0,
        toReady: tReady - t0,
        ...loadCounts,
      };
      if (options.play) record.play = await timePlays();
      (i < options.warmup ? warmup : measured).push(record);
    }
  } finally {
    offMidiLoad();
    offBeforeHook();
    offLoaded();
    offState();
    controller.dispose();
    offline.destroy();
  }
  return { workload, plan: plan.name, warmup, measured };
}

/** Workload size: what the stages scale with. */
export function size(doc: MhdDocument) {
  let notes = 0;
  let beats = 0;
  let voices = 0;
  let staves = 0;
  for (const track of doc.tracks)
    for (const staff of track.staves) {
      staves++;
      for (const bar of staff.bars)
        for (const voice of bar.voices) {
          voices++;
          for (const beat of voice.beats) {
            beats++;
            notes += beat.notes.length;
          }
        }
    }
  const timeline = buildTimeline(doc);
  return {
    masterBars: doc.masterBars.length,
    playedBars: timeline.ok ? timeline.timeline.played.length : null,
    tracks: doc.tracks.length,
    staves,
    voices,
    beats,
    notes,
    jsonBytes: JSON.stringify(doc).length,
  };
}

/** Runtime facts recorded with every result file. */
export function environment() {
  return {
    node: process.version,
    v8: process.versions.v8,
    platform: process.platform,
    arch: process.arch,
    alphaTab: '1.9.0',
    execArgv: process.execArgv,
  };
}

/**
 * Heap the first Play adds to a loaded controller (ADR-0008): the Playback MIDI in the hook's
 * load and AlphaSynth's sequencer (in-process in Node; a browser's worker holds its own copy).
 * Median of three loads of `doc`, each measured from `load()` resolved (silenced MIDI) to the
 * player started; `gc` is Node's `--expose-gc`.
 */
export async function retainedByFirstPlay(doc: MhdDocument, gc: () => void): Promise<number> {
  const heap = () => {
    gc();
    gc();
    return process.memoryUsage().heapUsed;
  };
  const offline = offlineApi();
  const timers = yieldSchedule();
  const controller = createPlaybackController({
    api: offline.api,
    renderer: allTracksRenderer(offline.api),
    time: () => now(),
    schedule: timers.schedule,
  });
  const samples: number[] = [];
  try {
    for (let i = 0; i < 3; i++) {
      const result = await controller.load(structuredClone(doc));
      if (!result.ok) throw new Error('load failed');
      const before = heap();
      controller.play();
      await timers.settle();
      controller.pause();
      samples.push(heap() - before);
    }
  } finally {
    controller.dispose();
    offline.destroy();
  }
  return Math.round(stats(samples).median);
}
