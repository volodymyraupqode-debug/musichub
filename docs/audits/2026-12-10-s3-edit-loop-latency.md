# S3 edit-loop latency audit (Phase 1 pipeline, Node)

> Status: **audit only**, 2026-12-10, branch `phase1/s3-latency-audit`. No production code, timing
> or editing semantics changed. **S3 is not met and is not re-evaluated here**: ADR-0002 A9 measures
> the real `editor-core` and RenderScheduler up to the first painted frame, and neither exists yet
> (A16 places that measurement in Phase 3). This audit measures, in Node, the Phase 1 pipeline an
> edit will drive, names its bottlenecks and prepares the decisions Phase 3 needs. Nothing here is
> an A9 result, a browser result or a selected fallback.
>
> **Update (2026-12-10):** F1 and O1 are fixed by a linear `applyPedal` (§12; merged, PR #65). O2
> (one validation per load) is implemented and O3 investigated on branch
> `phase1/load-validation-score`, not merged (§13). §4–§7 keep the baseline as measured before
> both.

## 1. The S3 contract (recovered, unchanged)

Sources: MUSIC_ENGINE.md §6, §10 (S3); ADR-0002 Amendment 3 (A9) and Amendment 6 (A16);
ROADMAP.md §Phase 0 owner decision 2, §Sprint 2 S2-10, §Phase 3; PROJECT_SPEC.md §2 (target
"< 150 ms perceived for a single-note edit on the active track"), risk R2;
[S3 spike report](../spikes/s3-edit-loop-latency.md).

| Question | Answer in the repository |
|---|---|
| What is measured | a **single-note edit** (primary scenario); typing bursts are a separate scenario that includes the RenderScheduler's 50 ms minimum interval and is never mixed in (A9) |
| Start | receipt of the single-note edit command by the editor, before RenderScheduler processing (A9) |
| End | the first **actually painted frame** in which the edited notation is visible (A9) |
| Metric | **p95 < 150 ms**; median, p95, maximum and sample count reported per scenario and environment (A9) |
| Sample | ≥ 100 single-note edits across ≥ 2 independent sessions per reference environment (A9) |
| Workload | `performanceDocument(300)`: 300 master bars × 8 tracks, page layout, alphaTab 1.9.0 defaults; edited note inside the visible viewport; visible-track and viewport configuration recorded (A9) |
| Environments | a pass claim names browser versions and hardware; Playwright WebKit is never reported as Safari; the historical Playwright runs on the Intel Mac are evidence only (A9) |
| What is inside the 150 ms | everything from the command to the painted frame: scheduler, conversion, `renderScore`, layout, paint. **MIDI readiness is outside** (a separate metric), and so is playback-position restoration (separate requirement; existing evidence: within 1 tick, playback stops on every edit, no auto-resume) |
| Closure | an A9 pass, or an A9-compliant fallback the owner explicitly selects and accepts (all five conditions of A9's fallback policy) (A16) |
| Where | Phase 3, with the real `editor-core` and RenderScheduler (A16) |
| Phase 1 duty | keep three options feasible: partial Render Score for the displayed bars, off-main-thread conversion, MIDI regeneration on play; not implement or claim them (A16 D) |

**Approved and unchanged:** A9 (criterion and fallback policy), A16 (disposition), the Strategy A
adapter (A1), the Playback Score through the `midiLoad` hook (A7, A8, A28), the sustain pedal by
note-off extension (P5), the PlaybackController's whole-document `load` (A30). **Open:** every
fallback (none selected), the three A16 options (unmeasured), the RenderScheduler policy beyond
"coalesce per frame, 50 ms while typing", and the questions in §8.

**What this audit therefore cannot do.** It cannot produce an A9 number: there is no edit
command, no scheduler, no caret overlay, and no browser paint in a Node run. It measures the parts
that exist and that an edit must go through.

## 2. The edit loop as it exists today

`editor-core` does not exist (Phase 3); no app edits a document. The only path that turns a
changed MHD into notation and playback is the PlaybackController's `load(document)`, which a
Phase 3 edit loop will call (or replace) for every edit. Traced from the source:

| # | Step | Where | Thread (browser) | Notes |
|---|---|---|---|---|
| 0 | Input event → command → new MHD | — (Phase 3) | main | **not implemented**; modelled here as a structural-sharing update (`test-support/s3-edits.ts`), < 0.1 ms |
| 0a | RenderScheduler | — (Phase 3) | main | **not implemented**; MUSIC_ENGINE.md §6: coalesce per frame, 50 ms while typing |
| 1 | `controller.load(doc)` → `toAlphaTab(doc)` | `playback/controller.ts:425` → `render/to-alphatab.ts:18` | main, synchronous | `validateDocument` (1st), build the Render Score of **every** track and bar, `score.finish()` |
| 2 | `toPlaybackScore(doc)` | `controller.ts:434` → `playback/to-playback-score.ts:23` | main, synchronous | `validateDocument` (2nd, line 27), `allocateChannels`, then `toAlphaTab(subset)` (line 57: `validateDocument` 3rd, a second full build and `finish()`) |
| 3 | `renderer.render` → `api.renderScore(score, [-1])` | `playback/renderer.ts:27` | main | alphaTab posts the Score to the render worker (`useWorkers: true`, `browser/setup.ts:72`) **and** runs `loadMidiForScore` synchronously on the main thread |
| 3a | alphaTab MIDI of the Render Score | inside alphaTab | main, synchronous | `MidiFileGenerator` on every track; its events are discarded by 3b, its tick lookup and tick shift are kept (cursor) |
| 3b | `midiLoad` hook: `rewriteMidiFile` | `playback/hook.ts:56` | main, synchronous | `generatePlaybackMidi` (`midi.ts:23`, a second generator run) then `pedalIntervals` + `applyPedal` per keyboard track (`pedal.ts`) |
| 3c | `player.loadMidiFile` | inside alphaTab | main → audio worklet | AlphaSynth prepares the sequence; `midiLoaded` |
| 4 | layout and drawing of every track | render worker | worker | whole sheet (page layout); `renderFinished`, partial images; **not measured here** (§4.3 proxy) |
| 5 | paint | browser | compositor | **not measured** |
| 6 | `midiLoaded` → channels, speed → `load()` resolves | `controller.ts` (`offMidiLoaded`, `finishIfReady`) | main | A9's separate MIDI-readiness metric |
| — | derived data | `buildTimeline` (`music-model/src/timeline/timeline.ts:215`), `buildNoteEvents` (`playback/note-events.ts:98`), `deriveMeta` (`derive/derived-meta.ts:126`) | — | **not on today's load path**; Phase 2/3 consumers (visualizer, piano roll, caret) will need them after an edit. Each starts with its own `validateDocument`; `buildNoteEvents` builds a third Render Score and runs a third `MidiFileGenerator` |
| — | persistence, serialisation | — | — | none exists (MHD v1 not stable, A24); no autosave on edit |

Steps 1–3c run synchronously in one task on the main thread: **no frame can be painted between
them**, so under A9 their sum is a floor for the edit's latency whenever the edited notation
depends on this `load` (it does today: the worker receives the Score in step 3).

Not on the critical path today: steps 4–5 run in the worker and the compositor after step 3
returns; the derived data has no consumer yet.

## 3. Method

**Harness** (test-only, `packages/music-engine`; nothing in the build):

- `src/test-support/s3-documents.ts`: `performanceDocument(bars)`, a copy of the S2 spike's
  generator (a package must not import a spike), pinned to the spike: the SHA-256 of the 50- and
  300-bar documents equals the spike's own output (asserted in the test). Also the canonical
  `band-repeats` fixture (8 × 4) and a new rhythm document (100 × 4: dotted values, triplets,
  quintuplets, grace groups of 1–3, ties across every bar line, four voices, 16ths on drums,
  tempo changes, repeats). All validate.
- `src/test-support/s3-edits.ts`: the **modelled** edit (no `editor-core`): a new MHD sharing every
  object off the path to the note (the spike's model; ±1 fret or semitone, alternating so values
  stay in range). Edit plans: notes of a track in a bar range (cycling), the same note again and
  again, ±1 bpm on a tempo change, toggling a repeat count 2 ↔ 3.
- `src/test-support/s3-bench.ts`: per edit, the stages of §2 timed with `performance.now()`
  around **production functions** (`toAlphaTab`, `toPlaybackScore`, `rewriteMidiFile`, AlphaSynth's
  `loadMidiFile`, `buildTimeline`, `buildNoteEvents`, `deriveMeta`), alphaTab's own
  `MidiFileGenerator` as `loadMidiForScore` runs it (`renderMidi`), an optional headless layout
  (`renderHeadless`: alphaTab's `ScoreRenderer` with the SVG engine in Node, one thread, every
  track, width 1300) as a **proxy** for the worker's layout, and an attribution of the hook
  (`generatePlaybackMidi`, `pedalIntervals`, `applyPedal` recomputed on a fresh Playback MIDI).
  Each stage's result is checked, so a failure cannot pass as a fast stage. A second runner drives
  the **real `createPlaybackController`** with `allTracksRenderer` over the existing `offlineApi`
  (alphaTab 1.9.0's MIDI load order around a real AlphaSynth): edit start → renderer called →
  `midiLoad` handled → `load()` resolved.
- `src/playback/s3-edit-loop.test.ts`: always-run checks (input hashes, validity and determinism
  of every edit plan, structural sharing, one note changed per edit, percentiles, every stage
  recorded, the hook attribution equals `rewriteMidiFile` note for note, the timed controller loads
  exactly the Playback MIDI of the untimed production path) and the benchmark behind
  `S3_BENCH=1`, which writes `packages/music-engine/data/s3-edit-loop/session-<id>.json.gz` (every
  record, sizes, environment); `S3_ANALYZE=1` writes `summary.md` from all sessions.

**Runs.** Two independent sessions (separate Vitest processes, run one after the other, no
coverage instrumentation). Per scenario: warm-up edits recorded separately and excluded (5 for the
primary scenarios, 3 otherwise), then 100 measured single-note edits on each primary document, 30
on edit-kind, scaling and track-count runs; a cold run (the first load of the 300 × 8 document in
a fresh worker) is recorded once per session. Statistics: nearest-rank median, p95, p99, max.

**Environment** (recorded in the data files): MacBook, Intel Core i7-9750H 2.60 GHz (12 logical
CPUs), 16 GB, macOS 26.7.3 (Darwin 25.6.0); Node v26.13.1 (V8 14.6); Vitest 5.1.1 (Node
environment); alphaTab 1.9.0. Same machine as the S3 spike. Not a browser.

```
cd packages/music-engine
S3_BENCH=1 S3_SESSION=1 pnpm exec vitest run src/playback/s3-edit-loop.test.ts -t "S3 benchmark"
S3_BENCH=1 S3_SESSION=2 pnpm exec vitest run src/playback/s3-edit-loop.test.ts -t "S3 benchmark"
S3_ANALYZE=1 pnpm exec vitest run src/playback/s3-edit-loop.test.ts -t "summary"
```

**Determinism and distortion.** Inputs and edit sequences are pure functions of their arguments
(hash-checked). Timers wrap whole stages (≈ 10 `performance.now()` calls per edit against stage
costs of ms to s). The controller runner's extra `midiLoad` listener runs after the hook and only
reads a timestamp. The attribution stages recompute outside `loadPath`. Session 2 ran about 25–40 %
slower than session 1 on the large document, and its warm-up edits were faster than its measured
ones (drift: thermal or background load on a laptop); both sessions are reported, and no
conclusion below depends on the difference.

**Excluded scenarios (both sessions):** "repeat count bar 7" on 300 × 8 **fails in production
code** (§6, F1); a drum-key edit plan was a harness error (a ±1 key on a drum beat can collide with
another key of the same beat, which validation correctly rejects) and was removed.

## 4. Results

Milliseconds, median / p95 / max, n = measured edits; session 1 · session 2. Full tables (p99,
every stage, sizes): `packages/music-engine/data/s3-edit-loop/summary.md`.

### 4.1 Load path per single-note edit (what `controller.load` does today)

`loadPath` = `toAlphaTab` + `toPlaybackScore` + `renderMidi` + `hookRewrite` + `synthLoad`: all
main-thread work in the browser except `synthLoad` (partly).

| Document | n | loadPath | of which `hookRewrite` | Controller: edit → `load()` resolved |
|---|---|---|---|---|
| small 8 × 4 (`band-repeats`) | 100 | 3 / 4 / 4 · 3 / 5 / 7 | 0 · 0 | 2 / 3 / 4 · 3 / 5 / 7 |
| `performanceDocument(50)` 50 × 8 | 100 | 188 / 272 / 476 · 190 / 251 / 374 | 113 · 116 | 174 / 205 / 225 · 222 / 278 / 488 |
| **`performanceDocument(300)` 300 × 8** | 100 | **3120 / 3791 / 5399 · 4343 / 5279 / 7096** | **2603 · 3712** | **3142 / 4426 / 5377 · 4347 / 5632 / 6605** |
| rhythm 100 × 4 (no pedal) | 100 | 129 / 163 / 192 · 152 / 196 / 491 | 27 · 30 | — |
| 300 × 8, cold (first load in the worker) | 1 | 3243 · 3351 | 2581 · 2648 | — |

### 4.2 Stage breakdown on the reference document (300 × 8, single-note edits, medians)

| Stage | Session 1 | Session 2 | Share of loadPath (S1) | Runs on |
|---|---|---|---|---|
| edit (modelled command) | 0.02 | 0.02 | — | main |
| `validateDocument` (one call) | 72 | 85 | — (3 calls inside the next two rows ≈ 216) | main |
| `toAlphaTab` (Render Score) | 137 | 162 | 4 % | main |
| `toPlaybackScore` (2 validations + second build) | 215 | 252 | 7 % | main |
| alphaTab Render-Score MIDI (`loadMidiForScore`) | 120 | 136 | 4 % | main |
| **`midiLoad` hook** | **2603** | **3712** | **83 %** | main |
| — Playback MIDI generation (attributed) | 185 | 193 | | |
| — `pedalIntervals` (attributed) | 0.4 | 0.4 | | |
| — **`applyPedal` (attributed)** | **2700** | **4525** | | |
| AlphaSynth `loadMidiFile` | 11 | 16 | < 1 % | main / worklet |
| headless SVG layout, every track (proxy, Node) | 293 (p95 402) | 400 (p95 578) | not in loadPath | worker in the browser |
| `buildTimeline` | 125 | 121 | not on the path today | — |
| `buildNoteEvents` | 306 | 364 | not on the path today | — |
| `deriveMeta` | 78 | 86 | not on the path today | — |

The PlaybackController's own overhead is small: edit → renderer called 398 · 473 ms (the two
conversions), edit → `load()` resolved 3142 · 4347 ms, within a few ms of the summed stages.

### 4.3 Edit kind and location (300 × 8 unless stated; loadPath median, S1 · S2; n = 30)

| Edit | loadPath |
|---|---|
| note, guitar, bars 0–1 (n = 100) | 3120 · 4343 |
| the same piano note again and again | 3134 · 4468 |
| note, guitar, bars 290–299 | 3166 · 4745 |
| ±1 bpm on the tempo change of bar 25 (whole timeline moves) | 3151 · 3189 |
| repeat count of bar 7, 2 ↔ 3 | **fails** (F1) |
| 200 × 8: note, bars 0–1 · repeat count of bar 7 · tempo of bar 25 | 1603 / 1590 / 1975 · 1796 / 1598 / 1579 |

Every edit costs the same: the pipeline has no incremental path, so a one-note edit, a repeated
edit of one note and a document-wide tempo or repeat change all rebuild everything.

### 4.4 Scaling (single-note edits, bars 0–1; medians, session 1)

| 8 tracks × bars | 25 | 50 | 100 | 200 | 300 |
|---|---|---|---|---|---|
| MIDI events (one track) | 10 858 | 19 470 | 38 784 | 79 502 | 118 134 |
| note-offs moved by the pedal | 410 | 740 | 1 464 | 3 004 | 4 464 |
| `validateDocument` | 5 | 13 | 24 | 49 | 72 |
| `toAlphaTab` | 8 | 19 | 39 | 88 | 137 |
| alphaTab Render-Score MIDI | 11 | 20 | 37 | 92 | 120 |
| `applyPedal` | 26 | 90 | 280 | 1 119 | 2 700 |
| headless layout | 19 | 43 | 81 | 185 | 293 |
| loadPath | 75 | 188 | 471 | 1 603 | 3 120 |

| 300 bars × tracks (first n tracks; the piano, the only pedal, is track 5) | 1 | 2 | 4 | 8 |
|---|---|---|---|---|
| loadPath | 77 | 166 | 353 | 3 120 |
| headless layout | 57 | 108 | 168 | 293 |

Validation, conversion, MIDI generation and layout grow linearly with bars and with tracks.
`applyPedal` grows quadratically: ×3.1 from 50 to 100 bars, ×4.0 from 100 to 200, ×2.4 from 200 to
300 (≈ 1.5²). Without the pedal track the 300-bar load path is linear in tracks (≈ 85 ms per
track).

## 5. Confirmed bottlenecks

| # | Where | Frequency | Contribution (300 × 8, S1 medians) | Scales with | Redundant? | Blocks the critical path? |
|---|---|---|---|---|---|---|
| **B1** | `applyPedal`, `playback/pedal.ts:167–181`: for each moved note-off, `events.indexOf(anchor)` or `events.findIndex(...)` (line 172/174) and `events.splice(position, 0, off)` (179) on the one MIDI track holding **every** track's events (alphaTab writes format 0); plus per-event array copies in `playedNotes` (105) and `byKey` (142) | once per keyboard track per load, i.e. every edit | **≈ 2.7 s of 3.1 s** (83 % of loadPath via the hook) | moved note-offs × MIDI events of the whole score: quadratic in bars, multiplied by any track count | the work is needed, its algorithm is not: a linear merge gives the same events in the same order (§7, O1) | yes: synchronous inside `api.renderScore` on the main thread |
| **B2** | `validateDocument` 3× per load: `to-alphatab.ts:19`, `to-playback-score.ts:27`, and again through `toAlphaTab(subset)` (`to-playback-score.ts:57`); each returns a deep copy | 3 per edit (+1 per `buildTimeline`, `deriveMeta`; +2 per `buildNoteEvents`) | ≈ 216 ms (3 × 72); 2 of the 3 are redundant | linear in document size | yes, 2 of 3 on the same immutable input | yes |
| **B3** | `toPlaybackScore` builds a second complete alphaTab Score (`toAlphaTab(subset)`, with `finish()`) of the same bars | once per edit | ≈ 215 ms including its two validations (≈ 70 ms without them) | linear | partly: the Render Score of the same tracks already exists | yes |
| **B4** | alphaTab's own Render-Score MIDI in `loadMidiForScore`, whose events the hook then discards (only its tick lookup and shift are used) | once per edit | ≈ 120 ms | linear | its events, yes; avoiding it means not calling `api.renderScore` with MIDI (A16 option 3) | yes |
| **B5** | layout of the whole sheet (all tracks, all bars) | once per edit | not measured in a browser; Node proxy 293–400 ms median; S3 spike, Chromium without MIDI: `renderFinished` 493 ms | linear in bars × tracks | everything outside the viewport is redundant for the first painted frame | in the worker, but the edited notation is not painted before it finishes for the edited system |
| B6 | derived data if recomputed per edit by a later consumer: `buildNoteEvents` (third Score and third MIDI generation), `buildTimeline`, `deriveMeta` | 0 today | ≈ 510 ms together | linear | each re-validates; NoteEvents repeats B3 and B4 | only if a consumer computes them synchronously before paint |

Not bottlenecks: the edit itself (0.02 ms), `pedalIntervals` (< 1 ms), AlphaSynth's
`loadMidiFile` (11–16 ms median, with 60–140 ms p95 outliers), the controller's bookkeeping.

**Consequence for S3 (inference, not a browser measurement).** In the browser, `toAlphaTab`,
`toPlaybackScore`, `loadMidiForScore` and the hook run in one synchronous task, so no frame can be
painted for about 3–4 s after each edit on 300 × 8 on this machine, before the worker's layout even
starts mattering. The S3 spike predates the pedal (PR 4c, P5): its Node stages for the same
document and machine summed to ≈ 580 ms (conversion 173, Render-Score MIDI 201, Playback MIDI 206;
spike report §3), against ≈ 3 100 ms here; the difference is almost entirely B1. This has not been
measured in a browser.

## 6. Defects found (not latency)

- **F1 — the `midiLoad` hook fails on large scores** (*fixed on `phase1/pedal-scalability`, §12*) (`pedal.ts:181`
  `track.events.splice(0, track.events.length, ...events)`): spreading the whole MIDI track as
  arguments exceeds the JavaScript engine's limit. In Node 26 it throws `RangeError: Maximum call
  stack size exceeded` for 300 × 8 plus one repeat pass (≈ 121 k events; one single edit of the
  reference document, repeat count 2 → 3), and from about 350 bars × 8 tracks; 300 × 8 (118 134
  events) works. The hook catches the error and **fails closed** (A8.3): the MIDI is emptied and
  `load()` resolves `playback-failed`, so such a score cannot be played. An engine check of
  `Array.prototype.splice(0, 0, ...array)` in the pinned Playwright browsers: Chromium 159 fails at
  125 000 arguments (118 134 passes), Firefox 159 and WebKit 27.2 pass 236 057; the limit also
  depends on the stack depth at the call. The same pattern exists in `midi.ts:70`
  (`dropTempoAfterEnd`, only when a tempo change past the end is removed). Not fixed here (the task
  is read-only); a fix is part of O1 and needs authorisation.

## 6a. Correctness check of the leading candidate (prototype, not committed)

To size O1 with evidence instead of an estimate, a throwaway copy of `applyPedal` with a linear
merge (the same targets; anchored note-offs placed before their anchor and the others before the
first event with a later tick or a note-on at the same tick, in the original sorted order; no
array spreads) was compared with the production function in Node on 79 inputs (the 29 Render
Score inputs, the 46 S5 scenarios and `performanceDocument` 25–300): the resulting event sequences
(tick, type, key, channel, track) were **identical on all 79**, and on 300 × 8 the pedal step took
**91 ms instead of 4 436 ms** (median of 3, same process). Most of the 79 inputs have few or no
pedal markings; identical output there is weak evidence, and ordering edge cases of a real
implementation still need their own tests. The prototype is not part of the branch.

## 7. Candidate optimisations (ranked; none implemented)

| Rank | Change | Expected effect on 300 × 8 (S1) | Risk | Decision needed |
|---|---|---|---|---|
| **O1** (*implemented, §12*) | `applyPedal` in linear time (single merge pass, `push` instead of array spreads); also removes F1 and the same spread in `midi.ts:70` | hook ≈ 2.6 s → ≈ 0.3 s; loadPath ≈ 3.1 s → ≈ 0.75 s (prototype: pedal 4.4 s → 0.09 s) | low: no semantic change; gate by byte-identical Playback MIDI on every input, `pedal.test.ts`, S5 parity, controller-offline tests | a bug-fix PR (owner authorisation); no ADR |
| **O2** (*implemented, §13*) | validate once per load: an internal, branded "validated document" passed from `controller.load` to the builders | − ≈ 145 ms (2 of 3 validations) | low–medium: A1's "never convert an invalid document" must stay provable by types; `toAlphaTab`/`toPlaybackScore` keep validating when called with `unknown` | internal API change; owner review |
| O3 (*investigated, not possible safely, §13*) | build the Playback Score without a second full `toAlphaTab` (e.g. one build, then derive the subset) | − ≈ 70 ms | medium: the Render Score must stay unchanged (A5, A28 P1 brush default only in Playback) | owner decision (A28 implementation detail) |
| O4 (*implemented in the controller; ADR-0008 Accepted, §14–§15; not merged*) | **A16 option 3**: render without MIDI (`api.renderer.renderScore`) and generate MIDI on Play | − B4 − hook from the paint path (≈ 0.3 s after O1); MIDI readiness moves to Play | medium–high: `api.score`, cursor and beat lookup refer to the previous Score until Play; playback-position restore and MIDI readiness must be re-specified (A9 condition 5) | **owner decision + ADR** (changes A8.7 behaviour) |
| O5 | **A16 option 1**: partial Render Score / render window for the visible bars | removes most of B5 and the linear part of conversion from the first paint; the S3 spike measured window + no MIDI at 244 ms median (Chromium) without a partial Score | high: hit-testing, caret, scrolling and the cursor need the full layout later; alphaTab `startBar`/`barCount` still transfers the whole Score (spike §6) | **owner decision + ADR**; Phase 3 |
| O6 | **A16 option 2**: conversion off the main thread | moves ≈ 0.35–0.5 s of conversion off the main thread; adds serialisation of a Score (unmeasured) | high: alphaTab's API takes a Score object on the main thread | **ADR** (worker infrastructure) |
| O7 | derived data off the paint path, computed once per document version (and NoteEvents from the Playback build instead of a third generation) | keeps ≈ 0.5 s out of every edit once Phase 2/3 consumers exist | medium: A42 defines NoteEvents from the Render Score generation; reuse must keep the S5 parity tests green | owner decision when the consumers are designed |

**What the numbers say about 150 ms.** After O1 and O2 the Node main-thread work on 300 × 8 would
still be about 0.6 s (estimate from the measured stages: 137 + 215 + 120 + ≈ 280 + 11, less two
validations), and the whole-sheet layout alone
(Node proxy ≈ 0.3–0.4 s, spike browser ≈ 0.5 s) is above 150 ms. An A9 pass on 300 × 8 therefore
needs at least O4 and O5 (or an equivalent), and probably O6; O1 is needed in every case and is the
only one that changes no approved behaviour. On 50 × 8 the current load path is ≈ 190 ms median,
≈ 100 ms of it B1.

## 8. Fallback and consistency alternatives (owner decision; none selected)

History: S3's spike measured the three MUSIC_ENGINE.md §6 fallbacks (horizontal layout, render
window, edited track only) and "decoupled MIDI"; none reached 150 ms on 300 × 8 and none was
selected (A9). A16 kept a partial Render Score, off-main-thread conversion and MIDI regeneration
on play feasible for Phase 3, unmeasured. A9's fallback policy needs, for any fallback: an explicit
owner selection, an A9 measurement, documented trade-offs and remaining excess, the owner's
acceptance of both, and separate documentation of playback-position and MIDI-readiness effects.
This section only lays out the consequences; it selects nothing.

Common ground for every strategy: the MHD document is the single source of truth and is replaced
synchronously by each command (MUSIC_ENGINE.md §7); everything below concerns what is **derived**
from it (Render Score and its layout, Playback Score and MIDI, timeline, NoteEvents, DerivedMeta).
Exports (`exportGp7`, `exportMidi`) build from the MHD on demand and never from cached derived
data, so none of the strategies can make an export stale as long as that stays true.

| Strategy | User-visible behaviour | Data consistency | Lost or reordered edits | Undo / redo | Playback | Export | Validation | Boundaries |
|---|---|---|---|---|---|---|---|---|
| **A. Defer non-essential recalculation** (MIDI and derived data after the paint, or on demand) | notation updates first; Play, the cursor's beat lookup, visualizer and piano roll lag until recomputed | derived data is versioned by document; consumers must check the version they hold | none: the MHD is updated synchronously; only derived work moves | unaffected (commands act on MHD); each undo is just another document | **A16 option 3** if MIDI moves to Play: alphaTab's `renderScore` always regenerates MIDI, so deferring it means rendering through `api.renderer.renderScore` and loading MIDI separately; `api.score`, cursor and beat events refer to the previous Score until then (S3 spike §8); playback-position restore and MIDI readiness must be re-specified (A9 condition 5) | none (built from MHD) | once per document version, before any consumer reads | needs a music-engine API to render without MIDI and load MIDI later; stays inside music-engine |
| **B. Stale derived data temporarily** (show the previous timeline/NoteEvents until recomputed) | visualizer, piano roll, caret hit-testing may briefly show the pre-edit state | explicitly inconsistent for a bounded time; every consumer must tolerate or detect it | none | an undo may arrive while a recomputation for the redone state is pending: last-document-wins with cancellation needed | A playing score uses the MIDI it has; an edit stops playback today anyway (A8.7) | none | unchanged | per-frame visuals already read `PlaybackClock`, not React state; staleness must not leak into `editor-core` (pure) |
| **C. Asynchronous scheduling** (conversion and/or MIDI in a worker; **A16 option 2**) | main thread stays responsive; results arrive one or more frames later | results tagged with the document version; out-of-order completions discarded | none, if superseded results are dropped (the controller already has `superseded`); never reorders MHD edits | unaffected | alphaTab's player and `renderScore` take a Score object on the main thread: a worker must send a serialisable form back (alphaTab JSON or MHD), whose cost is unmeasured | none | in the worker or once before posting | alphaTab stays inside music-engine; a new worker is infrastructure-adjacent (ARCHITECTURE.md, possibly an ADR) |
| **D. Coalescing edits** (RenderScheduler: one render per frame, 50 ms minimum while typing) | intermediate states of a burst are never drawn; the last one is | the rendered state always equals some committed document (the latest) | none: commands are applied in order; only renders are skipped | each command keeps its own undo entry; rendering after undo/redo is coalesced like any edit | MIDI regenerated once per coalesced render | none | per command (dev builds, §7) or once per render | already in MUSIC_ENGINE.md §6; A9 keeps bursts as a separate scenario. Does not shorten a single edit |
| **E. Reject or limit over-budget operations** (e.g. refuse an edit or a score size; or switch to a degraded mode: render window, edited track only, horizontal) | a refused edit is visible as an error; a degraded mode hides context (other bars or tracks) | consistent (nothing applied, or applied fully) | a refused edit is lost to the user by design; must be explicit | undo of a refused edit is a no-op | unaffected | unaffected | unaffected | refusing valid MHD for performance contradicts the "MHD is the model" principle unless specified; degraded modes are the §6 fallbacks (render window measured at 385–478 ms on 300 × 8, not enough alone) |

Measured facts this audit adds to the decision (§4–§5): the main-thread work of today's `load`
on 300 × 8 is far above 150 ms before any layout, mostly in one function (`applyPedal`); and even
with a zero-cost main thread, laying out the whole 300 × 8 sheet costs 0.3–0.4 s in the Node proxy
(0.5 s in the spike's Chromium run), so a single-edit pass on 300 × 8 needs a partial Render Score
or a render window in any case. Decisions needed are listed in §10.

## 9. Correctness constraints on any optimisation

Every candidate in §7 must keep, and be checked against:

- **MHD invariants and A1's guarantee** that an invalid document is never converted: removing a
  redundant `validateDocument` call is only safe if the remaining one provably covers every entry
  (for example a branded "validated document" type internal to music-engine), not by assumption.
- **Transaction and undo/redo semantics** (MUSIC_ENGINE.md §7): commands stay pure functions of
  the MHD; nothing derived may feed back into a command or into the undo stack.
- **Determinism**: the same MHD gives the same Render Score, Playback MIDI, timeline and
  NoteEvents byte for byte; caches keyed by document identity must not depend on edit history.
- **Timeline and NoteEvents correctness**, including the grace-note lengths by group size
  (MUSIC_ENGINE.md §3.5 *Grace notes*) and the end of the score after a final pickup (§3.5 *End of
  the score*): `playback/grace-timing.test.ts`, `playback/score-end.test.ts`.
- **S5 parity and its intentional differences** (A12, A29, A38, P5, A42/A5, A51, A52):
  `playback/s5-parity.test.ts` must stay green unchanged. For a timing-related optimisation it is
  the primary regression gate: it compares the timeline, NoteEvents and the MIDI export with the
  MIDI the player loads on 46 scenarios and 29 inputs, and it is shown to detect both historical
  timing defects. A change to `applyPedal` is covered by its `pedal` scenario and P5 rule; a
  byte-level comparison of the full Playback MIDI before and after on every input is stronger and
  should be added with such a change.
- **The sustain pedal rules P5** (`pedal.ts` header: rules 1–4, simultaneous transitions, the end
  of the score) and their tests (`playback/pedal.test.ts`, controller-offline tests).
- **MIDI and GP7 export correctness**: byte-checked fixtures (`fixtures/export/midi`, `gp7`) must
  stay byte-identical.
- **Public API and boundaries**: alphaTab stays inside `packages/music-engine`; no alphaTab type
  in public declarations; `music-model` stays pure; `PlaybackController.load(document)` keeps its
  contract (A30) unless an ADR changes it.
- **Not reopened here**: A10/D1 (deferred, A29) and the "ending bar that opens the next repeat"
  structure (open decision).

## 10. Owner decisions needed (none taken here)

1. ~~**F1 and O1**~~ (*implemented on `phase1/pedal-scalability`, §12; awaiting review*): authorise a bug-fix pull request for `applyPedal` (linear time, no spread; the
   same spread in `midi.ts:70`), gated by a byte-identical Playback MIDI on every input. It changes
   no approved semantics. Until then, scores above ≈ 300 × 8 (or the reference document after one
   added repeat pass) cannot be played (fail closed).
2. ~~**O2 and O3**~~ (*O2 implemented, O3 shown unsafe or slower, §13; awaiting review*): whether
   the internal builders may take an already validated document, and whether the Playback Score
   may be derived from one build.
3. **The A16 options for Phase 3**: which of a partial Render Score (O5), MIDI on Play (O4) and
   off-main-thread conversion (O6) to measure first under A9, each with its ADR where it changes an
   approved decision.
4. **The fallback strategies of §8** (deferral, stale derived data, asynchronous work, coalescing,
   refusal or degraded modes): which are acceptable in principle, before Phase 3 designs the
   RenderScheduler; A9's fallback policy then applies to the chosen one.
5. **Derived data after an edit** (O7): synchronous before paint, or per document version after
   paint, when the visualizer and piano roll consume it.

## 11. What is measured and what is not

- **Measured (Node, this machine):** processing time of the production conversion, MIDI and hook
  functions, AlphaSynth's MIDI load, derived data, and the real PlaybackController over the offline
  API; 2 sessions; ≥ 100 single-note edits per primary document; edit kinds; scaling with bars and
  tracks; one engine-limit check in Playwright's browsers.
- **Proxy only:** layout (headless SVG `ScoreRenderer` in Node, one thread, no fonts or canvas): an
  indication of the worker's cost, not its value.
- **Not measured:** anything in a browser for this audit (main-thread blocking, worker layout, Score
  transfer to the worker, paint, input events); `editor-core` commands, undo/redo and the
  RenderScheduler (they do not exist); Safari, Firefox and Chromium as browsers; other hardware;
  memory and GC behaviour beyond what the timings include; playback-position restoration (unchanged
  since the spike: within 1 tick).
- **No A9 result**: S3 stays not met; Phase 3 owns the A9 measurement (A16).

## 12. Fix for F1 and O1: linear `applyPedal` (merged, PR #65)

Production changes, limited to the pedal step and event-array safety: `playback/pedal.ts`
(`playedNotes`, `applyPedal`, new internal `latestUp` and `isMonotone`) and `playback/midi.ts`
(`dropTempoAfterEnd`). No other optimisation of §7 (O2–O7), no `editor-core` or RenderScheduler, no
fallback; A10/D1 and the refused ending-bar structure untouched.

### 12.1 The placement semantics of the previous code (established before choosing the algorithm)

Read from the previous code (commit `31b6eaa`) and pinned by hand-written tests with stated orders
(`playback/pedal-equivalence.test.ts`, *placement rules*), each also checked against that code:

1. **Pairing**: note-on/note-off pairs of the keyboard track only, per channel and key, first in
   first out (overlapping notes of one key pair in order; an unpaired note-off is ignored; other
   tracks, also on a shared channel, are never paired or moved).
2. **Rules 1–2**: a note is held to the largest `up` of all intervals with `down < off` and
   `up > on`; a note ending exactly at `down`, starting exactly at `up`, or already ending at or
   after `up` keeps its note-off.
3. **Rule 3**: a held note ends at the next note-on of the same channel and key if that starts
   before the pedal target; if that note-on is at or before the note's own note-off, nothing moves;
   if the new end is that note-on's tick, the note-off is **anchored** to it.
4. **Processing order** of moved note-offs: target tick, then original position in the track.
5. **Slot**: all moved note-offs are taken out; each goes back directly before its anchor, otherwise
   before the first remaining event that is later than its tick or a note-on at its tick, otherwise
   at the end. The search is by list position, not by tick: on a track that is not sorted by tick
   (alphaTab's are sorted) the slot is the first such event in list order (pinned by its own test).
6. **Same slot**: note-offs placed into one slot keep the processing order (a later insertion lands
   after earlier ones, directly before the slot's event). A slot is never another moved note-off,
   because note-offs are processed in ascending tick order.
7. Only `tick` of moved note-offs changes; no event is created, dropped, duplicated or otherwise
   modified; the result is a pure function of the input track and intervals.

**Existing ambiguities, kept as they are (not new semantics):** the list-order slot on unsorted
tracks (item 5); the anchor fallback (`indexOf(anchor) < 0`) is unreachable because an anchor is a
note-on of the track and note-ons are never removed, but the new code keeps the same fallback.

### 12.2 Algorithm and complexity

- **Pairing**: per-key queues with a read index instead of copying an array on every event
  (previously `[...list, event]` and `shift()`): O(E).
- **Rules 1–2**: when the intervals are sorted by `down` with non-decreasing `up` (what
  `pedalIntervals` returns, checked in O(I)), the qualifying intervals are a prefix by `down` and
  the last of them has the largest `up`: a binary search per note, O(N log I). Otherwise the
  previous scan of every interval is used (O(N · I)), so arbitrary interval lists behave as before.
- **Rule 3**: per-key lists with `push`: O(N).
- **Placement**: one index map of the remaining events; a single forward scan finds every unanchored
  slot (the first remaining event matching "later tick, or note-on at the tick" never moves back as
  the tick grows, which holds for any list order); anchored slots by index lookup; the track is
  refilled in one pass. O(E + M log M) for M moved note-offs (the sort), instead of O(M · E).
- **Write-back**: `events.length = 0` and `push` per event, in place: no array is spread into
  function arguments, so no engine argument limit applies. The same change in `dropTempoAfterEnd`.

Overall O(E + N log I + M log M) per keyboard track, against the previous O(M · E) (plus the
quadratic per-event array copies).

**Other spread-argument calls checked and left unchanged** (bounded, not event-sized):
`hook.ts:70` spreads the MIDI file's track list (one track: alphaTab writes format 0);
`render/bars.ts:105` `Math.max` over a staff's bars (one value per bar);
`playback/repeat-order.ts:47` warnings; `import/keys.ts:25` and music-model
`derive/transposition.ts:23` a handful of key candidates. A score above ~100 000 bars per staff would
reach the engine limit in `bars.ts:105`; recorded, not changed here.

### 12.3 Equivalence and regression coverage

The previous function is kept verbatim as a test oracle (`test-support/pedal-reference.ts`;
`applyPedalReferenceUnbounded` differs only in its final write-back, so it can judge tracks above
the argument limit).

| Test | What it shows |
|---|---|
| `pedal-equivalence.test.ts`, 12 placement cases | the rules of §12.1 with explicit expected orders: no intervals, empty track, other-track notes; boundaries at `down` and `up`; same-tick note-on, note-off, controller, program and tempo events; equal targets; rule 3 with other note-ons at the anchor's tick; overlapping same-key notes; an anchored and an unanchored note-off in one slot; several intervals, repeated down/up, a terminal release past the last event; shared channel and key on another track; unsorted or overlapping intervals; an unsorted track; repeated execution |
| … 5000 seeded random cases | identical events, order, ticks and return value against the oracle: 1–3 tracks, shared channels, 2–5 keys, 60–240-tick grids with many same-tick events, zero-length notes, controller, program and tempo events, 10 % unsorted tracks, unpaired note-offs, 25 % unsorted or overlapping interval lists |
| … 88 documents through the production hook | `rewriteMidiFile` output equals the Playback MIDI with the oracle's pedal, field by field (type, tick, track, channel, key, velocity, controller, program, tempo): the 29 Render Score inputs, the 46 S5 scenarios, the playback synthetic documents, two further pedal documents (two staves, a second keyboard, a guitar, a pedal held to the end), the rhythm document, `performanceDocument` 8–100, a 50-bar repeat-count edit, and `performanceDocument(300)` (≈ 118 000 events, 4 464 moved note-offs) |
| `pedal-large.test.ts`, 6 tests | 250 000 events: the previous code throws `RangeError`, the new one keeps every event exactly once, sorted, other tracks unmoved; 120 000 events equal to the unbounded oracle; the 300 × 8 reference after the repeat-count edit (≈ 120 000 events) equal to the unbounded oracle through the production hook; that document and `performanceDocument(600)` (≈ 236 000 events) through the **S5 harness** (played MIDI against NoteEvents: no note lost, duplicated or reordered, only the documented P5 and A12 differences); both loaded by the real PlaybackController over the offline API |
| `apps/web/e2e/studio-local-large-pedal.spec.ts` (Playwright Chromium, Firefox and WebKit builds; production build) | a generated pedalled MusicXML piano score (1 000 bars, ≈ 196 000 events) imported and loaded through `/studio/local` (production import, controller, hook): `ready`, no error, no page error. Loading only: nothing played or listened to; not Google Chrome, a Firefox release or Safari |

**Detection checked:** with the previous `pedal.ts` and `midi.ts` restored temporarily, all 6
large-track tests failed and the Chromium run of the browser test failed (the viewer showed the load
error; Firefox and WebKit were not run against the previous code); with the fix they pass in all
three. Existing gates unchanged and green: `pedal.test.ts`, `s5-parity.test.ts` (S5 parity),
`grace-timing.test.ts`, `score-end.test.ts` (final-pickup end), controller-offline tests, and the
byte-checked MIDI and GP7 export fixtures (unchanged).

### 12.4 Benchmark before and after

Method: the §3 harness unchanged except that the scaling runs now include 400 and 600 bars (which
failed before) and the controller runs include the 300 × 8 repeat-count edit and 600 × 8; two new
sessions (`fix-1`, `fix-2`) on the same machine and Node version as the baseline sessions 1 and 2.
Unchanged stages agree with baseline session 1 (`toAlphaTab` 137 · 138 ms, `toPlaybackScore`
215 · 218 ms, Render-Score MIDI 120 · 120 ms, layout proxy 293 · 295 ms), so session 1 is the
comparable baseline; session 2 ran slower throughout (§3). No scenario failed in the new sessions.

**Same-process A/B** (`S3_PEDAL_AB=1`, `data/s3-edit-loop/pedal-ab.json`): both implementations
alternately on the same freshly generated Playback MIDI, 15 measured repetitions after 2 warm-ups,
median / p95 ms:

| Document | MIDI events | pedal step, previous | pedal step, linear | generation + pedal, previous | generation + pedal, linear |
|---|---|---|---|---|---|
| perf-25 | 10 858 | 29.6 / 34.8 | 2.6 / 3.5 | 40.0 / 45.4 | 12.5 / 14.3 |
| perf-50 | 19 470 | 105.1 / 300.1 | 5.4 / 6.6 | 125.7 / 320.8 | 23.5 / 30.8 |
| perf-100 | 38 784 | 416.3 / 547.7 | 14.6 / 40.5 | 458.2 / 591.4 | 58.7 / 81.3 |
| perf-200 | 79 502 | 1 444.8 / 1 786.6 | 32.0 / 77.7 | 1 539.2 / 1 875.9 | 116.3 / 164.1 |
| **perf-300** | 118 134 | **3 196.0 / 4 036.8** | **60.9 / 118.8** | 3 327.1 / 4 170.2 | 190.9 / 255.1 |
| perf-300, repeat count 3 at bar 7 | 120 223 | **RangeError** | 60.8 / 100.8 | **RangeError** | 190.9 / 262.6 |
| perf-400 | 156 766 | **RangeError** | 81.0 / 137.6 | **RangeError** | 319.5 / 407.0 |
| perf-600 | 236 114 | **RangeError** | 107.8 / 112.3 | **RangeError** | 444.9 / 492.0 |

The audit prototype's ≈ 49× is reproduced against the production code: ≈ 52× on 300 × 8 (median).

**Edit loop, single-note edits, median / p95 ms** (sessions 1 · 2 before; fix-1 · fix-2 after):

| Document | Stage | Before | After |
|---|---|---|---|
| 300 × 8 (n = 100) | `applyPedal` (attributed) | 2 700 / 3 594 · 4 525 / 5 656 | 41 / 52 · 40 / 55 |
| | `midiLoad` hook | 2 603 / 3 291 · 3 712 / 4 660 | 172 / 192 · 170 / 220 |
| | load path (Node main-thread floor) | 3 120 / 3 791 · 4 343 / 5 279 | 671 / 789 · 673 / 957 |
| | **controller: edit → `load()` resolved** | **3 142 / 4 426 · 4 347 / 5 632** | **690 / 747 · 697 / 754** |
| | cold, first load (load path) | 3 243 · 3 351 | 1 098 · 853 |
| 300 × 8, repeat count bar 7 (n = 30) | load path | **failed** (F1) | 742 / 1 201 · 683 / 756 |
| | controller | not measured (failed) | 695 / 747 · 707 / 1 362 |
| 50 × 8 (n = 100) | hook | 113 / 176 · 116 / 152 | 27 / 41 · 27 / 33 |
| | controller | 174 / 205 · 222 / 278 | 105 / 128 · 110 / 202 |
| 8 × 4 (n = 100) | controller | 2 / 3 · 3 / 5 | 2 / 3 · 2 / 4 |
| 600 × 8 (n = 30) | controller | not measured (failed) | 1 445 / 1 550 · 1 431 / 1 623 |

Scaling, load path median (fix-1; before = session 1): 25 bars 53 (75), 100 bars 225 (471), 200
bars 463 (1 603), 300 bars 671 (3 120), 400 bars 937 (failed), 600 bars 1 426 (failed). `applyPedal`
is now 3 / 13 / 33 / 41 / 74 / 87 ms over those sizes: linear. The edit kind still does not matter
(300 × 8: 670–742 ms for every kind). Full tables: `data/s3-edit-loop/summary.md`.

One observation without a code change behind it: the attributed Playback MIDI generation on 300 × 8
is 117–122 ms after against 185–193 ms before; the generator is unchanged, and the likeliest cause
is less garbage-collection pressure from the previous pedal step's array copies in the same
iteration. Not investigated further.

### 12.5 Remaining bottlenecks (300 × 8, fix-1 medians)

| Stage | ms | Candidate (§7) |
|---|---|---|
| `toPlaybackScore` (2 validations + second Score build) | 218 | O2, O3 |
| `toAlphaTab` (1 validation + build) | 138 | O2, O5 |
| `midiLoad` hook (Playback MIDI generation ≈ 120, pedal ≈ 40) | 172 | O4 |
| alphaTab Render-Score MIDI (discarded events) | 120 | O4 |
| AlphaSynth `loadMidiFile` | 17 | — |
| whole-sheet layout (Node proxy, worker in the browser) | 295 | O5, O6 |
| derived data if recomputed per edit (timeline 80, NoteEvents 291, DerivedMeta 78) | 449 | O7 |

The main-thread floor of one edit on 300 × 8 is now ≈ 0.67 s in Node (was ≈ 3.1 s); the layout
proxy alone still exceeds 150 ms. **S3 / A9 remains not met**: no `editor-core`, RenderScheduler or
first-painted-frame measurement exists, and the decisions of §10 items 2–5 are still open.

### 12.6 Validation (2026-12-10, this machine)

`pnpm format:check` and `git diff --check` clean; `pnpm turbo run lint typecheck build` 28/28;
`pnpm turbo run test --force` 14/14 tasks (music-engine 2 079 passed, 3 benchmark tests skipped
unless enabled; music-model 467; web 40; ui 61); `pnpm depcruise` no violations (392 modules);
`pnpm test:e2e` 198 passed (Playwright Chromium, Firefox, WebKit; the three new large-pedal runs
included). MIDI and GP7 export fixtures byte-identical (no fixture file changed). The two new
heavy test files needed explicit timeouts: under the full parallel run, four of their cases took
longer than Vitest's 5 s default (`TestTimeoutError`, no assertion failure); they now allow 120 s.

## 13. O2 and O3: one validation per load (branch `phase1/load-validation-score`, not merged)

Production changes: `render/validated.ts` (new, internal), `render/to-alphatab.ts`
(`renderScoreOf`, `invalidRenderResult`), `playback/to-playback-score.ts` (`playbackScoreOf`),
`playback/controller.ts` (`load`). Nothing is exported from the package entry point; no alphaTab
type reaches a public declaration. Not implemented: O4–O7, `editor-core`, RenderScheduler, any
fallback, any cache.

### 13.1 Before: what one `PlaybackController.load` validated and built

| # | Call | Validates | Builds |
|---|---|---|---|
| 1 | `controller.load` → `toAlphaTab(document)` | `validateDocument(document)` → copy A | Render Score from A (all tracks) |
| 2 | `controller.load` → `toPlaybackScore(document)` | `validateDocument(document)` again → copy B (same content as A) | — |
| 3 | `toPlaybackScore` → `allocateChannels(B)`, subset S of B's playable tracks → `toAlphaTab(S)` | `validateDocument(S)` → copy C | Playback Score from C |

Three validations (each a full Zod parse into a fresh copy plus the cross-field invariants) and two
Score builds per load; on the first load in a process alphaTab's articulation table is read once
more through an alphaTex import (a third, one-time Score; `render/articulations.ts`).
Other callers, unchanged and out of this load path: `exportMidi` and `exportGp7` validate their
input (public API boundary); `exportGp7` validates its transformed document again before building;
`buildNoteEvents`, `buildTimeline` and `deriveMeta` validate their input (public, unknown runtime
input); the importer validates its converted document.

### 13.2 O2: what changed and why it is safe

- `validateForConversion(input)` runs `validateDocument` once and, when valid, returns a frozen
  `ValidatedDocument` holding the parsed copy and its warnings. Only this function creates one; it
  registers it in a module-private `WeakSet`, and `renderScoreOf` / `playbackScoreOf` throw
  `TypeError` for anything else (a forged object, or a spread copy of a real holder). The proof is
  checked at runtime, not inferred from a TypeScript type.
- `controller.load` validates once and builds both Scores from that holder. The holder lives for
  that one synchronous call and is dropped; nothing keeps it, nothing is keyed by the input object,
  and every `load` validates its input again, so a document changed in place after a valid load is
  validated afresh (tested: it fails exactly as before).
- **Call 2 removed**: it validated the same input as call 1 in the same synchronous call, so it
  could only reach the same verdict on plain data. (An input whose getters return different values
  on each read could previously be judged twice; now it is read once, and both Scores come from one
  snapshot.)
- **Call 3 removed only when it repeats call 1**: when the channel plan gives every track a
  playback channel, S has exactly the validated document's tracks in the same order, so its
  validation is a pure function of identical content. When tracks are left out (more than the A5
  plan can place), S is a different document and cross-track invariants can judge it differently,
  so it is still validated (`toAlphaTab(S)`), as before.
- **Boundaries kept**: `toAlphaTab` and `toPlaybackScore` still validate any input on every call
  (counted in the tests); every export, import, timeline, NoteEvents and DerivedMeta call is
  unchanged. Failure results are the same objects as before (`invalidRenderResult` is
  `toAlphaTab`'s former failure branch): diagnostics, issues, order.
- **Immutability**: the builders never write to the MHD. Proved by deep-freezing the validated copy
  and building both Scores (twice) from it on every corpus document: a write would throw in these
  strict-mode modules. Both Scores are built from one copy that only the holder references.

| Load | Validations | Score builds |
|---|---|---|
| every track playable (all benchmark documents) | 3 → **1** | 2 → 2 |
| tracks left out of playback (17 tracks, A5) | 3 → **2** | 2 → 2 |
| first load in a process | + 0 | + 1 (articulation table, unchanged) |

### 13.3 O3: investigated, no Score build removed

Measured on 300 × 8 (Node, medians of 10): a Render Score build is ≈ 73 ms after validation, of
which alphaTab's `finish()` is ≈ 10 ms; the rest is MusicHub's builder creating alphaTab objects and
the id map. Options considered:

- **Share one Score**: unsafe. The Playback Score is changed after its build (A5 channels on every
  track, the P1 brush default on beats); the Render Score must never be filtered or changed (A5,
  A28), it is posted to the render worker and drives alphaTab's own MIDI tick lookup, and alphaTab
  objects belong to exactly one Score.
- **Clone the Render Score** (`JsonConverter.scoreToJsObject` → `jsObjectToScore`): 189 ms, ≈ 2.6 × a
  build, and it would need a new MHD id map. Rejected on the numbers.
- **An intermediate representation**: the shareable MHD-only work inside a build (concert keys,
  endings, lookups) is a small part of it; the cost is in creating each Score's own objects. No
  evidence that an IR would pay for itself; not built.
- **Skip the Playback build's discarded notation checks**: `toPlaybackScore` drops the build's
  diagnostics. `checkFermatas` changes the Score (removes unattached fermatas), so it must run;
  `checkFinished` only reports, but costs a few ms; skipping it would add a build mode for little
  gain. Not done.

What O3 does get: the Playback Score is built from the already validated copy (no copy C, no
third validation) when every track is playable. Two Score builds per load remain, by necessity.

### 13.4 Correctness coverage (`playback/load-validation.test.ts`, 173 tests)

- **Oracle**: `test-support/playback-score-reference.ts` is the previous `toPlaybackScore`
  verbatim. On 83 documents (the 29 Render Score inputs, the 46 S5 scenarios — repeats, endings,
  D.C./D.S., graces, lead-in, voices, ties, triplet feel, pedal, final pickup, under-full last bar,
  tempo and time-signature changes, transposition, fingering, percussion — the playback synthetic
  documents, rhythm 100 × 4, `performanceDocument(50)`, a repeat-count edit, and the 17-track case
  with tracks left out) the new path's Render and Playback Scores equal the previous ones as
  alphaTab JSON (built with `Score.resetIds()` first: alphaTab's global id counters otherwise make
  two builds of one document differ, also before this change), with equal id maps, diagnostics,
  issues, channel plans and keyboard tracks, and the two Scores are distinct objects.
- **Counts**: 1 validation and 2 Score builds per load (2 and 2 with tracks left out); the public
  entry points validate on every call.
- **No bypass**: a document made invalid in place after a valid load of the same object, and
  external invalid input (not an object, a newer schema version, no master bars), fail with exactly
  `toAlphaTab`'s result and nothing reaches the player; forged and copied holders are rejected.
- **No stale Score or leakage**: one controller loads a document, a one-note edit, the same note
  edited twice, a tempo edit, a repeat-count edit, a pedalled piano released at the end, an
  independent rhythm document and the first document again; every load plays exactly the MIDI the
  untimed production path builds for that document, and the first and last loads are equal.
- **Mutation check**: with a deliberately wrong cache keyed by input identity in
  `validateForConversion`, two of these tests fail (the in-place invalid edit and the public
  entry-point count); without it they pass.
- **One-off before/after snapshot** (not committed): before changing the code, every conversion
  output for 82 documents (Score JSON hash, ids, diagnostics, issues, channel plan, hook MIDI) was
  recorded; the changed code reproduces it exactly through both the public functions and the load
  path. MIDI and GP7 export fixtures are byte-identical (no fixture changed); S5 parity, grace
  timing, final-pickup end, pedal equivalence and large-track tests unchanged and green.

### 13.5 Benchmark before and after

**Same-process A/B** (`S3_LOAD_AB=1`, `data/s3-edit-loop/load-ab.json`): the previous conversion
(`toAlphaTab` + the reference `toPlaybackScore`, as `controller.load` ran it) and the new one
(`validateForConversion` + `renderScoreOf` + `playbackScoreOf`) alternately on the same document,
20 measured repetitions after 2 warm-ups each, then alphaTab's Render-Score MIDI, the hook and
AlphaSynth's load on the result; the pedal fix active in both; median / p95 ms:

| Document | Validations | Conversion, previous | Conversion, new | Conversion → synth loaded, previous | … new |
|---|---|---|---|---|---|
| small 8 × 4 | 3 → 1 | 2.2 / 4.5 | 1.3 / 2.7 | 3.6 / 7.6 | 2.7 / 5.9 |
| rhythm 100 × 4 | 3 → 1 | 91.5 / 121.9 | 48.3 / 58.7 | 146.5 / 183.3 | 110.9 / 146.6 |
| perf-25 | 3 → 1 | 31.7 / 36.2 | 15.0 / 19.2 | 61.0 / 67.1 | 46.5 / 54.4 |
| perf-50 | 3 → 1 | 65.3 / 74.8 | 33.5 / 37.7 | 122.8 / 132.6 | 92.9 / 124.7 |
| perf-100 | 3 → 1 | 125.1 / 185.2 | 66.6 / 81.2 | 248.9 / 304.9 | 193.6 / 244.4 |
| perf-200 | 3 → 1 | 254.4 / 420.7 | 155.0 / 204.8 | 508.6 / 671.5 | 402.4 / 477.2 |
| **perf-300** | 3 → 1 | **418.5 / 461.8** | **250.3 / 310.3** | **780.9 / 835.8** | **622.3 / 675.7** |
| perf-300, repeat count 3 at bar 7 | 3 → 1 | 422.5 / 518.6 | 252.3 / 330.2 | 786.0 / 885.0 | 618.3 / 709.2 |
| perf-400 | 3 → 1 | 575.3 / 676.9 | 344.1 / 432.1 | 1 059.4 / 1 170.0 | 847.2 / 915.0 |
| perf-600 | 3 → 1 | 888.1 / 1 022.2 | 521.4 / 605.1 | 1 611.8 / 1 739.7 | 1 307.6 / 1 367.5 |
| 17 tracks, two left out | 3 → 2 | 1.7 / 3.1 | 1.4 / 1.7 | 3.0 / 4.4 | 2.6 / 3.7 |

Score builds: 2 → 2 everywhere. The conversion is ≈ 40 % shorter; the whole chain to a loaded
synthesizer ≈ 20 % on 300 × 8.

**Edit-loop sessions** (§3 harness; two new sessions `o2-1`, `o2-2` against the post-pedal sessions
`fix-1`, `fix-2`; 300 × 8 single-note edits n = 100; median / p95 ms; sessions before · after):

| Measure | Before (fix-1 · fix-2) | After (o2-1 · o2-2) |
|---|---|---|
| validations / Score builds per load | 3 / 2 | 1 / 2 (counted) |
| validation | 3 × ≈ 73 | 81 / 100 · 84 / 91 (one) |
| conversion (edit → renderer called, controller) | 363 / 429 · 364 / 423 | 258 / 306 · 244 / 285 |
| `midiLoad` phase (renderer → hook done, controller) | 301 / 356 · 302 / 371 | 362 / 427 · 367 / 420 |
| `midiLoad` hook (stage) | 172 / 192 · 170 / 220 | 207 / 314 · 216 / 242 |
| `applyPedal` (attributed) | 41 / 52 · 40 / 55 | 48 / 78 · 47 / 61 |
| **controller: edit → `load()` resolved** | **690 / 747 · 697 / 754** | **645 / 713 · 633 / 688** |
| load path (stages) | 671 / 789 · 673 / 957 | 604 / 790 · 636 / 745 |
| repeat count bar 7, controller | 695 / 747 · 707 / 1 362 | 648 / 741 · 643 / 693 |
| perf-50, controller | 105 / 128 · 110 / 202 | 98 / 125 · 95 / 105 |
| 8 × 4, controller | 2 / 3 · 2 / 4 | 2 / 4 · 2 / 4 |
| perf-400 / perf-600, load path | 937 · 932 / 1 426 · 1 430 | 886 · 865 / 1 373 · 1 325 |
| perf-600, controller | 1 445 / 1 550 · 1 431 / 1 623 | 1 363 / 1 531 · 1 356 / 1 453 |
| cold, first load (load path) | 1 098 · 853 | 856 · 945 |

No scenario failed in any session. **The sessions are not fully comparable**: the unchanged MIDI
stages (alphaTab's Render-Score MIDI 120 → 142–148 ms, the hook 170 → 207–216 ms) ran ≈ 20 %
slower in the afternoon sessions than in the morning ones, with no code change in them. A
same-process check alternating both conversions before identical MIDI stages gave equal MIDI times
(Render-Score MIDI 142 vs 137 ms, hook 201 vs 193 ms) and a whole chain of 770 → 617 ms; the
difference between the sessions is therefore drift of the machine, and the A/B table above is the
like-for-like result. In the sessions, the controller's edit → `load()` gain (≈ 50–60 ms) is smaller
than the A/B gain (≈ 160 ms) because of that drift.

### 13.6 Remaining bottlenecks (300 × 8, o2 sessions and A/B, medians)

| Stage | ms | Candidate |
|---|---|---|
| validation (one) | 80–84 | needed at the controller's boundary; a cheaper validator would be its own task |
| Render Score build | 74–77 | O5 (partial Render Score) |
| Playback Score build | 81–83 | none safe now (§13.3) |
| alphaTab's Render-Score MIDI (events discarded) | 140–150 | O4 |
| `midiLoad` hook (Playback MIDI ≈ 120–150, pedal ≈ 47) | 207–216 | O4 |
| whole-sheet layout (Node proxy) | ≈ 290 | O5, O6 |
| derived data if recomputed per edit | ≈ 450 | O7 |

The two MIDI generations are now the largest main-thread cost of a load (≈ 350 ms together);
**O4 (MIDI on Play)** is the next candidate by size, and needs its owner decision and ADR (§7, §8).

**This is document-loading latency in Node, not A9.** Edit → first painted frame is still
unmeasured: there is no `editor-core` command, no RenderScheduler, no browser paint in these runs.
**S3 / A9 remains incomplete.**

### 13.7 Validation (2026-12-10, this machine)

`pnpm format:check` and `git diff --check` clean; `pnpm turbo run lint typecheck build` 28/28;
`pnpm turbo run test --force` 14/14 tasks (music-engine 2 252 passed, 4 benchmark tests skipped
unless enabled; music-model 467; web 40; ui 61); `pnpm depcruise` no violations (395 modules);
`pnpm test:e2e` 198 passed (Playwright Chromium, Firefox and WebKit builds, the large-pedal runs
included). MIDI and GP7 export fixtures byte-identical (no fixture file changed).

## 14. O4: lazy Playback MIDI — investigation and measurements (branch `phase1/lazy-playback-midi`, not merged)

**Outcome: not wired into the PlaybackController.** Deferring the Playback MIDI changes approved
contract points (ADR-0002 A30–A32): when a Playback MIDI failure is reported, what `ready` means,
what the first Play does, seek/speed/mix before the first Play, the clock's score end, and loading
MIDI outside alphaTab's `loadMidiForScore`. They are product and contract decisions, listed with
their alternatives in [ADR-0008](../adr/0008-lazy-playback-midi.md) (Proposed). What could be done
without them is done: the lifecycle core and the measurements.

### 14.1 Findings

- `api.renderScore` with a new Score runs alphaTab's `loadMidiForScore` synchronously: alphaTab's
  own Render-Score MIDI (its tick lookup drives the cursor and beat events), `midiLoad` (the hook:
  Playback MIDI and pedal), `player.loadMidiFile`. alphaTab also reloads MIDI by itself when its
  player becomes ready. While the controller renders through `api.renderScore`, only the hook's work
  and the player's load of a full file can be deferred; alphaTab's Render-Score MIDI cannot.
- Only the player needs the Playback MIDI (Play, `seek` via `tickPosition`, speed, channel state;
  the clock driver's score end comes from `midiLoaded`). The Render Score, layout, cursor lookup,
  timeline, NoteEvents, `exportMidi` and `exportGp7` do not: neither export is touched.

### 14.2 Lifecycle core (implemented, unwired)

`playback/lazy-slot.ts`: a generic, internal slot with an explicit revision (`invalidate()` per
input), single-flight requests, reuse, stale-result rejection on completion (no reliance on
cancelling a synchronous generator), retry after failure, release of every obsolete value, and
disposal. `playback/lazy-slot.test.ts`: 15 deterministic tests with controlled promises (cases 1–12
of the task where they apply at this level: generation on request only, concurrent requests,
reuse, replacement, edit during generation, out-of-order completion, stale failure, the same object
changed in place, failure and retry, disposal while pending and when ready), and the Playback MIDI
generated through the slot equal to the eager hook's output (also after an edit and with a pedal
held to the end). The controller-level cases (Play after pause, stop, seek, repeat, editing while
playing) depend on ADR-0008's decisions and are not tested against a wired controller.

### 14.3 Measurements (`S3_LAZY_AB=1`, two sessions, `data/s3-edit-loop/lazy-ab-{1,2}.json`)

Production functions only, alternating in one process, 20 measured repetitions after 2 warm-ups,
`--expose-gc`; "eager load" is today's load (conversion, alphaTab's Render-Score MIDI, hook, player
load); "lazy load" the same with the hook's file emptied (its fail-closed path) and an empty player
load; "first Play" the deferred part: Playback MIDI with pedal, then the player's load (Node: the
offline AlphaSynth; the browser's asynchronous `midiLoaded` from the worklet is not included).
Median / p95 ms, session 1 · session 2:

| Document | Playback MIDI events | retained per Playback MIDI | eager load | lazy load | first Play: generate | first Play: player load |
|---|---|---|---|---|---|---|
| small 8 × 4 | 348 | 0.02 MB | 2.1 / 6.5 · 2.7 / 7.9 | 1.7 / 3.2 · 2.2 / 3.9 | 0.2 / 0.4 · 0.3 / 0.5 | 0.6 / 1.6 · 0.8 / 1.0 |
| rhythm 100 × 4 | 21 210 | 1.82 MB | 97.2 / 160.5 · 96.8 / 138.4 | 74.1 / 107.7 · 72.3 / 119.3 | 21.4 / 28.5 · 21.0 / 28.7 | 3.1 / 3.6 · 3.2 / 3.8 |
| perf-50 | 19 470 | 1.62 MB | 83.7 / 103.0 · 83.2 / 88.1 | 52.3 / 59.5 · 53.0 / 62.0 | 28.0 / 34.0 · 30.2 / 34.5 | 2.6 / 7.9 · 2.7 / 8.0 |
| **perf-300** | 118 134 | 10.13 MB | **526.8 / 577.0 · 510.7 / 582.1** | **349.5 / 423.3 · 336.3 / 449.5** | **171.9 / 202.9 · 160.0 / 171.9** | 17.1 / 26.2 · 17.4 / 21.4 |
| perf-400 | 156 766 | 13.00 MB | 750.3 / 859.8 · 745.8 / 879.6 | 467.8 / 519.4 · 480.2 / 638.9 | 239.1 / 300.4 · 238.0 / 265.6 | 23.4 / 29.7 · 23.4 / 24.9 |
| perf-600 | 236 114 | 19.57 MB | 1 106.7 / 1 282.7 · 1 095.1 / 1 285.0 | 749.2 / 904.8 · 731.0 / 922.8 | 352.8 / 363.4 · 348.2 / 364.8 | 25.9 / 27.4 · 26.3 / 27.9 |

Every repetition checked that the deferred Playback MIDI has the same notes as the eager one.
Reading: deferral would take ≈ 33 % off a load on 300 × 8 in Node (≈ 175 ms) and add ≈ 180–190 ms
of main-thread work plus an asynchronous player load to the first Play; a later Play with a valid
MIDI generates nothing (the slot reuses it). The "lazy load" figures are a prototype of the load,
not a measured controller; the browser's first-Play latency (generation + worker/worklet
`midiLoaded`) is unmeasured. Neither is an A9 result: **S3/A9 remains incomplete**.

### 14.4 Validation (2026-12-10, this machine)

`pnpm format:check` and `git diff --check` clean; `pnpm turbo run lint typecheck build` 28/28;
`pnpm turbo run test --force` 14/14 tasks (music-engine 2 267 passed, 5 benchmark tests skipped
unless enabled; music-model 467; web 40; ui 61); `pnpm depcruise` no violations (397 modules);
`pnpm test:e2e` 198 passed. No production behaviour changed (the slot is not used by the
controller); MIDI and GP7 fixtures byte-identical; S5 parity, grace timing, final-pickup, pedal and
O2 suites unchanged and green.

## 15. O4 implemented: the lazy PlaybackController (branch `phase1/lazy-playback-midi`, not merged)

Owner decision 2026-12-10: a Playback MIDI failure is recoverable and fails only the Play that needs
it; the other ADR-0008 points keep the existing behaviour. ADR-0008 is **Accepted** and records the
decisions. What changed (MUSIC_ENGINE.md §5 *Lazy Playback MIDI*):

- **Load.** The `midiLoad` hook defers: it silences alphaTab's Render MIDI (`silenceMidiFile`: tempo
  map, time signatures, metronome, End of Track; no channel event). `ready` = rendered, the player
  has the time line, Play can be accepted. No Playback MIDI generation, no pedal on the load path.
- **First Play.** `play()` returns true at once (`audio` `starting`), yields once, calls alphaTab's
  public `loadMidiForScore()` (audited, §2.5) in which the hook builds the Playback MIDI and pedal,
  waits for `midiLoaded`, restores the position and starts the player. Single flight and reuse
  through `lazy-slot.ts`; every other MIDI load invalidates it.
- **Failures.** Build failure → `audio` `failed`, `playback-failed`; player-load failure →
  `player-failed` (`player.midi`); the document stays `ready`; the next Play retries.
- **Clock end.** Still from `midiLoaded`; the silenced file ends at the same tick (all 45 S5
  scenarios and every `score-end.test.ts` scenario) and the same ms up to summation order
  (≤ 10⁻⁹ ms). The timeline is not the player's end for D1 (A10 deferred).
- **Second Render MIDI.** `loadMidiForScore` regenerates alphaTab's Render MIDI at the first Play
  (≈ 115 ms on 300 × 8): the measured cost of staying on alphaTab's own MIDI path.

### 15.1 Measurements

Node, the integrated controller (`S3_LAZY_CONTROLLER=1`, two sessions, `data/s3-edit-loop/lazy-controller-{1,2}.json`; single-note edits, median / p95, session 1 · 2). Eager baseline: the same harness on the merged code (O2 sessions `session-o2-{1,2}`), and the function-level O4 sessions (`lazy-ab-{1,2}`: 527 · 511 ms; same-day rerun `lazy-ab-3`: 514 ms, no drift).

| 300 × 8 | Eager (O2 sessions) | Lazy (integrated) |
|---|---:|---:|
| `load()` (edit → resolved) | 645 / 713 · 633 / 688 | **370 / 409 · 360 / 403** |
| First Play: `play()` returns | — | 0.01 · 0.01 |
| First Play: work (yield done → player Playing) | — | **319 / 361 · 311 / 337** |
| — alphaTab Render MIDI (`loadMidiForScore`) | — | 117 · 113 |
| — Playback MIDI + pedal (hook) | (in the load) | 187 · 182 |
| — player MIDI load (AlphaSynth) | (in the load) | 10.5 · 10.5 |
| — answer → Playing (restore, start) | — | 0.9 · 0.9 |
| Later Play (`play()` → Playing) | synchronous | 0.007 · 0.007 |
| Heap retained by the Playback MIDI before Play | ≈ 10.1 MB (file) | 0 |
| Heap added by the first Play (file + in-process sequencer) | — | 18.3 MB |

| Load / first Play, median (s1 · s2) | Eager load (O2) | Lazy load | First Play work |
|---|---:|---:|---:|
| small 8 × 4 | 2.4 · 2.2 | 1.8 · 2.4 | 1.0 · 1.3 |
| perf-50 | 98.5 · 95.3 | 49.9 · 49.6 | 50.5 · 50.7 |
| rhythm-100 × 4 | — | 74.1 · 73.6 | 49.5 · 49.5 |
| perf-400 | — (function-level eager 725) | 498 · 522 | 419 · 433 |
| perf-600 | 1363 · 1356 | 760 · 741 | 623 · 597 |

A load gets ≈ 43 % faster on 300 × 8 and 600 bars. The first Play after a load pays the deferred work plus alphaTab's own Render MIDI again (≈ 115 ms on 300 × 8), so load + first Play is ≈ 40–50 ms more than an eager load (689 · 671 vs 645 · 633 ms); repeated edits without Play pay only the lazy load. Browser: not measured beyond single Playwright runs (`studio-local-large-pedal.spec.ts` annotations); no first-painted-frame claim.

### 15.2 Validation

2026-12-10, this machine: `pnpm format:check` and `git diff --check` clean; `pnpm turbo run lint
typecheck build` 28/28; `pnpm turbo run test --force` 14/14 tasks (music-engine 2 305 passed, 6
benchmark tests skipped unless enabled; music-model 467; web 41; ui 61); `pnpm depcruise` no
violations (397 modules); `pnpm test:e2e` 198 passed (Playwright Chromium, Firefox, WebKit; not
Google Chrome, a Firefox release or Safari). The first e2e run failed the audio spec in all three
browsers (the clock showed 0.52 ms after the first Play: the restore moved the player by alphaTab's
tick round trip); fixed by restoring by time (ADR-0008 *Lifecycle*), with a unit test. MIDI and GP7
fixtures byte-identical; S5 parity, grace timing, final-pickup, pedal and O2 suites green.

Browser, one Playwright run each of `studio-local-large-pedal.spec.ts` (≈ 196 000 MIDI events, file
chosen → ready / Play → clock playing / later Play): Chromium 5.1 s / 2.7 s / 0.24 s, Firefox
5.4 s / 2.3 s / 0.24 s, WebKit 2.0 s / 2.5 s / 0.50 s. Single runs, no eager browser baseline, not
A9: no first-painted-frame claim. Nothing was listened to.

## 16. Browser benchmark: document load to first painted frame (branch `phase1/s3-load-paint-benchmark`, not merged)

**What this is and is not.** It measures *loading a document* in `/studio/local` and presenting its
rendered score, in Playwright's Chromium, Firefox and WebKit builds (not Google Chrome, a Firefox
release or Safari). It does **not** measure an edit: A9's interval (edit command received → first
painted frame showing the edit) needs `editor-core` and the RenderScheduler, which do not exist
yet. S3/A9 stays **open**. Node numbers of §4–§15 are a different measurement and are not mixed in.

### 16.1 Measurement model

Interval start: `load-start`, immediately before the viewer calls `controller.load(document)` (the
application's document load; for a file, `import-start` → `import-done` before it is reported
separately). Stages, from the real path (`local-viewer.tsx` → `PlaybackController.load` →
`allTracksRenderer` → `api.renderScore` → alphaTab worker layout → partial drawing):

| Mark | Source | Exactness |
|---|---|---|
| `load-start`, `load-resolved` | the viewer, around `controller.load` | exact (main thread) |
| `render-requested` | music-engine, when the controller calls the renderer (new generation) | exact |
| `render-started` | alphaTab `renderStarted` (after its synchronous Render MIDI and posting the Score to the worker) | exact event time |
| `layout-finished`, `render-finished` | alphaTab `renderFinished`, `postRenderFinished` | exact event time (main thread receives the worker's message) |
| `first-partial` | alphaTab `renderer.partialRenderFinished` after alphaTab set the part's SVG (synchronous in its handler) | exact DOM commit |
| `viewport-rendered` | first event at which every on-screen part of the current layout shows its result (`viewportRendered()`) | exact up to event granularity |
| `ui-ready` | `useLayoutEffect` after React committed `ready` | exact DOM commit |
| frame boundaries | two `requestAnimationFrame` callbacks after each commit (`nextFrame`, `presented`) | **proxy**, see below |

**Presentation semantics.** No browser exposes a paint timestamp for content inserted by script
(Paint Timing covers a page's first paints only; Element Timing is Chromium-only and not for SVG).
`presented` is the second animation-frame callback after the commit: the browser has run the
rendering update (style, layout, paint) of the frame that contains the output. It proves the
opportunity to paint, not pixels on the display (compositing and scan-out are not observable), and
can be up to one frame late. The **primary metric** is `load-start` → `frames.viewport.presented`
(*load-to-viewport-presented*): the new score laid out and all of its on-screen parts drawn
(alphaTab's default lazy loading draws off-screen parts only when they come into view). Also
reported: *load-to-first-notation-presented* (first drawn part) and *load-to-ready-presented*
(the viewer's `ready`, i.e. playable — on large scores it comes **before** the score is drawn).

**Correlation and failure handling.** Render events carry a generation (one per render the
controller requests); a run takes the first generation requested after its `load-start`; events of
any other generation are counted as stale and ignored; alphaTab's own resize renders are counted.
One run is active at a time: a later load supersedes it (`superseded`, never reported as
measured); failed loads (`load-failed`), loads without a render (`no-render`), `timeout` (180 s) and
`disposed` are recorded with their outcome. Each run cancels its frame requests and timer when it
ends; at most 200 records are kept; no Performance Timeline entries are created. The probe is inert
unless the page sets `window.__MUSICHUB_PERF__` before the app runs.

**Ownership.** music-engine's browser entry owns render progress (`onRender`, `renderGeneration`,
`viewportRendered`; MUSIC_ENGINE.md §5 *Browser playback*), the only code that sees alphaTab. The web
app owns the probe (`src/lib/perf/load-paint.ts`, pure and injectable; `perf-bridge.ts`, the browser
wiring) and the viewer's forwarding calls. Reusable for A9 later: the probe's run lifecycle,
generation correlation, frame boundaries and records; needed then: an edit command id as the run
start, the RenderScheduler's coalescing (one render generation for several edits) and the edited
bar's visibility as the commit condition.

### 16.2 Fixtures and protocol

The S3 generator documents, delivered as MHD JSON through the viewer's own load function
(`window.__musichubPerf.loadDocument`, the same `show()` a file reaches after import): no importable
format carries them unchanged — a GP7 round trip of `performanceDocument(300)` keeps 4 of its 8
tracks (11 925 of 19 425 notes). Dimensions are verified on every unit test run
(`s3-load-fixtures.test.ts`); `S3_BROWSER_FIXTURES=1` writes them with a manifest to
`apps/web/e2e/.generated/s3-load/` (git-ignored).

| Scenario | Generator | Bars × tracks (staves) | Beats | Notes | NoteEvents | SHA-256 (JSON) |
|---|---|---|---:|---:|---:|---|
| small | `smallDocument()` (band-repeats fixture) | 8 × 4 (4) | 32 | 54 | 77 | `990bd306…` |
| typical | `performanceDocument(50)` | 50 × 8 (9) | 2 400 | 3 238 | 4 792 | `10e7efbb…` (= S2 spike) |
| large | `performanceDocument(300)` | 300 × 8 (9) | 14 400 | 19 425 | 29 267 | `4447dc2d…` (= S2 spike) |
| stress-400 | `performanceDocument(400)` | 400 × 8 (9) | 19 200 | 25 900 | 38 850 | `696b5d12…` |
| stress-600 | `performanceDocument(600)` | 600 × 8 (9) | 28 800 | 38 850 | 58 534 | `fbd03136…` |
| file | `e2e/fixtures/attribution-12-bars.musicxml` through the file input (import included) | 12 bars | | | | |

Protocol (`e2e/s3-load-benchmark.spec.ts`, `S3_BROWSER_BENCH=1`, `--workers=1`): per browser and
scenario a fresh page; its first load is the **cold** sample (it also creates the alphaTab API,
workers and fonts; reported separately), then warm-up loads (small, typical, file: 5/5/3; large 3;
stress 2), then measured loads (30/30/20; large 20; stress 12/10) of the same document, each from a
known state (previous run presented, two frames, page at the top). Viewport 1280 × 720, DPR 1,
headless. Two sessions on 2026-12-10/11, commit `6d8e18d` (the `dirty` flag in the records is set
only by the results files written during the run), Intel Core i7-9750H (12 threads), macOS (Darwin 25.6, x64),
Playwright 1.65.1: Chromium 159.0.8154.6, Firefox 159.0, WebKit 27.2. Raw records and summaries:
`apps/web/e2e/results/s3-load/session-{1,2}-{chromium,firefox,webkit}.json`. A first pair of
sessions was discarded: a defect of the viewer hook (the `ready` mark keyed on a status that React
can batch unchanged) made 3 WebKit stress-600 runs time out; fixed and re-run.

### 16.3 Results (ms, median / p95, session 1 · session 2; 0 failed or timed-out runs)

*Load-to-viewport-presented* (primary):

| Scenario | Chromium | Firefox | WebKit |
|---|---|---|---|
| small | 44 / 60 · 44 / 58 | 61 / 68 · 60 / 62 | 67 / 75 · 68 / 77 |
| typical | 110 / 126 · 108 / 124 | 229 / 323 · 223 / 326 | 114 / 149 · 126 / 143 |
| large (300 × 8) | 524 / 578 · 443 / 476 | 1 234 / 5 725 · 1 219 / 5 702 | 470 / 499 · 476 / 503 |
| stress-400 | 660 / 729 · 573 / 613 | 1 577 / 1 999 · 1 475 / 12 002 | 596 / 627 · 618 / 640 |
| stress-600 | 911 / 2 509 · 844 / 890 | 2 173 / 7 211 · 2 210 / 6 911 | 919 / 1 054 · 872 / 941 |
| file (12 bars) | 44 / 46 · 45 / 46 | 55 / 64 · 54 / 58 | 66 / 71 · 67 / 70 |

Cold (first load in a fresh page), large: Chromium 1 138 · 1 071, Firefox 3 461 · 3 455, WebKit
1 273 · 1 342; stress-600: 2 185 · 1 485, 25 573 · 24 730, 2 010 · 1 950. Load-to-ready-presented
(playable), large: Chromium 316 · 281, Firefox 682 · 646, WebKit 312 · 315. Import of the 12-bar
file: 2–3 ms.

Stage medians, large (session 2: Chromium / Firefox / WebKit):

| Stage | Chromium | Firefox | WebKit |
|---|---:|---:|---:|
| conversion (`load-start` → `render-requested`: one validation, Render and Playback Score) | 141 | 374 | 149 |
| render queue (→ `render-started`: alphaTab's synchronous Render MIDI and posting the Score to its worker) | 121 | 242 | 132 |
| worker layout (→ `layout-finished`) | 159 | 463 | 149 |
| post-render handlers | 7 | 13 | 6 |
| on-screen drawing (→ `viewport-rendered`) | 3 | 4 | 6 |
| presentation (commit → `presented`) | 20 | 21 | 23 |
| `load()` resolved (Playback-ready, lazy MIDI) | 258 | 615 | 286 |

### 16.4 Findings

1. **Where the time goes (large, session 2, Chromium · WebKit):** conversion on the main thread
   32 % · 31 %; alphaTab's `renderScore` main-thread work before its worker starts (its Render MIDI,
   which O4 could not defer, plus serialising the Score) 27 % · 28 %; worker layout of all 8 tracks
   36 % · 31 %; post-render handlers, drawing the on-screen parts and presenting them 7 % · 7 % (the rest:
   gaps between the marks).
   Roughly linear in bars (300 → 600: × 1.8–1.9).
2. **Firefox** is ≈ 2.5 × slower in every main-thread stage and has reproducible stalls: in both
   sessions large-score loads 4–11 took 4–5 s in *conversion* (p95 ≈ 5.7 s), and stress-400 had
   9–10 s conversions in session 2; cold loads of 400/600 bars took 14–26 s. The cause (GC or JIT
   of the validation and Score build on large heaps) is not identified here.
3. **The score is playable before it is drawn** on large scores (ready ≈ 280–320 ms, viewport
   ≈ 440–520 ms in Chromium/WebKit): since O4 the load no longer waits for Playback MIDI, and the
   drawing waits for the worker.
4. **Presentation** costs about one to two frames (20–45 ms, WebKit's small scores the most); the
   drawing of on-screen parts is not a bottleneck (≤ 15 ms).
5. No stale events and no self-started renders were seen in any measured run.

**Next targets (evidence above; none implemented):** (a) the conversion step (one validation and
two Score builds on the main thread; off-main-thread conversion, A16); (b) alphaTab's Render MIDI
inside `renderScore` (A16 option 3: render without MIDI) — together ≈ 55–60 % of the primary
metric on large scores; (c) worker layout of every track (render only visible tracks / a partial
Render Score, A16 option 1); (d) Firefox's conversion stalls.

**Budgets (proposals for the owner, not enforced).** From these two sessions, warm loads, Chromium
and WebKit: small ≤ 100 ms p95, typical ≤ 200 ms p95, large (300 × 8) ≤ 700 ms p95, 600 bars
≤ 1 200 ms p95 — about 1.2–1.5 × the worst observed p95 except the one Chromium stress-600 outlier
session. Firefox needs its own budget once its stalls are understood. No CI threshold is added: the
absolute values depend on the machine and two sessions of one machine do not justify one; the
always-on Playwright spec (`load-paint-harness.spec.ts`) checks the measurement's validity and that
it runs on the real path (file input → import → load → render; ordered marks; drawn SVG present;
superseded loads not measured).

**Historical comparison:** none. The S2 spike's S3 numbers used its own Node/layout-proxy method,
not this browser path; the Node sessions of §4–§15 measure stage times without layout or paint. No
earlier browser measurement of this path exists.

### 16.5 Validation

2026-12-11, this machine: `pnpm format:check` and `git diff --check` clean; `pnpm turbo run lint
typecheck build` 28/28; `pnpm turbo run test --force` 14/14 tasks (music-engine 2 316 passed, 7
gated tests skipped; music-model 467; web 51; ui 61); `pnpm depcruise` no violations (404
modules); `pnpm test:e2e` 207 passed and 3 skipped (the gated benchmark, one per project) in
Playwright Chromium, Firefox and WebKit, plus 2 of the S1 spike. New tests: `load-paint.test.ts`
(10: correlation, stale generations, resize renders, failure, no render, supersede, timeout,
dispose, bounded records, missing boundaries), music-engine render progress (5),
`s3-load-fixtures.test.ts` (7), `load-paint-harness.spec.ts` (3 per browser). PlaybackController,
lazy MIDI, MIDI/GP7 export, S5, pedal and score suites unchanged and green.

### 16.6 Studio view mode (2026-12-11, branch `phase1/studio-view-mode`, not merged)

The same benchmark on the Studio layout (`session-studio-*.json`, commit `0e608b6`; Chromium
2026-12-11 01:16 UTC, WebKit and Firefox 09:52–09:57 UTC). The probe and its semantics are
unchanged; `viewportRendered()` is now false when no part of the score is on screen (a vacuous
"rendered" was possible before; the benchmark's score is always on screen at 1280 × 720).

**A regression found and fixed before the recorded session.** An intermediate Studio build (not
committed) rendered three `<select>` lists with one option per played bar (≈ 1 800 options on 600
bars) and built the timeline synchronously before the ready state: the ready state's UI commit
rose from ≈ 0 to 84–536 ms on large scores and load-to-viewport grew by 10–75 %. The bar pickers
became number inputs and the navigation is built when the page is idle; the UI commit is now 2–7 ms
in every browser.

| Load → viewport presented, median / p95 (ms) | Chromium: baseline s1 · s2 → Studio | WebKit | Firefox |
|---|---|---|---|
| small | 44/60 · 44/58 → 43/60 | 67/75 · 68/77 → 77/101 | 61/68 · 60/62 → 60/61 |
| typical | 110/126 · 108/124 → 108/128 | 114/149 · 126/143 → 149/241 | 229/323 · 223/326 → 243/359 |
| large (300 × 8) | 524/578 · 443/476 → 473/510 | 470/499 · 476/503 → 518/770 | 1234/5725 · 1219/5702 → 1358/10340 |
| stress-400 | 660/729 · 573/613 → 617/645 | 596/627 · 618/640 → 583/610 | 1577/1999 · 1475/12002 → 1757/2519 |
| stress-600 | 911/2509 · 844/890 → 910/975 | 919/1054 · 872/941 → 1114/1322 | 2173/7211 · 2210/6911 → 3289/4681 |

Load → ready presented, large: Chromium 316 · 281 → 333, WebKit 312 · 315 → 341, Firefox 682 ·
646 → 730. Reading: the Studio's own main-thread cost (UI commit) is a few milliseconds; Chromium's
clean run is inside the baseline's session-to-session range for the score and ≈ 5–15 % later for
the ready state. The WebKit and Firefox runs came right after the machine woke from sleep (a first
Firefox run was suspended by the sleep and is not recorded) and also moved in stages the UI does not
touch (Firefox stress-600 conversion 643 → 971 ms), so their differences are not attributed to the
Studio. One session per browser: no claim of a regression or an improvement beyond that.
