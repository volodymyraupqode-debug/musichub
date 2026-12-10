// S3 edit-loop audit (ADR-0002 A9, A16; docs/audits/2026-12-10-s3-edit-loop-latency.md).
//
// The first part always runs: it pins the benchmark inputs (the A9 reference document equals the
// S2 spike's, edits are deterministic and keep the document valid, structural sharing) and checks
// that the instrumented paths produce what the production paths produce.
//
// The benchmark itself runs only with `S3_BENCH=1` (Node stage timings, written to
// `data/s3-edit-loop/`); see the audit for the command. It is not A9 latency: no browser, worker,
// paint, `editor-core` or RenderScheduler.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { validateDocument, type MhdDocument } from '@musichub/music-model';
import type * as MusicModel from '@musichub/music-model';
import { describe, expect, it, vi } from 'vitest';
import {
  loadPlayback,
  notes,
  quietSettings,
  renderMidi,
  steppedSynth,
} from '../test-support/playback-midi.js';
import { rewriteMidiFile } from './hook.js';
import { generatePlaybackMidi } from './midi.js';
import { applyPedalReference } from '../test-support/pedal-reference.js';
import { applyPedal, pedalIntervals } from './pedal.js';
import { playbackScoreOf } from './to-playback-score.js';
import { renderScoreOf, toAlphaTab } from '../render/to-alphatab.js';
import { validateForConversion } from '../render/validated.js';
import { toPlaybackScoreReference } from '../test-support/playback-score-reference.js';
import {
  buildCount,
  countBuilds,
  countValidationsWith,
  environment,
  retainedByFirstPlay,
  runController,
  runStages,
  size,
  STAGES,
  stats,
  type ControllerRun,
  type StageRun,
} from '../test-support/s3-bench.js';
import {
  s5CombinationScenarios,
  s5Corpus,
  s5OrderScenarios,
  s5SurfaceScenarios,
} from '../test-support/s5-corpus.js';
import {
  firstTracks,
  performanceDocument,
  rhythmicDocument,
  smallDocument,
  SPIKE_PERFORMANCE_SHA256,
} from '../test-support/s3-documents.js';
import {
  editNote,
  editRepeatCount,
  noteEdits,
  notesOf,
  repeatEdits,
  sameNoteEdits,
  tempoEdits,
  type EditPlan,
} from '../test-support/s3-edits.js';

// Counts validateDocument calls for the per-load figures (a pass-through wrapper; no behaviour change).
const counted = vi.hoisted(() => ({ validations: 0 }));
vi.mock('@musichub/music-model', async (original) => {
  const actual = await original<typeof MusicModel>();
  return {
    ...actual,
    validateDocument: (input: unknown) => {
      counted.validations++;
      return actual.validateDocument(input);
    },
  };
});
countValidationsWith(() => counted.validations);

const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const applyAll = (doc: MhdDocument, plan: EditPlan, count: number) => {
  let current = doc;
  for (let i = 0; i < count; i++) current = plan.apply(current, i);
  return current;
};

