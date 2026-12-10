# S3 edit-loop latency audit (Phase 1 pipeline, Node)

> Status: **audit only**, 2026-12-10, branch `phase1/s3-latency-audit`. No production code, timing
> or editing semantics changed. **S3 is not met and is not re-evaluated here**: ADR-0002 A9 measures
> the real `editor-core` and RenderScheduler up to the first painted frame, and neither exists yet
> (A16 places that measurement in Phase 3). This audit measures, in Node, the Phase 1 pipeline an
> edit will drive, names its bottlenecks and prepares the decisions Phase 3 needs. Nothing here is
> an A9 result, a browser result or a selected fallback.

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

- **F1 — the `midiLoad` hook fails on large scores** (`pedal.ts:181`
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
| **O1** | `applyPedal` in linear time (single merge pass, `push` instead of array spreads); also removes F1 and the same spread in `midi.ts:70` | hook ≈ 2.6 s → ≈ 0.3 s; loadPath ≈ 3.1 s → ≈ 0.75 s (prototype: pedal 4.4 s → 0.09 s) | low: no semantic change; gate by byte-identical Playback MIDI on every input, `pedal.test.ts`, S5 parity, controller-offline tests | a bug-fix PR (owner authorisation); no ADR |
| **O2** | validate once per load: an internal, branded "validated document" passed from `controller.load` to the builders | − ≈ 145 ms (2 of 3 validations) | low–medium: A1's "never convert an invalid document" must stay provable by types; `toAlphaTab`/`toPlaybackScore` keep validating when called with `unknown` | internal API change; owner review |
| O3 | build the Playback Score without a second full `toAlphaTab` (e.g. one build, then derive the subset) | − ≈ 70 ms | medium: the Render Score must stay unchanged (A5, A28 P1 brush default only in Playback) | owner decision (A28 implementation detail) |
| O4 | **A16 option 3**: render without MIDI (`api.renderer.renderScore`) and generate MIDI on Play | − B4 − hook from the paint path (≈ 0.3 s after O1); MIDI readiness moves to Play | medium–high: `api.score`, cursor and beat lookup refer to the previous Score until Play; playback-position restore and MIDI readiness must be re-specified (A9 condition 5) | **owner decision + ADR** (changes A8.7 behaviour) |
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

1. **F1 and O1**: authorise a bug-fix pull request for `applyPedal` (linear time, no spread; the
   same spread in `midi.ts:70`), gated by a byte-identical Playback MIDI on every input. It changes
   no approved semantics. Until then, scores above ≈ 300 × 8 (or the reference document after one
   added repeat pass) cannot be played (fail closed).
2. **O2 and O3**: whether the internal builders may take an already validated document, and
   whether the Playback Score may be derived from one build.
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