describe('S3 audit inputs', () => {
  it.each([50, 300])(
    'performanceDocument(%i) is byte-identical to the S2 spike reference document',
    (bars) => {
      expect(sha256(performanceDocument(bars))).toBe(SPIKE_PERFORMANCE_SHA256[bars]);
    },
  );

  it.each([
    ['small', smallDocument],
    ['perf-300', () => performanceDocument(300)],
    ['rhythm-100', () => rhythmicDocument(100)],
  ])('%s is a valid MHD document', (_name, make) => {
    const result = validateDocument(make());
    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it('a single-note edit changes one note and shares every other object', () => {
    const doc = performanceDocument(50);
    const ref = notesOf(doc, 0, 1, 1)[2];
    if (!ref) throw new Error('no note');
    const edited = editNote(doc, ref, 1);
    expect(edited.masterBars).toBe(doc.masterBars);
    expect(edited.tracks[1]).toBe(doc.tracks[1]);
    const before = doc.tracks[0]?.staves[0];
    const after = edited.tracks[0]?.staves[0];
    expect(after?.bars[0]).toBe(before?.bars[0]);
    expect(after?.bars[1]).not.toBe(before?.bars[1]);
    const changed = (d: MhdDocument) => d.tracks[0]?.staves[0]?.bars[1]?.voices[0]?.beats[ref.beat];
    expect(changed(edited)?.notes[0]?.fret).toBe((changed(doc)?.notes[0]?.fret ?? 0) + 1);
    // Exactly one note differs.
    const flat = (d: MhdDocument) => JSON.stringify(d).match(/"fret":\d+|"pitch":\d+/g) ?? [];
    const a = flat(doc);
    const b = flat(edited);
    expect(a.filter((value, i) => value !== b[i])).toHaveLength(1);
  });

  it.each([
    ['notes', (d: MhdDocument) => noteEdits(d, 'n', 0, 0, 1)],
    ['same note', (d: MhdDocument) => sameNoteEdits(d, 's', 4, 0)],
    ['tempo', () => tempoEdits('t', 25)],
    ['repeat count', () => repeatEdits('r', 7)],
  ])('%s edits are deterministic and keep the document valid', (_name, plan) => {
    const doc = performanceDocument(50);
    const once = applyAll(doc, plan(doc), 12);
    const twice = applyAll(doc, plan(doc), 12);
    expect(sha256(once)).toBe(sha256(twice));
    expect(validateDocument(once).valid).toBe(true);
  });

  it('rhythm edits keep the document valid', () => {
    const doc = rhythmicDocument(16);
    expect(validateDocument(applyAll(doc, noteEdits(doc, 'n', 0, 0, 3), 40)).valid).toBe(true);
  });

  it('stats: nearest-rank percentiles', () => {
    const samples = Array.from({ length: 100 }, (_, i) => 100 - i); // 1 … 100, unsorted
    expect(stats(samples)).toMatchObject({
      n: 100,
      median: 50,
      p95: 95,
      p99: 99,
      max: 100,
      min: 1,
    });
  });
});

describe('S3 audit instrumentation', () => {
  it('the stage runner records every stage and fails on nothing', () => {
    const stopCounting = countBuilds();
    const doc = smallDocument();
    const run = runStages('small', doc, noteEdits(doc, 'n', 0, 0, 1), {
      warmup: 1,
      count: 2,
      layout: true,
      derived: true,
      attribute: true,
    });
    expect(run.measured).toHaveLength(2);
    // Every stage this pipeline has (the pre-O2 `toAlphaTab`/`toPlaybackScore` stages are read from
    // the older session files only).
    const legacy = new Set(['toAlphaTab', 'toPlaybackScore']);
    for (const record of run.measured) {
      for (const stage of STAGES)
        if (!legacy.has(stage)) expect(record[stage]).toBeGreaterThanOrEqual(0);
      expect(record.perLoad?.scoreBuilds).toBe(2);
      expect(record.perLoad?.validations).toBe(1);
    }
    stopCounting();
  });

  it('the hook attribution (Playback MIDI, pedal intervals, applyPedal) equals rewriteMidiFile', () => {
    const doc = performanceDocument(8); // piano with a pedal down/up in every bar
    const loaded = loadPlayback(doc);
    expect(loaded.playback.keyboardTracks.size).toBeGreaterThan(0);
    const fresh = generatePlaybackMidi(
      loaded.playback.score,
      quietSettings(),
      loaded.renderTickShift,
    );
    let moved = 0;
    for (const index of loaded.playback.keyboardTracks) {
      const track = loaded.playback.score.tracks[index];
      if (!track) throw new Error('no track');
      const intervals = pedalIntervals(track, fresh.tickLookup, fresh.tickShift);
      for (const midiTrack of fresh.midi.tracks) moved += applyPedal(midiTrack, index, intervals);
    }
    expect(moved).toBeGreaterThan(0);
    expect(notes(fresh.midi)).toEqual(notes(loaded.file));
  });

  it('the timed controller loads exactly the Playback MIDI the production path builds', async () => {
    const doc = smallDocument();
    const plan = noteEdits(doc, 'n', 0, 0, 1);
    const loaded: Parameters<typeof notes>[0][] = [];
    const run = await runController('small', doc, plan, {
      warmup: 0,
      count: 3,
      capture: (file) => loaded.push(file),
      play: true,
    });
    expect(run.measured).toHaveLength(3);
    for (const record of run.measured) {
      expect(record.toRenderer).toBeGreaterThan(0);
      expect(record.toMidiLoad).toBeGreaterThanOrEqual(record.toRenderer);
      expect(record.toReady).toBeGreaterThanOrEqual(record.toMidiLoad);
      expect(record.play?.firstPlayWork).toBeGreaterThan(0);
      expect(record.play?.laterPlay).toBeGreaterThanOrEqual(0);
    }
    // Per edit: the load (silenced, ADR-0008), then the first Play's Playback MIDI. The edited
    // document after three edits plays what the untimed production path plays.
    const final = applyAll(doc, plan, 3);
    expect(loaded).toHaveLength(6);
    const file = (index: number) => {
      const found = loaded[index];
      if (!found) throw new Error(`no MIDI load ${index}`);
      return found;
    };
    for (const index of [0, 2, 4]) expect(notes(file(index))).toEqual([]);
    expect(notes(file(5))).toEqual(notes(loadPlayback(final).file));
    expect(notes(file(5))).not.toEqual(notes(loadPlayback(doc).file));
  });
});

// --- The benchmark (S3_BENCH=1) ------------------------------------------------------------------

const BENCH = process.env.S3_BENCH === '1';
const QUICK = process.env.S3_QUICK === '1';
const SESSION = process.env.S3_SESSION ?? 'local';
const DATA_DIR = path.resolve(import.meta.dirname, '../../data/s3-edit-loop');

/** Counts per scenario: A9 asks for ≥ 100 single edits; scaling runs use fewer. */
const N = (count: number) => (QUICK ? 3 : count);
const W = (count: number) => (QUICK ? 1 : count);

describe.runIf(BENCH)('S3 benchmark (Node stage timings)', () => {
  it(`session ${SESSION}`, async () => {
    const stopCounting = countBuilds();
    const started = new Date().toISOString();
    const stageRuns: (StageRun & { size: ReturnType<typeof size> })[] = [];
    /** Scenarios a production stage failed on (recorded, not timed). */
    const failures: { workload: string; plan: string; error: string }[] = [];
    const controllerRuns: (ControllerRun & { size: ReturnType<typeof size> })[] = [];
    const stage = (
      workload: string,
      doc: MhdDocument,
      plan: EditPlan,
      options: Parameters<typeof runStages>[3],
    ) => {
      try {
        stageRuns.push({ ...runStages(workload, doc, plan, options), size: size(doc) });
      } catch (error) {
        failures.push({ workload, plan: plan.name, error: String(error) });
      }
    };
    const controller = async (workload: string, doc: MhdDocument, plan: EditPlan, n: number) => {
      try {
        controllerRuns.push({
          ...(await runController(workload, doc, plan, { warmup: W(5), count: N(n) })),
          size: size(doc),
        });
      } catch (error) {
        failures.push({
          workload: `controller ${workload}`,
          plan: plan.name,
          error: String(error),
        });
      }
    };

    const small = smallDocument();
    const medium = performanceDocument(50);
    const large = performanceDocument(300);
    const rhythm = rhythmicDocument(100);

    // The cold start: the very first load path in this worker (JIT cold), large document.
    stage('perf-300 (cold)', large, noteEdits(large, 'note bars 0-1', 0, 0, 1), {
      warmup: 0,
      count: 1,
    });

    // Primary single-note scenarios (A9 counts), with layout and derived data.
    const full = { warmup: W(5), count: N(100), layout: true, derived: true, attribute: true };
    stage('small 8x4', small, noteEdits(small, 'note bars 0-1', 0, 0, 1), full);
    stage('perf-50', medium, noteEdits(medium, 'note bars 0-1', 0, 0, 1), full);
    stage('perf-300', large, noteEdits(large, 'note bars 0-1', 0, 0, 1), full);
    stage('rhythm-100x4', rhythm, noteEdits(rhythm, 'note bars 0-3', 0, 0, 3), full);

    // Edit kinds on the reference document (no layout: the layout does not depend on the kind).
    const kinds = { warmup: W(3), count: N(30), derived: true };
    stage('perf-300', large, sameNoteEdits(large, 'same note, piano', 4, 0), kinds);
    stage('perf-300', large, noteEdits(large, 'note bars 290-299', 0, 290, 299), kinds);
    stage('perf-300', large, tempoEdits('tempo bar 25', 25), kinds);
    stage('perf-300', large, repeatEdits('repeat count bar 7', 7), kinds); // failed before F1's fix
    const perf200 = performanceDocument(200);
    stage('perf-200', perf200, repeatEdits('repeat count bar 7', 7), kinds);
    stage('perf-200', perf200, tempoEdits('tempo bar 25', 25), kinds);

    // Scaling with bars (8 tracks) and with tracks (300 bars).
    const scale = { warmup: W(3), count: N(30), derived: true, attribute: true };
    // 400 and 600 bars failed in the midiLoad hook before the linear `applyPedal` (audit F1); a
    // recurrence is recorded in `failures`, never left out.
    for (const bars of [25, 100, 200, 400, 600]) {
      const doc = performanceDocument(bars);
      stage(`perf-${bars}`, doc, noteEdits(doc, 'note bars 0-1', 0, 0, 1), {
        ...scale,
        layout: bars <= 200,
      });
    }
    for (const tracks of [1, 2, 4]) {
      const doc = firstTracks(large, tracks);
      stage(`perf-300 x${tracks}`, doc, noteEdits(doc, 'note bars 0-1', 0, 0, 1), {
        ...scale,
        layout: true,
      });
    }

    // The real PlaybackController over the offline API (Node MIDI readiness).
    await controller('small 8x4', small, noteEdits(small, 'note bars 0-1', 0, 0, 1), 100);
    await controller('perf-50', medium, noteEdits(medium, 'note bars 0-1', 0, 0, 1), 100);
    await controller('perf-300', large, noteEdits(large, 'note bars 0-1', 0, 0, 1), 100);
    await controller('perf-300', large, tempoEdits('tempo bar 25', 25), 30);
    await controller('perf-300', large, repeatEdits('repeat count bar 7', 7), 30);
    const perf600 = performanceDocument(600);
    await controller('perf-600', perf600, noteEdits(perf600, 'note bars 0-1', 0, 0, 1), 30);

    mkdirSync(DATA_DIR, { recursive: true });
    const file = path.join(DATA_DIR, `session-${SESSION}${QUICK ? '-quick' : ''}.json.gz`);
    writeFileSync(
      file,
      gzipSync(
        JSON.stringify({
          session: SESSION,
          quick: QUICK,
          started,
          finished: new Date().toISOString(),
          environment: {
            ...environment(),
            cpu: os.cpus()[0]?.model,
            cpus: os.cpus().length,
            memoryBytes: os.totalmem(),
            os: `${os.type()} ${os.release()}`,
          },
          stageRuns,
          controllerRuns,
          failures,
        }),
      ),
    );
    stopCounting();
    expect(stageRuns.length).toBeGreaterThan(0);
  }, 3_600_000);
});

// --- Summary of all recorded sessions (S3_ANALYZE=1) ---------------------------------------------

const fmt = (value: number) => (Number.isFinite(value) ? value.toFixed(value < 10 ? 2 : 1) : 'n/a');

describe.runIf(process.env.S3_ANALYZE === '1')('S3 benchmark summary', () => {
  it('writes summary.md from every session file', () => {
    const files = readdirSync(DATA_DIR).filter(
      (f) => /^session-.*\.json\.gz$/.test(f) && !f.includes('quick'),
    );
    const sessions = files.map(
      (f) =>
        JSON.parse(gunzipSync(readFileSync(path.join(DATA_DIR, f))).toString('utf8')) as {
          session: string;
          environment: Record<string, unknown>;
          stageRuns: (StageRun & { size: ReturnType<typeof size> })[];
          controllerRuns: (ControllerRun & { size: ReturnType<typeof size> })[];
          failures?: { workload: string; plan: string; error: string }[];
        },
    );
    const lines: string[] = [
      '# S3 edit-loop audit: Node stage timings (generated)',
      '',
      `Generated by \`S3_ANALYZE=1\` from ${files.join(', ')}. Milliseconds; median / p95 / p99 / max (n). Node processing only, not A9 latency.`,
      '',
    ];
    for (const session of sessions) {
      lines.push(
        `## Session ${session.session}`,
        '',
        '```',
        JSON.stringify(session.environment),
        '```',
        '',
      );
      lines.push(
        '| Workload | Edit plan | n | ' +
          STAGES.join(' | ') +
          ' | load path | validations / Score builds per load | MIDI events / pedal intervals / note-offs moved |',
        '|---|---|---|' + STAGES.map(() => '---').join('|') + '|---|---|---|',
      );
      for (const run of session.stageRuns) {
        const cell = (values: (number | undefined)[]) => {
          const present = values.filter((v): v is number => v !== undefined);
          if (present.length === 0) return '—';
          const s = stats(present);
          return `${fmt(s.median)} / ${fmt(s.p95)} / ${fmt(s.p99)} / ${fmt(s.max)}`;
        };
        lines.push(
          `| ${run.workload} | ${run.plan} | ${run.measured.length} | ` +
            STAGES.map((st) => cell(run.measured.map((r) => r[st]))).join(' | ') +
            ` | ${cell(run.measured.map((r) => r.loadPath))} | ${run.measured[0]?.perLoad ? `${run.measured[0].perLoad.validations} / ${run.measured[0].perLoad.scoreBuilds}` : '3 / 2 (before O2)'} | ${run.measured[0]?.counts ? `${run.measured[0].counts.midiEvents} / ${run.measured[0].counts.pedalIntervals} / ${run.measured[0].counts.noteOffsMoved}` : '—'} |`,
        );
      }
      lines.push(
        '',
        '| Workload | Edit plan | n | t0 → renderer | t0 → midiLoad handled | t0 → load resolved | validations / Score builds per load |',
        '|---|---|---|---|---|---|---|',
      );
      for (const run of session.controllerRuns) {
        const cell = (values: number[]) => {
          const s = stats(values);
          return `${fmt(s.median)} / ${fmt(s.p95)} / ${fmt(s.p99)} / ${fmt(s.max)}`;
        };
        lines.push(
          `| ${run.workload} | ${run.plan} | ${run.measured.length} | ${cell(run.measured.map((r) => r.toRenderer))} | ${cell(run.measured.map((r) => r.toMidiLoad))} | ${cell(run.measured.map((r) => r.toReady))} | ${run.measured[0]?.validations !== undefined ? `${run.measured[0].validations} / ${run.measured[0].scoreBuilds ?? '?'}` : '3 / 2 (before O2)'} |`,
        );
      }
      for (const failure of session.failures ?? [])
        lines.push(
          '',
          `Failed (not timed): ${failure.workload}, ${failure.plan}: ${failure.error}`,
        );
      lines.push(
        '',
        '| Workload | master bars | played bars | tracks | staves | voices | beats | notes | JSON bytes |',
        '|---|---|---|---|---|---|---|---|---|',
      );
      const seen = new Set<string>();
      for (const run of session.stageRuns) {
        if (seen.has(run.workload)) continue;
        seen.add(run.workload);
        const z = run.size;
        lines.push(
          `| ${run.workload} | ${z.masterBars} | ${z.playedBars} | ${z.tracks} | ${z.staves} | ${z.voices} | ${z.beats} | ${z.notes} | ${z.jsonBytes} |`,
        );
      }
      lines.push('');
    }
    writeFileSync(path.join(DATA_DIR, 'summary.md'), lines.join('\n'));
    expect(sessions.length).toBeGreaterThan(0);
  });
});

// --- Pedal A/B in one process (S3_PEDAL_AB=1) ----------------------------------------------------

describe.runIf(process.env.S3_PEDAL_AB === '1')(
  'S3 pedal A/B: previous vs linear applyPedal',
  () => {
    it('writes pedal-ab.json', () => {
      const settings = quietSettings();
      const rows: Record<string, unknown>[] = [];
      for (const [name, doc] of [
        ...[25, 50, 100, 200, 300, 400, 600].map(
          (bars) => [`perf-${bars}`, performanceDocument(bars)] as const,
        ),
        ['perf-300 repeat count 3 at bar 7', editRepeatCount(performanceDocument(300), 7)] as const,
      ]) {
        const loaded = loadPlayback(doc);
        const reps = QUICK ? 2 : 15;
        const time = { previous: [] as number[], linear: [] as number[] };
        const hook = { previous: [] as number[], linear: [] as number[] };
        let previousError: string | undefined;
        let events = 0;
        // Alternate the two implementations so drift affects both alike.
        for (let rep = 0; rep < reps + 2; rep++) {
          for (const variant of ['previous', 'linear'] as const) {
            const t0 = performance.now();
            const fresh = generatePlaybackMidi(
              loaded.playback.score,
              settings,
              loaded.renderTickShift,
            );
            const t1 = performance.now();
            try {
              for (const index of loaded.playback.keyboardTracks) {
                const track = loaded.playback.score.tracks[index];
                if (!track) continue;
                const intervals = pedalIntervals(track, fresh.tickLookup, fresh.tickShift);
                for (const midiTrack of fresh.midi.tracks)
                  (variant === 'previous' ? applyPedalReference : applyPedal)(
                    midiTrack,
                    index,
                    intervals,
                  );
              }
            } catch (error) {
              if (variant === 'previous') previousError = String(error);
              else throw error;
              continue;
            }
            const t2 = performance.now();
            events = fresh.midi.tracks.reduce((sum, track) => sum + track.events.length, 0);
            if (rep < 2) continue; // warm-up
            time[variant].push(t2 - t1);
            hook[variant].push(t2 - t0);
          }
        }
        rows.push({
          workload: name,
          events,
          previousError,
          pedal: { previous: stats(time.previous), linear: stats(time.linear) },
          generateAndPedal: { previous: stats(hook.previous), linear: stats(hook.linear) },
        });
      }
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(
        path.join(DATA_DIR, `pedal-ab${QUICK ? '-quick' : ''}.json`),
        `${JSON.stringify({ environment: environment(), rows }, null, 2)}\n`,
      );
      expect(rows.length).toBeGreaterThan(0);
    }, 3_600_000);
  },
);

// --- Load conversion A/B in one process (S3_LOAD_AB=1) -------------------------------------------

describe.runIf(process.env.S3_LOAD_AB === '1')(
  'S3 load A/B: previous vs single-validation conversion',
  () => {
    it('writes load-ab.json', () => {
      const rows: Record<string, unknown>[] = [];
      const seventeen = [
        ...s5Corpus(),
        ...s5OrderScenarios(),
        ...s5SurfaceScenarios(),
        ...s5CombinationScenarios(),
      ].find((s) => s.name.startsWith('17 melodic tracks'));
      for (const [name, doc] of [
        ['small 8x4', smallDocument()] as const,
        ['rhythm-100x4', rhythmicDocument(100)] as const,
        ...[25, 50, 100, 200, 300, 400, 600].map(
          (bars) => [`perf-${bars}`, performanceDocument(bars)] as const,
        ),
        ['perf-300 repeat count 3 at bar 7', editRepeatCount(performanceDocument(300), 7)] as const,
        ...(seventeen ? [['17 tracks, two left out', seventeen.doc] as const] : []),
      ]) {
        const reps = QUICK ? 2 : 20;
        // conversion only, and conversion + alphaTab's Render-Score MIDI + hook + AlphaSynth load
        const time = { previous: [] as number[], single: [] as number[] };
        const chain = { previous: [] as number[], single: [] as number[] };
        const settings = quietSettings();
        const synth = steppedSynth();
        const perLoad = {
          previous: { validations: 0, builds: 0 },
          single: { validations: 0, builds: 0 },
        };
        const stop = countBuilds();
        try {
          for (let rep = 0; rep < reps + 2; rep++) {
            for (const variant of ['previous', 'single'] as const) {
              const v0 = counted.validations;
              const b0 = buildCount();
              const t0 = performance.now();
              let render;
              let playback;
              if (variant === 'previous') {
                render = toAlphaTab(doc);
                playback = toPlaybackScoreReference(doc);
              } else {
                const checked = validateForConversion(doc);
                if (!checked.ok) throw new Error(`${name}: invalid`);
                render = renderScoreOf(checked.validated);
                playback = playbackScoreOf(checked.validated);
              }
              if (!render.ok || !playback.ok) throw new Error(`${name}: ${variant} path failed`);
              const elapsed = performance.now() - t0;
              const midi = renderMidi(render.score, settings);
              rewriteMidiFile(midi.file, playback, settings);
              synth.synth.loadMidiFile(midi.file);
              const whole = performance.now() - t0;
              perLoad[variant] = {
                validations: counted.validations - v0,
                builds: buildCount() - b0,
              };
              if (rep >= 2) {
                time[variant].push(elapsed);
                chain[variant].push(whole);
              }
            }
          }
        } finally {
          stop();
          synth.destroy();
        }
        rows.push({
          workload: name,
          perLoad,
          conversion: { previous: stats(time.previous), single: stats(time.single) },
          conversionToSynth: { previous: stats(chain.previous), single: stats(chain.single) },
        });
      }
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(
        path.join(DATA_DIR, `load-ab${QUICK ? '-quick' : ''}.json`),
        `${JSON.stringify({ environment: environment(), rows }, null, 2)}\n`,
      );
      expect(rows.length).toBeGreaterThan(0);
    }, 3_600_000);
  },
);

// --- O4 split: eager load vs a lazy-load prototype and the first Play (S3_LAZY_AB=1) -------------
// Production functions only; the controller is unchanged (ADR-0008 is Proposed). "Lazy load" is the
// load path with the hook's Playback MIDI replaced by an empty file, as its fail-closed path does;
// "first Play" is what deferring would move to Play: the Playback MIDI, its pedal, the player load.

describe.runIf(process.env.S3_LAZY_AB === '1')('S3 O4 split: eager vs lazy load', () => {
  it('writes lazy-ab.json', () => {
    const gc = (globalThis as { gc?: () => void }).gc;
    const heap = () => {
      gc?.();
      gc?.();
      return process.memoryUsage().heapUsed;
    };
    /** Heap kept alive by one Playback MIDI (three copies held, divided by three); null without gc. */
    const retained = (doc: MhdDocument): number | null => {
      if (!gc) return null;
      const checked = validateForConversion(doc);
      if (!checked.ok) throw new Error('invalid');
      const playback = playbackScoreOf(checked.validated);
      if (!playback.ok) throw new Error('conversion failed');
      const settings = quietSettings();
      generatePlaybackMidi(playback.score, settings); // warm, then measure
      const before = heap();
      const kept = [0, 1, 2].map(() => generatePlaybackMidi(playback.score, settings).midi);
      const after = heap();
      return kept.length === 3 ? Math.round((after - before) / 3) : null;
    };
    const rows: Record<string, unknown>[] = [];
    for (const [name, doc] of [
      ['small 8x4', smallDocument()] as const,
      ['rhythm-100x4', rhythmicDocument(100)] as const,
      ...[50, 300, 400, 600].map((bars) => [`perf-${bars}`, performanceDocument(bars)] as const),
    ]) {
      const reps = QUICK ? 2 : 20;
      const settings = quietSettings();
      const synth = steppedSynth();
      const t = {
        eagerLoad: [] as number[],
        lazyLoad: [] as number[],
        firstPlayGenerate: [] as number[],
        firstPlaySynth: [] as number[],
      };
      let events = 0;
      try {
        for (let rep = 0; rep < reps + 2; rep++) {
          // Eager: what controller.load does today (conversion, Render MIDI, hook, player load).
          let t0 = performance.now();
          let checked = validateForConversion(doc);
          if (!checked.ok) throw new Error(`${name}: invalid`);
          let render = renderScoreOf(checked.validated);
          let playback = playbackScoreOf(checked.validated);
          if (!render.ok || !playback.ok) throw new Error(`${name}: conversion failed`);
          const eager = renderMidi(render.score, settings);
          rewriteMidiFile(eager.file, playback, settings);
          synth.synth.loadMidiFile(eager.file);
          const eagerLoad = performance.now() - t0;
          events = eager.file.tracks.reduce((sum, track) => sum + track.events.length, 0);

          // Lazy load: the same without the Playback MIDI (the player gets an empty file).
          t0 = performance.now();
          checked = validateForConversion(doc);
          if (!checked.ok) throw new Error(`${name}: invalid`);
          render = renderScoreOf(checked.validated);
          playback = playbackScoreOf(checked.validated);
          if (!render.ok || !playback.ok) throw new Error(`${name}: conversion failed`);
          const lazy = renderMidi(render.score, settings);
          lazy.file.tracks.splice(0, lazy.file.tracks.length);
          synth.synth.loadMidiFile(lazy.file);
          const lazyLoad = performance.now() - t0;

          // First Play: generate the Playback MIDI on the Render tick shift, pedal, load it.
          t0 = performance.now();
          const fresh = generatePlaybackMidi(playback.score, settings, lazy.tickShift);
          for (const index of playback.keyboardTracks) {
            const track = playback.score.tracks[index];
            if (!track) continue;
            const intervals = pedalIntervals(track, fresh.tickLookup, fresh.tickShift);
            for (const midiTrack of fresh.midi.tracks) applyPedal(midiTrack, index, intervals);
          }
          const generated = performance.now() - t0;
          t0 = performance.now();
          synth.synth.loadMidiFile(fresh.midi);
          const loaded = performance.now() - t0;
          if (JSON.stringify(notes(fresh.midi)) !== JSON.stringify(notes(eager.file)))
            throw new Error(`${name}: lazy Playback MIDI differs from the eager one`);
          if (rep < 2) continue;
          t.eagerLoad.push(eagerLoad);
          t.lazyLoad.push(lazyLoad);
          t.firstPlayGenerate.push(generated);
          t.firstPlaySynth.push(loaded);
        }
      } finally {
        synth.destroy();
      }
      rows.push({
        workload: name,
        playbackMidiEvents: events,
        retainedBytesPerPlaybackMidi: retained(doc),
        eagerLoad: stats(t.eagerLoad),
        lazyLoad: stats(t.lazyLoad),
        firstPlayGenerate: stats(t.firstPlayGenerate),
        firstPlaySynthLoad: stats(t.firstPlaySynth),
      });
    }
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(
      path.join(DATA_DIR, `lazy-ab-${SESSION}${QUICK ? '-quick' : ''}.json`),
      `${JSON.stringify({ environment: { ...environment(), exposeGc: Boolean(gc) }, rows }, null, 2)}\n`,
    );
    expect(rows.length).toBeGreaterThan(0);
  }, 3_600_000);
});

// --- O4 integrated: the lazy PlaybackController itself (S3_LAZY_CONTROLLER=1) --------------------
// ADR-0008: `runController` with `play` over `offlineApi` (alphaTab's offline synthesizer in Node).
// Per single-note edit: edit → `load()` resolved, then a first Play (its Playback MIDI, pedal and
// player load through `loadMidiForScore`) and a later Play. The eager baseline is the two recorded
// O4 sessions (`lazy-ab-1.json`, `lazy-ab-2.json`: eager load of production functions) and the
// controller sessions before O4 (`session-*.json.gz`, `toReady`). Node only; not A9.

describe.runIf(process.env.S3_LAZY_CONTROLLER === '1')(
  'S3 O4: the integrated lazy controller',
  () => {
    it('writes lazy-controller.json', async () => {
      const gc = (globalThis as { gc?: () => void }).gc;
      const rows: Record<string, unknown>[] = [];
      const workloads: [string, MhdDocument, number][] = [
        ['small 8x4', smallDocument(), 50],
        ['perf-50', performanceDocument(50), 50],
        ['rhythm-100x4', rhythmicDocument(100), 30],
        ['perf-300', performanceDocument(300), 30],
        ['perf-400', performanceDocument(400), 20],
        ['perf-600', performanceDocument(600), 15],
      ];
      for (const [name, doc, n] of workloads) {
        const run = await runController(name, doc, noteEdits(doc, 'note bars 0-1', 0, 0, 1), {
          warmup: W(3),
          count: N(n),
          play: true,
        });
        const of = (pick: (r: (typeof run.measured)[number]) => number | undefined) =>
          stats(run.measured.map(pick).filter((v): v is number => v !== undefined));
        rows.push({
          workload: name,
          size: size(doc),
          load: of((r) => r.toReady),
          loadToMidiLoad: of((r) => r.toMidiLoad),
          firstPlayReturns: of((r) => r.play?.firstPlayReturns),
          firstPlayRenderMidi: of((r) => r.play?.firstPlayRenderMidi),
          firstPlayPlaybackMidi: of((r) => r.play?.firstPlayPlaybackMidi),
          firstPlayPlayerLoad: of((r) => r.play?.firstPlayPlayerLoad),
          firstPlayStart: of((r) => r.play?.firstPlayStart),
          firstPlayWork: of((r) => r.play?.firstPlayWork),
          laterPlay: of((r) => r.play?.laterPlay),
          validationsPerLoad: of((r) => r.validations),
          scoreBuildsPerLoad: of((r) => r.scoreBuilds),
          retainedByFirstPlayBytes: gc ? await retainedByFirstPlay(doc, gc) : null,
        });
      }
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(
        path.join(DATA_DIR, `lazy-controller-${SESSION}${QUICK ? '-quick' : ''}.json`),
        `${JSON.stringify({ environment: { ...environment(), exposeGc: Boolean(gc) }, rows }, null, 2)}\n`,
      );
      expect(rows.length).toBe(workloads.length);
    }, 3_600_000);
  },
);
