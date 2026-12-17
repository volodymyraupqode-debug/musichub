# ADR-0002: Own canonical document model (MHD) instead of alphaTab Score/JSON

- **Status:** Accepted. Amended 2026-11-24 with the adapter strategy from spike S2 (ROADMAP.md S2-05), see [Amendment 1](#amendment-1-2026-11-24-alphatab-adapter-strategy-spike-s2-s2-05); amended again 2026-11-24 with the playback mechanism from spike S7 (ROADMAP.md S2-07), see [Amendment 2](#amendment-2-2026-11-24-playback-score-substitution-spike-s7-s2-07); edit-loop measurements from spike S3 (ROADMAP.md S2-10) and the S3 acceptance criterion recorded in [Amendment 3](#amendment-3-2026-11-24-edit-loop-latency-spike-s3-s2-10) (criterion A9; S3 not met, no fallback selected); findings of spikes S2, S4 and S5 and an index of all Phase 0 spike results in [Amendment 4](#amendment-4-2026-11-24-phase-0-spike-findings-s2-12--status-deferred) (findings only); owner decisions on the open S5 timeline semantics (D1, D2, half-open hi-hat key, [CONV]) recorded 2026-11-25 in [Amendment 5](#amendment-5-2026-11-25-s5-timeline-semantics-owner-decisions) (decisions A10–A15; the S5 parity criterion is not yet established); the owner's S3 disposition under Q0 Option C (gap placed in Phase 3, Phase 1 architecture constraint) recorded 2026-11-25 in [Amendment 6](#amendment-6-2026-11-25-s3-owner-disposition-q0-option-c) (decision A16; A9 unchanged, S3 not met); the owner's S4 disposition under Q0 Option C (gap split between Phase 1 and Phase 7) recorded 2026-11-25 in [Amendment 7](#amendment-7-2026-11-25-s4-owner-disposition-q0-option-c) (decision A17; S4 criterion unchanged and not met); the owner's S7 disposition under Q0 Option C (sustain pedal placed in Phase 1, hand split in Phase 2) recorded 2026-11-25 in [Amendment 8](#amendment-8-2026-11-25-s7-owner-disposition-q0-option-c) (decision A18; A7–A8 unchanged, S7 not met); the owner's reading of invariant 14 for ending groups with several repeat ends (owner decision C2) recorded 2026-11-25 in [Amendment 9](#amendment-9-2026-11-25-invariant-14-for-ending-groups-with-several-repeat-ends) (decision A19; A11 refined, not replaced); MHD v1 notation semantics and the stability boundary (tenuto, slurs and invariant 16, transposing instruments, default dynamic, first saved document) recorded 2026-11-25 in [Amendment 10](#amendment-10-2026-11-25-mhd-v1-notation-semantics-and-stability-boundary) (decisions A20–A24; A15 decided); the MHD migration framework recorded 2026-11-26 in [Amendment 11](#amendment-11-2026-11-26-mhd-migration-framework) (decision A25); the production `fromAlphaTab` importer decisions K1–K13 recorded 2026-11-26 in [Amendment 12](#amendment-12-2026-11-26-production-fromalphatab-importer-pr-4a-decisions) (decision A26); the Render Score / Playback Score sequencing of `toAlphaTab` (PR 4b, PR 4c), the deferred Strategy B oracle and the endings display rule recorded 2026-12-01 in [Amendment 13](#amendment-13-2026-12-01-render-score-adapter-pr-4b-and-the-pr-4b--pr-4c-boundary) (decision A27); the Playback Score decisions for PR 4c (brush span, channel plan, shared channels, sustain pedal by note-off extension, scope) and the deferral of A10 recorded 2026-12-01 in [Amendment 14](#amendment-14-2026-12-01-playback-score-pr-4c-decisions-and-a10-deferral) (decisions A28, A29); the PlaybackController decisions (renderer ownership, settings across loads, shared-channel conflicts) recorded 2026-12-02 in [Amendment 15](#amendment-15-2026-12-02-playbackcontroller-decisions) (decisions A30–A32); the tempo-map and DerivedMeta decisions recorded 2026-12-02 in [Amendment 16](#amendment-16-2026-12-02-tempo-map-rules-and-derivedmeta) (decisions A33–A35); the timeline playback-order and tick decisions recorded 2026-12-02 in [Amendment 17](#amendment-17-2026-12-02-timeline-playback-order-and-tick-rules) (decisions A36–A41); the NoteEvent contract recorded 2026-12-02 in [Amendment 18](#amendment-18-2026-12-02-the-noteevent-contract) (decisions A42–A43); the GP7 export decisions D1–D8 recorded 2026-12-07 in [Amendment 19](#amendment-19-2026-12-07-gp7-export-from-the-render-score) (decisions A44–A48; answers A5 open question 2 and the export parts of A12, A21 and K11); the left-hand fingering numbering recorded 2026-12-07 in [Amendment 20](#amendment-20-2026-12-07-left-hand-fingering-numbering) (decision A49; answers the A6 numbering item and lifts K13; rimshot on GM 40 stays open); the MIDI export contract proposed 2026-12-09 in [Amendment 21](#amendment-21-2026-12-09-midi-export-contract) (A50–A55; approved by the owner 2026-12-09 with clarifications to A52 and A53)
- **Date:** 2026-11-21
- **Deciders:** project owner
- **Spec sections:** MUSIC_ENGINE.md §1–4; ARCHITECTURE.md §1.2
- **Evidence:** [docs/spikes/s2-mhd-to-alphatab.md](../spikes/s2-mhd-to-alphatab.md), [docs/spikes/s7-playback-score-variants.md](../spikes/s7-playback-score-variants.md), [docs/spikes/s3-edit-loop-latency.md](../spikes/s3-edit-loop-latency.md), [docs/spikes/s4-import-fidelity.md](../spikes/s4-import-fidelity.md), [docs/spikes/s5-timeline-parity.md](../spikes/s5-timeline-parity.md)

## Context

alphaTab is a rendering/playback SDK, not an editor. Its docs warn that direct model mutation can break rendering, and `JsonConverter` output is generated and unversioned.

## Decision

- Persist only the MusicHub Document (MHD), versioned via `schemaVersion` with migrations (`packages/music-model`).
- alphaTab is an adapter in `packages/music-engine` only: a fresh `Score` is built per change and `finish()` is called; alphaTab objects and IDs are never persisted.

## Consequences

- We own the editor, IDs, undo/redo and serialization. Import/export needs a coverage matrix and round-trip tests.

## Alternatives considered

- Persisting alphaTab JSON: rejected (no stability guarantee).
- Mutating alphaTab's Score as the editing model: rejected (documented as unsafe).

## Amendment 1 (2026-11-24): alphaTab adapter strategy (spike S2, S2-05)

The decision above is unchanged. Until this amendment the status read "Accepted (adapter strategy A vs B is finalised by spike S2 in Sprint 2)"; this amendment is that finalisation. It records the owner's decisions after spike S2 and its review: Q-A (strategy), Q-B (diagnostics), Q-C (playback channels; open questions listed in A5), Q-D (ottava) and Q-E (fermatas). Nothing here is implemented in production code yet; `packages/music-engine` is Phase 1 work. Spike code is never promoted as-is (spikes/README.md).

### A1. Adapter strategy (Q-A, approved)

- **Strategy A, direct construction, is the chosen direction for the production adapter** (`toAlphaTab()` in `music-engine`): build `Score`, `MasterBar`, `Track`, `Staff`, `Bar`, `Voice`, `Beat` and `Note` objects with the alphaTab model API and call `score.finish(settings)` once after construction.
- **Strategy B, alphaTex generation plus `ScoreLoader.loadAlphaTex`, is kept only as a test-only regression oracle.** It is never a production dependency. Phase 1 re-implements it in `music-engine` test support; the spike package itself is not moved.
- **B is not a fully independent oracle.** In the spike it shares the value-mapping tables and some conversion logic with A (`mapping.ts`: enums, units, percussion articulations, fermata placement). Agreement between A and B checks how each one builds the alphaTab model, not whether the mapping decisions are right. Mapping semantics need their own tests against MHD.
- **The Phase 1 regression support compares complete serialized alphaTab models** (`JsonConverter.scoreToJsObject`, alphaTab id references excluded), not only summarised facts. In S2 only the full comparison found the missing registration of articulation id 59 in A.
- **Fresh Score per conversion.** Every conversion creates a new `Score`; a rendered Score is never mutated.
- **ID map per Score.** The adapter returns a map MHD id ↔ alphaTab object (MUSIC_ENGINE.md §4.1). It is valid only for the Score it was built with and is never cached or reused across Score instances. alphaTab's own ids (`Bar.id`, `Beat.id`, `Note.id`, …) are global counters that alphaTex imports reset, so they are never keys.
- **alphaTab objects are transient adapter output** and never become persisted MHD data. MHD stays the source of truth for document semantics and ids.
- **The adapter owns** alphaTab-specific units (ticks, display transposition, string numbering), the percussion articulation mapping and the playback-channel allocation (A5). None of these are stored in MHD.
- **`validateDocument` gates conversion** in the production implementation: an invalid document is never converted. Both spike strategies accept some invalid input silently (overfull or missing bars, strings out of range in A) when the gate is bypassed.
- **alphaTab upgrades** must pass a regression suite that covers the construction assumptions found in S2: equal voice count per staff with placeholder voices, percussion staff tuning and drum-tab strings, complete articulation registration, global id reset on import, grace and tuplet tick rules, sustain pedal and fermata absent from MIDI, display transposition, the alternate-endings bitmask, and the GP7 round trip.

### A2. Conversion diagnostics (Q-B, approved direction)

- Conversion never silently rewrites or simplifies MHD to suit alphaTab.
- Every unsupported, approximated, ignored or limited feature is reported as a diagnostic.
- An invalid document or a critical conversion failure does not produce a successful result.
- Intended Phase 1 result shape:
  - success: `Score`, ID map and diagnostics;
  - failure: diagnostics only, no `Score`.
- Proposed diagnostic fields: `code`, `severity` (`info` | `warning` | `error`), `aspect` (`notation` | `playback` | `export` | `all`), `feature` (schema-level MHD path such as `note.velocity`), `mhdIds` and `detail`. Codes: `invalid-document`, `unsupported`, `approximated`, `render-limited`, `playback-ignored`, `engine-policy`, `extension-ignored`.

**Status of the spike:** the S2 spike `Loss` structure is only a partial mapping of this contract. It has a single `id` instead of `mhdIds`, and `code`, `severity` and `aspect` are optional; only the fermata checks set them. The complete contract is not implemented anywhere yet.

**Known contract gaps to close in Phase 1:**

1. Required structured fields (`code`, `severity`, `aspect`) at every emission site.
2. Several affected MHD ids per diagnostic (`mhdIds`).
3. A structured location for elements without their own id, such as an individual fermata (today two failing fermatas in one bar carry the same master-bar id and differ only in `detail`).
4. Propagation of validation warnings (e.g. `ottava-not-displayed`, `fermata-not-on-beat`) into conversion diagnostics; the spike adapters emit nothing for an ottava that cannot be shown.
5. A more expressive impact representation when one feature affects several outputs (an unplaced fermata is missing from notation and from GP7/alphaTex exports; a single `aspect` cannot express that).

### A3. Ottava (Q-D, approved)

- `Bar.ottava` keeps its enum: `15ma` | `8va` | `8vb` | `15mb`.
- It is an octave line over every beat of every voice of the current bar on that staff only, and it does not carry into the next bar.
- `Note.pitch` (and the pitch derived from string and fret) stays the sounding pitch and is never modified.
- The alphaTab mapping uses `Beat.ottava` on every beat of the bar, grace beats included, never `Bar.clefOttava`.
- In alphaTab 1.9.0 `Beat.ottava` is display-only: `MidiFileGenerator` never reads it, so MIDI note events are unchanged (verified by spike tests). alphaTab does not implement any ottava playback transposition, and none is needed because the stored pitch is the sounding pitch.
- Validator warning `ottava-not-displayed` when the octave line cannot be shown: on a percussion track or a staff with `display.standard: false`.

### A4. Fermatas (Q-E, approved)

- `MasterBar.fermatas?: Fermata[]` replaces the former boolean `fermata`. `Fermata` = `{ position: Position; type?: 'short' | 'long' }`; an omitted type is a standard (medium) fermata.
- Fermatas belong to the master bar and apply to every track and staff at their position. Several fermatas per bar are allowed; positions strictly increase (invariant 11, `positions-not-increasing`).
- `position` is a reduced fraction of the nominal bar length of the time signature, the same coordinate system as tempo and pedal positions, also in a pickup bar.
- Validator warning `fermata-not-on-beat` when no non-grace beat (rests count) of any voice, staff or track starts at the position.
- MHD stores no duration multiplier or playback policy. Fermata playback is owned by the future timeline / playback engine; alphaTab 1.9's MIDI generator does not hold fermatas.
- alphaTab draws a fermata only on a beat that starts exactly at its tick. The adapter never rounds, moves or approximates a fermata. If the position is not a whole alphaTab tick, or no non-grace beat starts there, no alphaTab fermata is created and the spike reports `unsupported` (severity `warning`, aspect `notation`); the MHD position is unchanged. Strategies A and B report identical diagnostics.

### A5. Playback channel allocation (Q-C)

**Approved decisions:**

- **Two Scores per conversion.** The adapter produces a **Render Score** and a **Playback Score**.
  - The Render Score contains every MHD track (melodic and percussion) and is used for notation and hit-testing.
  - The Playback Score contains only tracks with a conflict-free channel allocation. **Only the Playback Score may be the source of MIDI playback; the Render Score must never enter the MIDI playback pipeline.**
- MIDI channel 9 (zero-based) is reserved for percussion; percussion tracks use 9 for both primary and secondary channel. Melodic tracks use only channels 0–8 and 10–15 and never channel 9.
- Each melodic track gets its own channel whenever one is available, allocated deterministically in document order; percussion tracks do not count toward the melodic index.
- When the melodic channels run out, a track may share a channel only with an earlier track that has the **same MIDI program and bank**, choosing the earliest compatible channel. Sharing between different programs or banks is never allowed.
- If no compatible channel exists, the track is **left out of the Playback Score and stays in the Render Score**, with an `engine-policy` warning that carries the track's MHD id. MHD is not changed.
- Channel allocation is adapter policy, not part of the canonical MHD model.

**Implemented in the spike** (PR #12, `spikes/s2-mhd-to-alphatab/src/channels.ts`, `scores.ts`; evidence in the [S2-05 report](../spikes/s2-mhd-to-alphatab.md), §5.4.1):

- Up to 7 melodic tracks get consecutive channel pairs (primary, secondary); 8–15 get one own primary each and the spare channels as secondaries in document order; from the 16th, the sharing and exclusion rules above apply. Sharing is reported as an `engine-policy` diagnostic with severity `info`.
- `RenderScore` and `PlaybackScore` are distinct compile-time types; the spike's MIDI helper accepts only a `PlaybackScore`. Each Score has its own ID map.
- Tracks excluded from playback keep a placeholder channel in the Render Score; it is never a playback allocation.
- Strategy B (test-only oracle) imports both Scores and normalises their channels to the same plan, because alphaTex has no channel syntax and alphaTab 1.9.0's importer does not follow this policy (melodic channel 9 from five melodic tracks, channels above 15 from nine).

**Open questions** (not decided; nothing above answers them):

1. S7: whether alphaTab's player can play a separate Playback Score while the Render Score is displayed is not proven. *Answered by Amendment 2 (A7): not natively; through the `midiLoad` hook, with the constraints of A8.*
2. GP7 export from the Render Score can contain placeholder channels; no export policy is approved. *Answered by Amendment 19 (A44): the export writes the Playback Score's channel plan as metadata.*
3. Priority of secondary channels for bend, whammy and vibrato.
4. Mixer settings when several percussion tracks share channel 9.
5. Mute and solo for tracks that share a MIDI channel.
6. The channel policy of the future in-house MIDI output engine (`midi-engine`).
7. The performance cost of building two Scores per conversion is not measured.

### A6. Consequences and Phase 1 verification

- `packages/music-engine` (Phase 1) implements A1–A5 with the full diagnostics contract (A2) and the regression suite (A1), including tests for the two A defects found in review: the missing registration of articulation id 59, and alternate endings 33+, which Strategy A silently corrupts through 32-bit shifts (MHD keeps endings 1–99; the adapter must report them, never truncate or corrupt them).
- To verify in Phase 1: conversion and rendering in the browser render worker; audible playback; GP7 and MIDI exports opened in third-party applications; timeline parity with alphaTab (grace timing, tuplet tick truncation; spike S5).
- Unresolved owner decisions that may affect the adapter: the open questions of A5, left-hand fingering numbering, alternate endings above 8 (drawn without numbers), half-open hi-hat on GM 42 vs 46 and rimshot on GM 40, note velocity in alphaTab playback. *Left-hand fingering numbering answered by Amendment 20 (A49); half-open hi-hat by A12; rimshot on GM 40 by A58 (2026-12-17: keep GM 40, the mark is lost and reported).*

## Amendment 2 (2026-11-24): Playback Score substitution (spike S7, S2-07)

Amendment 1 and its decisions A1–A6 are unchanged. This amendment answers open question 1 of A5 with the owner's decision after spike S7 ([report](../spikes/s7-playback-score-variants.md)). Numbering continues from Amendment 1. Nothing here is implemented in production code; `packages/music-engine` is Phase 1 work.

### A7. Playback mechanism (approved)

- **The Render Score / Playback Score separation of A5 is retained.**
- alphaTab 1.9.0 has no API to play a Score other than the rendered one: every MIDI load generates MIDI from `api.score` (S7 report §3).
- The adapter substitutes the MIDI through alphaTab's public **`midiLoad`** event, in one isolated hook inside `packages/music-engine`. alphaTab fires the event synchronously with the `MidiFile` it passes to the player next. The hook replaces that file's content with MIDI generated from the Playback Score, while the Render Score keeps the time line: its tick lookup drives the cursor and beat events.
- **Evidence:** spike S7 Node tests (time axis, content, cursor beat coherence, offline mute/solo with alphaTab's synthesizer) and the real `AlphaTabApi` in Playwright Chromium and WebKit, including a control run without the hook (S7 report §6).

### A8. Constraints (approved with A7)

1. **Workaround.** Changing the `midiLoad` payload is not a documented alphaTab feature. The hook is tied to alphaTab 1.9.0 (pinned); every alphaTab upgrade re-runs the S7 evidence before it is accepted.
2. **Render Score timing.** The Playback MIDI is generated on the Render Score's tick shift, including the shift caused by before-beat grace notes of tracks excluded from playback. With its own tick shift the cursor would resolve wrong beats (S7 report §6, E3-grace). The Playback tracks must be a subset of the Render tracks with the same master bars; otherwise the hook fails closed.
3. **Fail closed.** When the hook has no Playback Score for the rendered Score, or cannot generate its MIDI on the Render time axis, it empties the MIDI and reports a failure. It never lets the Render Score's MIDI play, and never throws into alphaTab's MIDI load, which would leave the previous Score's MIDI in the player.
4. **Mute and solo** (and track volume) target Playback Score tracks, resolved by MHD id. An excluded track has no playback channel: its Render Score track is never passed to `changeTrackMute`, `changeTrackSolo` or `changeTrackVolume`, because its placeholder channel belongs to another track.
5. **Channel state after each MIDI load.** alphaTab sets channel mix volumes (on `readyForPlayback`) and transposition pitches (in `loadMidiForScore`) from the Render Score. The hook resets both from the Playback Score after every load.
6. **`exportAudio` bypasses the hook**: it regenerates MIDI from the Render Score without `midiLoad`. Audio export needs its own implementation path that uses the Playback Score.
7. **Replacing the Render Score** (a new Score object) reloads the MIDI and stops playback. Keeping the playback position across edits is spike S3 (ROADMAP S2-10).
8. **Fallback kept open.** If the hook proves unstable, the fallback in MUSIC_ENGINE.md §5.2 stays available: render the Playback Score as well, which hides excluded tracks from the notation. It is not implemented.

**Not verified by S7:** whether the sustain pedal is audible, and the hand split for one-hand practice (MUSIC_ENGINE.md §5.2); `exportAudio`, backing tracks, count-in, metronome, playback ranges and looping with the hook; the cost of generating MIDI twice per load. Manual browser verification by the owner passed with no issues observed (S7 report §8); browsers and covered steps were not specified, and it did not include the sustain pedal or the hand split.

## Amendment 3 (2026-11-24): edit-loop latency (spike S3, S2-10)

Records the measured numbers MUSIC_ENGINE.md §10 asks for and, in A9, the owner's decision on the S3 acceptance criterion. **No fallback is selected.** A1–A8 are unchanged. Evidence: [S3 report](../spikes/s3-edit-loop-latency.md).

**Historical measurements (collected before A9 was defined).** They were taken with the S3 spike's own method, not with A9: the RenderScheduler was not part of the interval, and the end point was the first animation frame after `renderFinished` (or the arrival of the rendered image of the edited bar), not a confirmed painted frame. Under A9 they are **lower bounds**, never evidence of compliance.

- Measured: the full edit loop of A1 + A7 (Strategy A conversion of the whole document into Render and Playback Score, `api.renderScore`, MIDI regeneration with the `midiLoad` hook) in Playwright Chromium and WebKit, headless, from the edit command to the next frame (median / p95): 8 bars × 4 tracks 16 / 22 ms (Chromium), 27 / 79 ms (WebKit); 50 × 8 84–98 / 147–185 ms (Chromium), 114–169 / 245–558 ms (WebKit); 300 × 8 535 / 726 ms (Chromium), 619 / 1312 ms (WebKit).
- The < 150 ms target is met for the small document only. On 300 × 8 none of the MUSIC_ENGINE.md §6 fallbacks (horizontal layout, render window, edited track only) nor decoupled MIDI reaches it; the best measured combination (render window + no MIDI regeneration) is 244 / 352 ms (Chromium). No fallback is selected.
- Bottlenecks: whole-document conversion on every edit, MIDI generated twice on the main thread (alphaTab's Render-Score MIDI and the A7 hook's Playback-Score MIDI), and worker layout of the full sheet.
- Player position: an edit during playback stops it (A8.7); restoring `tickPosition` after `midiLoaded` works within 1 tick.
- Environment as recorded in the raw artifacts (`spikes/s2-mhd-to-alphatab/data/edit-loop/`): host platform `darwin`, arch `x64`, Node v26.13.1; headless Playwright Chromium (user agent reports Chrome/159.0.8154.6; its platform text is Playwright's device emulation) and Playwright WebKit (user agent "Version/27.2"; Playwright's engine build, **not Safari**); `navigator.hardwareConcurrency` 6 (Chromium) and 8 (WebKit); viewport 1280 × 720. Firefox, Safari, mobile devices and other hardware were not measured. These runs are historical evidence only, not reference-environment results under A9.
- Not decided: whether to pursue unmeasured options for large scores (partial Render Score for the displayed bars, off-main-thread conversion, MIDI regeneration only on play).

### A9. Edit-loop latency acceptance criterion (S3, owner decision 2026-11-24)

Defines the "< 150 ms target" of MUSIC_ENGINE.md §10 (S3) and ROADMAP.md S2-10. It does not change how the historical measurements above were taken.

**Measurement interval**

- **Start:** receipt of a single-note edit command by the editor, before RenderScheduler processing.
- **End:** the first actually painted frame in which the edited notation is visible.
- **Single edits** are the primary acceptance scenario.
- **Typing bursts** are a separate scenario. Their measurements include the RenderScheduler's minimum 50 ms interval between renders and are never mixed with single-edit results.

**Performance target**

- **p95 below 150 ms**, from at least 100 measured single-note edits across at least 2 independent sessions per reference environment.
- Reported per scenario and environment: median, p95, maximum and sample count.

**Reference document**

- 300 master bars × 8 tracks: the existing S2 `performanceDocument(300)` fixture, page layout, alphaTab 1.9.0 defaults.
- All eight tracks need not fit inside the viewport at the same time. The exact visible-track and viewport configuration is recorded for every measurement.
- The edited note is inside the visible viewport, so that the first painted frame can be verified.

**Reference environments**

- The headless Playwright Chromium and WebKit results on the Intel Mac (above) are historical evidence only.
- A future pass claim names the tested browser versions and the hardware configuration. Playwright WebKit is never reported as Safari; no coverage is claimed for browsers, devices or hardware that were not measured.

**Playback position (separate requirement, unchanged)**

- After an edit during playback, the player position is restored. Existing evidence: restored within 1 tick; playback stops on every edit and does **not** resume automatically.

**MIDI readiness (separate metric)**

- The time until MIDI is ready after an edit is measured and reported. It is not part of the 150 ms notation-rendering interval.
- A fallback that defers MIDI regeneration documents when playback becomes available again.

**Fallback policy.** The alternative "or fallback selected" of the original S3 definition stays. S3 may be closed without meeting the 150 ms target only if all of the following hold:

1. the owner explicitly selects a specific fallback;
2. its latency is measured with the A9 methodology;
3. its trade-offs and remaining latency are documented;
4. the owner explicitly accepts those trade-offs and the remaining excess over 150 ms;
5. its implications for playback-position preservation and MIDI readiness are documented separately.

No fallback is selected. No measured fallback or combination has demonstrated the 150 ms target; the best measured combination (render window + no MIDI regeneration) exceeds it.

**Status (2026-11-24)**

- S3 target: **not met** for the 300 × 8 reference document.
- S3 overall: **partly done**. No fallback selected.
- The existing measurements establish the failure (they are lower bounds, and even the fastest measured edit with a visible edited bar exceeds 150 ms in every large-document variant). They cannot establish a future pass: they include neither RenderScheduler processing nor confirmation of the painted frame, and they do not meet the sample-size and environment requirements of A9.
- A future pass claim requires new measurements that include the scheduler, confirm the painted frame, and satisfy the sample-size and environment requirements above.

## Amendment 4 (2026-11-24): Phase 0 spike findings (S2-12) — status Deferred

Records the results of spikes S2, S4 and S5 that the amendments above did not yet hold, so that every Phase 0 spike result is recorded in an ADR (ROADMAP.md §Phase 0 *Exit*). **Findings only:** no decision is taken, A1–A9 are unchanged, no acceptance criterion is changed, and no missing evidence is inferred. Each figure is copied from the cited report.

### Spike S2 (ROADMAP S2-05): conversion performance

- Source: [S2 report](../spikes/s2-mhd-to-alphatab.md) §8 (`pnpm bench`, Node 26.13.1, alphaTab 1.9.0, 300 master bars × 8 tracks, 3 runs of 1 cold + 30 warm conversions; ranges are min–max over the runs, not confidence intervals).
- Warm median time to a finished Score: **Strategy A 55–63 ms**, Strategy B 105–121 ms (121–138 ms including B's id map). Warm p95: A 76–118 ms, B 174–200 ms.
- Rendering, measured separately (Node SVG, all 8 tracks, width 1300): cold 621–714 ms, warm median 397–501 ms (4 runs each). Node only, not a browser worker.
- Status: done (decision A1).

### Spike S5 (ROADMAP S2-06): timeline parity

- Source: [S5 report](../spikes/s5-timeline-parity.md) §5–§7.
- Golden scenarios: **17 of 19** reach 100 % exact note-on, note-off and tempo parity with alphaTab 1.9.0 `MidiFileGenerator` (183 note-ons in those 17). The other two are `repeat-end-after-repeat` (MHD and alphaTab disagree, **D1**) and `ending-closing-skipped` (undefined in MHD, **D2**). Totals over all 19: 194 exact, 5 pitch, 5 missing note-ons.
- S2-05 corpus (15 documents, 31,246 reference note-ons): 30,748 exact; 456 pitch, of which 454 are the half-open hi-hat (MHD GM key 42 vs alphaTab 46); 4 missing (D1/D2 order); 38 unsupported (constructs the prototype does not model). No timing, ordering, velocity, channel or extra-event mismatch.
- Status: done for every construct whose semantics MHD defines or leaves to the engine. **Open owner decisions, unchanged:** D1, D2, the half-open hi-hat key, the [CONV] conventions.

### Spike S4 (ROADMAP S2-09): import fidelity

- Source: [S4 report](../spikes/s4-import-fidelity.md) §2–§3, §6–§7.
- Corpus: **14 original, hand-authored MusicXML fixtures** (13 distinct contents plus one compressed `.mxl`; synthetic own work); **0 Guitar Pro files**.
- alphaTab 1.9.0 `MusicXmlImporter` against independently written intent: every exercised feature group matches, except three deviations: D.S. al Coda arrives as Dal Segno; spaces in part names become U+00A0; an unslashed grace with `steal-time-previous` arrives on-beat. MHD v1 cannot hold tenuto or slur (reported as conversion losses).
- alphaTab on both sides (spike converter, GP7 round trip): all 14 converted documents are valid MHD v1; the GP7 round trip keeps sounding pitch but makes non-guitar, non-percussion staves stringed. Not evidence of GP7/GP8 import fidelity.
- **Unavailable evidence:** GP3, GP4, GP5, GP6/GPX, GP7 and GP8 are not evaluated (no independent, legally usable fixtures, OQ2); public-domain MusicXML was not used. The absence of GP files is a test-data gap, not evidence about the GP importers.
- Status: **partly done**; the S4 criterion (20 public-domain/own GP3–8 + MusicXML files) is not met.

### Index of Phase 0 spike results

| Spike | ROADMAP | Status | Recorded in |
|---|---|---|---|
| S1 alphaTab under Turbopack | S2-04 | done | ADR-0004 (decision and limitations) |
| S2 MHD → alphaTab strategy | S2-05 | done | ADR-0002 A1–A6 (decisions), Amendment 4 (numbers) |
| S3 edit-loop latency | S2-10 | partly done: target not met on 300 × 8, no fallback selected | ADR-0002 Amendment 3 (numbers, criterion A9) |
| S4 import fidelity | S2-09 | partly done: GP3–GP8 not evaluated, criterion not met | ADR-0002 Amendment 4 (findings) |
| S5 timeline parity | S2-06 | done for defined semantics; D1, D2, half-open key, [CONV] open | ADR-0002 Amendment 4 (findings) |
| S6 audio clock accuracy | S2-08 | partly done: automated part only, criterion not verified | ADR-0004 Addendum (findings, Deferred) |
| S7 playback-score variants | S2-07 | done (ROADMAP); the sustain-pedal and hand-split questions of MUSIC_ENGINE.md §10 S7 were not covered ([S7 report](../spikes/s7-playback-score-variants.md) §1), so "one-hand practice audible correctly" has no evidence | ADR-0002 Amendment 2 (A7, A8) |


## Amendment 5 (2026-11-25): S5 timeline semantics (owner decisions)

The original decision, Amendments 1–4 and A1–A9 are unchanged; numbering continues from A9. On 2026-11-25 the owner approved the S5 decision package (ROADMAP.md §Phase 0, owner decision 4) for the questions that spike S5 left open ([S5 report](../spikes/s5-timeline-parity.md) §6–§7; findings in Amendment 4). The spike ran on 2026-11-24, before these decisions; its report, prototype ([`spikes/s2-mhd-to-alphatab/src/timeline/`](../../spikes/s2-mhd-to-alphatab/src/timeline/)), golden scenarios ([`scenarios.ts`](../../spikes/s2-mhd-to-alphatab/src/timeline/scenarios.ts)) and tests ([`timeline.test.ts`](../../spikes/s2-mhd-to-alphatab/src/timeline/timeline.test.ts)) are unchanged and describe the state at that time. Nothing here is implemented: `music-model` and `music-engine` are Phase 1 work.

**These decisions do not establish the S5 pass criterion** (MUSIC_ENGINE.md §10: 100 % note-on parity on fixtures). They define the semantics the Phase 1 timeline must reproduce; parity under them must still be shown by the Phase 1 timeline parity tests (ROADMAP.md §Phase 1 *Exit*).

### A10. D1 — repeat end after an earlier repeat (option D1-a, approved)

- **MHD rule kept:** MUSIC_ENGINE.md §3.3 invariant 7 stays as written: a `repeatEnd` without its own `repeatStart` repeats from the start of the piece or from the previous repeat end. For `|: 1 2 :| 3 4 :|` the MHD order is `0 1 2 1 2 3 4 3 4 5`.
- **Finding:** alphaTab 1.9.0 plays `0 1 2 1 2 3 4 1 2 1 2 3 4 5` (one repeat group from bar 1; scenario `repeat-end-after-repeat`, S5 report §6 row 2).
- **Adapter responsibility:** to reproduce the MHD order, the Playback Score built by `toAlphaTab` may set an implicit `repeatStart` on the bar after the previous repeat end. The Render Score is unchanged, so the notation shows no repeat sign the document does not have. This uses the Render Score / Playback Score separation of A5, A7 and A8.
- **Not verified:** whether alphaTab honours such an inserted start has not been tested. Phase 1 implements it and verifies it with a parity test against `MidiFileGenerator` (scenario `repeat-end-after-repeat`). If that test shows that alphaTab does not honour the implicit start, the result is reported to the owner; MHD semantics are not changed and options D1-b (adopt alphaTab's order) or D1-c (require an explicit `repeatStart`) are not chosen without a new owner decision.

### A11. D2 — closing bar skipped in a repeat pass (option D2-a, approved)

- **New MHD invariant** (MUSIC_ENGINE.md §3.3 invariant 14): in every pass before the final pass of a repeat, the pass must reach a played repeat end of that repeat's ending group. Each repeat has one closing bar, so its `alternateEndings`, if present, must list every pass from 1 to count − 1. `validateDocument` rejects documents that break it.
- **Example rejected:** `|: 1 |1. 2 :|(3×) |2.3. 3 | 4` (scenario `ending-closing-skipped`): on passes 2 and 3 the closing bar is not played.
- **alphaTab's behaviour is not adopted:** alphaTab repeats from the skipped closing bar (`0 1 2 1 1 3 4`, `Repeat.onClosing`; S5 report §6 row 3). The pattern has no MHD meaning; it is invalid.
- **Consequences:** the S2-05 fixture `repeats` contains the pattern and must be reviewed and adapted in a separately scoped Phase 1 task. Importers must report or normalise the structure; that behaviour is not specified here. Rejecting the pattern removes it from the parity denominator; it is no evidence of parity.

### A12. Half-open hi-hat — GM key 42 vs 46 (option H-a, approved)

- **MHD key kept:** the timeline reports the GM key stored in `Note.pitch` (MUSIC_ENGINE.md §3.2). A note with `pitch: 42` and `drumTechnique: 'halfOpen'` is reported as 42; the timeline never rewrites it to 46. The MHD distinction between 42 + `halfOpen` and 46 + `halfOpen` is preserved.
- **Accepted alphaTab limitation:** alphaTab 1.9.0 has one half-open articulation (92) that sounds as GM 46 and cannot distinguish 42 + `halfOpen` from 46 + `halfOpen` ([S2 report](../spikes/s2-mhd-to-alphatab.md) §5.3). Audio therefore plays 46 where the timeline reports 42 (454 note-ons in the S2-05 corpus, S5 report §6 row 1).
- **Parity tests:** the difference stays a documented exception (`pitch` category, `halfOpen`, reference key 46), as in the S5 corpus test today.
- **GP7 export risk (known, from the S2 report §5.3 and §9):** because alphaTab collapses both into one articulation, a GP7 export written from the alphaTab model cannot keep the distinction (risk "medium"; the report's mitigation "accept, or warn on export"). How the export reports it is not decided here; it belongs to the A2 diagnostics contract in Phase 1.

### A13. [CONV] rules 1–3 adopted as MHD semantics (approved)

Rules that the S5 prototype used and that match alphaTab 1.9.0 in every golden scenario that exercises them (S5 report §2, §4, §5.1) become normative MHD rules (MUSIC_ENGINE.md §3.2 *Repeats and navigation*):

1. After a D.C. or D.S. jump, repeats play only their final pass (scenarios `segno-with-repeat`, `combined`).
2. A jump inside a repeated section is taken on its last pass only (scenario `jump-inside-repeat`).
3. To Coda and Fine are ignored before the jump (scenarios `coda`, `da-capo-al-coda`, `combined` for To Coda; `da-capo-al-fine`, `segno-with-repeat` for Fine).

### A14. [CONV] rule 4 replaced by a validation limit (approved)

- **New MHD invariant** (MUSIC_ENGINE.md §3.3 invariant 15): a document contains at most one `segno` and at most one `coda` direction. `validateDocument` rejects more.
- With one marker of each, the spike's rule 4 (which segno D.S. uses, which coda To Coda uses) has a single answer. Behaviour with several segnos or codas is **not tested**: no golden scenario contains more than one, neither in the prototype nor against alphaTab. MHD claims no support for it.
- Relaxing the limit later needs its own semantic decision with tests against alphaTab.
- `segnoSegno` and `doubleCoda` are not affected: in MHD v1 they are markers that no direction jumps to (S5 report §6).

### A15. Default dynamic before the first marking (disposition, approved)

- **No MHD rule is added now.** MHD v1 does not define the dynamic before the first `Beat.dynamic`; the question stays **open** in the specification. The adapter's current assumption, *f* (Strategy A, S5 report §2 *Adapter convention*), is not an MHD rule.
- **Decision required in Phase 1**, during MHD v1 finalisation: whether *f* becomes the MHD default dynamic, or the default stays an adapter responsibility.
- **Velocity-parity implication:** alphaTab derives velocity from the dynamic (15 + 16 × dynamic, S5 report §2) and ignores `Note.velocity` (S2-05). The S5 velocity parity holds only because the prototype applies the same *f* default; MUSIC_ENGINE.md §3.2's `Note.velocity` "default from dynamic" is undefined before the first marking until this is decided.

### Phase 1 implementation and verification requirements

- D1: implement the implicit Playback Score `repeatStart` in `music-engine` and verify the MHD order against `MidiFileGenerator`; report a failure to the owner (A10).
- D2: implement invariant 14 in `validateDocument` with an issue code; review and adapt the S2-05 `repeats` fixture in a separately scoped task (A11).
- Half-open hi-hat: keep the timeline on the MHD key and keep the documented exception in the parity tests (A12).

*Phase 1 verification (2026-12-09, branch `phase1/s5-timeline-parity`; clarification, no new decision):* under A42 the NoteEvents are alphaTab's note-ons placed on MusicHub's timeline, so the Phase 1 parity subject is that timeline (order, bar ticks, tempo map, lead-in, end) with its NoteEvents, plus the MIDI export, compared with the MIDI the player loads; the S5 spike's comparison rules are kept (exact integers; tempo to 10⁻⁶). The audit (MUSIC_ENGINE.md §3.5 *S5 timeline parity*) finds parity on 46 scenarios and 29 inputs except the documented differences (A12, A29, A38, P5, A42/A5, A52, A51) and found no new defect. D1 remains unverified because A10 is deferred (A29), and the structure an ending bar that opens the next repeat remains refused; the S5 criterion is therefore not declared met.
- [CONV] 1–3: implement and test them in `music-model/timeline` (A13).
- [CONV] 4: implement invariant 15 with an issue code and test it (A14).
- Default dynamic: decide during MHD v1 finalisation (A15).
- The Phase 1 exit criterion "Timeline parity tests (S5) pass" applies under these rules. MHD v1 is unreleased, so these runtime invariants need no `schemaVersion` bump (MUSIC_ENGINE.md §3.4); they are not structural schema changes.

## Amendment 6 (2026-11-25): S3 owner disposition (Q0 Option C)

The original decision, Amendments 1–5 and A1–A15 are unchanged; numbering continues from A15. **A9 is unchanged**: its measurement interval, p95 < 150 ms target, sample and session requirements, reference document, reference-environment rules and fallback policy apply as written. This amendment records the owner's disposition of spike S3 required by the Q0 rule (ROADMAP.md §Phase 0, owner decision 2), selected from the S3 decision brief as **Option B + D**. Evidence: [S3 report](../spikes/s3-edit-loop-latency.md) and Amendment 3; both are historical and unchanged.

### A16. S3 disposition (owner decision 2026-11-25, approved)

> **S3 disposition (owner, 2026-11-25):** The S3 gap is placed in Phase 3 (Editor). ADR-0002 A9 remains unchanged; S3 remains technically not met. In Phase 3, with the real `editor-core` and RenderScheduler, the edit loop must be measured under A9 on the 300 × 8 reference document. S3 closes only through an A9 pass or an A9-compliant fallback explicitly selected and accepted by the owner.
>
> Phase 1's `toAlphaTab`, render-controller and Playback Score architecture must not preclude a partial Render Score, off-main-thread conversion, or MIDI regeneration on play.

**B — gap placed in Phase 3 (Editor).**

- **S3 remains technically not met.** The historical Playwright Chromium and WebKit measurements (Amendment 3) stay historical evidence and lower bounds under A9; none is an A9 pass, and no measured variant is a selected or accepted fallback. The best measured combination (render window + no MIDI regeneration, 244 / 352 ms Chromium, 255 / 339 ms Playwright WebKit, median / p95) exceeds the target. Playwright WebKit is not Safari.
- **Phase 3 owns the remaining S3 work** (ROADMAP.md §Phase 3): measure the real edit loop, with the real `editor-core` and RenderScheduler, under the unchanged A9 method on the 300 master bars × 8 tracks reference document (`performanceDocument(300)`), including typing bursts as A9's separate scenario; evaluate the unmeasured approaches below and/or an A9 fallback; report MIDI readiness and playback-position restoration separately from the 150 ms interval, as A9 requires.
- **Closure:** S3 closes only through an A9 pass, or through an A9-compliant fallback that the owner explicitly selects and accepts under A9's fallback policy (all five conditions). No pass claim is made without A9-compliant evidence.
- Under Q0 Option C this records S3's owner disposition (the gap is placed in a named later phase). It does not meet the S3 pass criterion of MUSIC_ENGINE.md §10.

**D — Phase 1 architecture constraint.**

- Phase 1's `toAlphaTab`, render controller and Playback Score design (A1, A5, A7, A8) must keep three approaches feasible for later evaluation: (1) partial Render Score conversion for the displayed bars, (2) off-main-thread conversion, (3) MIDI regeneration when playback starts instead of on every edit.
- These are **architectural options to keep feasible**, not approved implementations or proven optimisations. None has been measured, and no latency is claimed for any of them. Phase 1 does not have to implement them. Choosing one later needs its own measurement under A9 and, where it changes an approved decision, an ADR.

## Amendment 7 (2026-11-25): S4 owner disposition (Q0 Option C)

The original decision, Amendments 1–6 and A1–A16 are unchanged; numbering continues from A16. This amendment records the owner's disposition of spike S4 required by the Q0 rule (ROADMAP.md §Phase 0, owner decision 3), selected from the S4 decision brief as **Option 2** (split between Phase 1 and Phase 7). The S4 criterion of MUSIC_ENGINE.md §10 ("20 public-domain/own GP3–8 + MusicXML files → MHD → GP7 round-trip", coverage matrix drafted) is **unchanged and not met**. Evidence: [S4 report](../spikes/s4-import-fidelity.md) and Amendment 4; both are historical and unchanged. The fixture rules OQ2 and OQ3 (ROADMAP.md §Sprint 2) are unchanged.

### A17. S4 disposition (owner decision 2026-11-25, approved)

> **S4 disposition (owner, 2026-11-25):** S4 remains technically not met; the original criterion is unchanged.
>
> Phase 1 owns the production importer, coverage matrix and golden round-trip tests using legally usable MusicXML fixtures; the three recorded import deviations; the MHD questions concerning tenuto, slur and transposing key signature; and the GP7 stringed-staff finding.
>
> Phase 7 (Hardening & Web v1.0 launch) owns independent GP3–GP8 import evidence using legally usable fixtures under OQ2/OQ3, before v1.0. If no such fixtures are available by then, the owner will decide how Guitar Pro import is presented at launch.
>
> Missing GP evidence is not evidence of incompatibility. The spike converter is not production code.

**What stays as evidence.** The S4 spike evaluated 14 original, hand-authored MusicXML fixtures (13 distinct contents plus one `.mxl`) with alphaTab 1.9.0 against an independently written intent, and converted them with a research converter (`spikes/s2-mhd-to-alphatab/src/import/from-alphatab.ts`). This is spike evidence on synthetic files, not a production importer and not a claim about real-world editor output. The GP7 round trip used alphaTab on both sides (`Gp7Exporter` → `Gp7To8Importer`); it is **not** independent GP7 or GP8 compatibility evidence. GP3, GP4, GP5, GP6/GPX, GP7 and GP8 were **not evaluated**: no legally usable independent fixtures exist, and that is a test-data gap, not evidence of incompatibility.

**Phase 1 responsibilities** (ROADMAP.md §Phase 1; none is implemented yet):

- the production `fromAlphaTab` importer in `packages/music-engine` (the spike converter is research code and is not promoted as is);
- the coverage matrix `music-engine/COVERAGE.md` (MUSIC_ENGINE.md §4.2);
- golden round-trip tests on legally usable MusicXML fixtures;
- handling of the three recorded import deviations: D.S. al Coda arriving as Dal Segno, spaces in part names arriving as U+00A0, and an unslashed `steal-time-previous` grace arriving on the beat;
- MHD decisions on tenuto, slur (both not representable in MHD v1) and the key signature of a transposing staff (written or concert key);
- investigation and handling of the GP7 stringed-staff finding (non-guitar, non-percussion staves return as stringed staves from the alphaTab GP7 round trip; cause not isolated).

**Phase 7 responsibilities** (ROADMAP.md §Phase 7):

- independent GP3–GP8 import evidence from legally usable fixtures under OQ2/OQ3, before v1.0;
- the availability of such fixtures is not guaranteed. If none are available by then, the owner decides how Guitar Pro import is presented at launch.

**Not part of this decision.** The Phase 4 client-side import flow and import-warnings UI (ROADMAP.md §Phase 4) keep their scope. The Phase 1 exit criterion "GP7 and MIDI exports open in third-party apps" is unchanged and not verified; PROJECT_SPEC.md §2.1 states that the GP7 export opens in GP7/GP8 only, and under OQ2 no Guitar Pro is purchased, so how it will be verified is an **open verification risk**, not decided here.

Under Q0 Option C this records S4's owner disposition. It does not meet the S4 pass criterion.

## Amendment 8 (2026-11-25): S7 owner disposition (Q0 Option C)

The original decision, Amendments 1–7 and A1–A17 are unchanged; numbering continues from A17. This amendment records the owner's disposition of spike S7 required by the Q0 rule (ROADMAP.md §Phase 0, owner decision 5), selected from the S7 decision brief as **Option B1** (split placement). The S7 criterion of MUSIC_ENGINE.md §10 ("Decision recorded; one-hand practice audible correctly") is unchanged and **not met**. Evidence: [S7 report](../spikes/s7-playback-score-variants.md) and Amendment 2; both are historical and unchanged.

### A18. S7 disposition (owner decision 2026-11-25, approved)

> **S7 disposition (owner, 2026-11-25):** S7 remains technically not met: the playback mechanism is decided (ADR-0002 A7–A8, unchanged), but "one-hand practice audible correctly" has no evidence. Phase 1 owns sustain-pedal playback: verify audibly whether alphaTab 1.9.0 plays it and, if not, implement and verify the playback-only pedal variant of MUSIC_ENGINE.md §5.2. Phase 2 owns the hand-split playback score and its audible verification through the existing exit "One-hand practice plays only the other hand". Playwright WebKit evidence is not Safari evidence.

**What the evidence covers.** The "decision recorded" half of the criterion is met by A7–A8: the `midiLoad` hook plays the Playback Score with a coherent cursor (Node tests C2–C5 on three pairs; audio-level mute and solo C6 on one pair in offline synthesis; B1–B4 with the real `AlphaTabApi` in Playwright Chromium and WebKit, sequencer events only, not sound). The owner's manual browser check passed; its browsers and steps were not recorded, and it did not include the sustain pedal or the hand split. Neither the sustain pedal nor the hand split was tested. A read-only look at alphaTab 1.9.0's `MidiFileGenerator` found no sustain-pedal handling, consistent with MUSIC_ENGINE.md §2.5; that is source reading, not an audible result.

**Phase 1 responsibility** (ROADMAP.md §Phase 1): verify audibly whether alphaTab 1.9.0 plays the sustain pedal and, if it does not, implement and verify the playback-only pedal variant of MUSIC_ENGINE.md §5.2 (notation unchanged).

**Phase 2 responsibility** (ROADMAP.md §Phase 2): build the hand-split playback score of MUSIC_ENGINE.md §5.2 and verify one-hand practice audibly through the existing exit "One-hand practice plays only the other hand". If the hand split cannot be built through the A7 hook, the A8.8 fallback or a design change needs a new owner decision.

**Unchanged and not part of this decision:** A7–A8 and their constraints, including the `exportAudio` bypass (A8.6, relevant to the Phase 2 WAV export), the open UI behaviour for excluded tracks, and the untested backing tracks, count-in, metronome, playback ranges and looping with the hook.

Under Q0 Option C this records S7's owner disposition. It does not meet the S7 pass criterion. With it, every unmet §10 spike has a recorded disposition; declaring Phase 0 complete and approving Phase 1 remain owner decisions.

## Amendment 9 (2026-11-25): invariant 14 for ending groups with several repeat ends

The original decision, Amendments 1–8 and A1–A18 are unchanged; numbering continues from A18. This amendment refines A11 (D2-a) after a contradiction found while implementing invariant 14 in Phase 1 PR 2. A11 states the rule ("in every pass before the final pass of a repeat, the pass must reach a played repeat end of that repeat's ending group") and then derives a check from the premise "each repeat has one closing bar". The existing invariant 9 validator, however, accepts an ending group with several repeat ends that share the count, e.g. `|: A |1. B :|(3×) |2. C :|(3×) |3. D |`. The rule accepts that pattern; the derived per-closing-bar check would reject it.

### A19. Invariant 14 is a group-level pass-coverage rule (owner decision C2, 2026-11-25, approved)

- **Rule:** for every pass p from 1 to count − 1, at least one repeat-end bar in the ending group is played on pass p, that is, it has no `alternateEndings` or they contain p (MUSIC_ENGINE.md §3.3 invariant 14). `validateDocument` reports `repeat-pass-without-repeat-end`.
- **Allowed:** an ending group may contain several repeat ends, and they may cover different passes. Each repeat end is not required to list every pass from 1 to count − 1, and there is no one-repeat-end-per-group restriction. Invariant 9 and its accepted patterns are unchanged.
- **Still rejected:** the D2 example of A11, `|: 1 |1. 2 :|(3×) |2.3. 3 | 4`.
- **Deferred:** invariant 14 validates pass coverage only. The playback order and timeline interpretation of an ending group with several repeat ends are **not defined** by this decision; they are left to the Phase 1 timeline implementation and its verification. The S5 prototype (`repeatSections`) treats a second repeat end of a group as a separate section; that behaviour is spike code and establishes no MHD semantics.
- **Consequence for existing tests** (owner decision, 2026-11-25): two S5 spike tests assert that the S2-05 `repeats` fixture and the scenario `ending-closing-skipped` are valid MHD; under invariant 14 they are not. They are historical Phase 0 evidence and are not changed in PR 2; their adaptation is the separately scoped Phase 1 task named in A11 (ROADMAP.md §Phase 1 status), and PR 2 is not ready for merge until that task is done. The S5 pass criterion and status are unchanged.

## Amendment 10 (2026-11-25): MHD v1 notation semantics and stability boundary

The original decision, Amendments 1–9 and A1–A19 are unchanged; numbering continues from A19. On 2026-11-25 the owner approved the MHD v1 decision report (A1 with six sub-choices, B1, C1) and the answers to four follow-up questions (Q1–Q4). Phase 1 PR 3a implements A20–A23 in `packages/music-model` (schema, validation, pure derivation helpers, JSON Schema, canonical fixture `notation-semantics`). Adapter, import/export and alphaTab parity work are later Phase 1 pull requests; nothing in this amendment is verified against alphaTab beyond reading its 1.9.0 source.

### A20. Tenuto (decision A1, approved)

- `Note.effects.tenuto?: true`, independent of `accent` and `staccato`. MHD gives it no playback meaning.
- alphaTab 1.9.0 has one accentuation per note (`accentuated`: Normal, Heavy, Tenuto); its MIDI generator raises the velocity for Normal and Heavy only. When a note has both an accent and a tenuto, the adapter keeps the accent and reports the tenuto as a conversion loss through the A2 diagnostics contract. `fromAlphaTab` maps `Tenuto` to `tenuto: true`.

### A21. Slurs and invariant 16 (decision A1, approved)

- **Why not booleans:** `slurStart`/`slurEnd` flags per note cannot tell overlapping from nested slurs, cannot hold two slurs starting or ending on one note, and have no pairing scope across voices or staves.
- **Representation:** `Track.slurs?: Slur[]` (at least one entry when present), `Slur = { id: MhdId; from: MhdId; to: MhdId }` with note ids.
- **Invariant 16:** both endpoints are note ids (not beats, bars or other elements) of the slur's own track; `to` comes strictly after `from` in score order (master bar, onset in the bar, a grace beat before the non-grace beat at its onset, grace beats of one run in one voice by position); no two slurs of a track have the same endpoints; slur ids count for invariant 1. Deleting or replacing a referenced note makes the document invalid. Issue codes: `slur-endpoint-missing`, `slur-endpoint-other-track`, `slur-order-invalid`, `slur-duplicate`.
- **Valid:** overlapping, nested, chained, cross-voice, cross-staff and cross-bar slurs, several slurs per note, slurs on percussion tracks (sub-choice 2).
- **Q4 (approved):** a trailing grace beat with no following non-grace beat has the voice's end onset, before any later bar.
- Ties and hammer-ons stay separate concepts. Slurs have no playback meaning (alphaTab 1.9.0's MIDI generator does not use them).
- **Adapter requirements (later PR):** alphaTab 1.9.0 has one `slurOrigin` and one `slurDestination` per note, so slurs sharing an endpoint cannot all be represented; the adapter reports every slur it cannot represent as a conversion loss. How alphaTab renders cross-voice and cross-staff slurs, and whether the alphaTex and GP7 exports keep slurs, is not verified. alphaTab's MusicXML importer drops a slur that coincides with a hammer-on to the next beat on the same string; `fromAlphaTab` cannot recover it (documented limitation).

### A22. Transposing instruments, written keys and spelling (decision A1, sub-choices 4–6, Q1; approved)

- `MasterBar.keySignature` is the **concert** key. `Staff.transpositionPitch` keeps its convention: sounding = written + transpositionPitch. `Note.pitch` and `Note.spelling` are **sounding** (sub-choice 6).
- **Written key** (`writtenKeySignature`, pure): shift by −transpositionPitch semitones (semitones only, sub-choice 5); the fifths step is 7 × shift mod 12; of the enharmonic candidates the one with the fewest accidentals wins; at a ±6 tie the concert key's sign decides, sharps for a concert key of C (sub-choice 4). The mode is unchanged; octave transpositions leave the key unchanged. Each staff derives its own written key at every master bar, so mixed transposing staves, grand staves and key changes need no stored data.
- **Written spelling (Q1):** shifted by the same fifths step as the staff's written key at that master bar, so key signature and notes agree (e.g. concert B major for a B♭ clarinet is written in D♭, and concert B as D♭). When the result needs more than a double accidental, the same pitch class closest to the written key on the line of fifths is used. Derivation never changes `Note.pitch` or `Note.spelling`.
- alphaTab's internal `ModelUtils._keyTransposeTable` is not MHD semantics (some rows are irregular). alphaTab 1.9.0 stores keys per staff bar and renders them unchanged, so the adapter sets each staff bar's written key itself. Its GP7 writer derives the master key from staff 0 with `flooredDivision(displayTranspositionPitch, 12)`: GP7 export of transposing staves needs a Phase 1 check. The MusicXML importer gives the written key; `fromAlphaTab` converts it to concert.

### A23. Default dynamic (decision B1 and Q2, Q3; approved; decides A15)

- Before the first `Beat.dynamic` of a voice the dynamic is *f*. A mark applies from its beat onwards for the same voice number on the same staff, across bars, in **score order**: repeats and jumps do not rewind or replay it (Q3). A voice absent from some bars keeps its state (Q2); staves are independent. Rests and grace beats carry it. `effectiveDynamics` (pure) derives it.
- An explicit `f` on the first beat and no mark mean the same, so the importer's loss of that mark is lossless.
- alphaTab stores a dynamic on every beat, so `toAlphaTab` can follow this rule exactly; the S2 spike adapter carries per staff in document order and is not the Phase 1 implementation. A multi-voice parity check (a mark in one voice only) is a Phase 1 requirement; differences found in alphaTab's importers or in the Strategy B oracle are reported as limitations, and the MHD rule is not changed to match alphaTab.

### A24. First saved document and stability boundary (decision C1, approved)

- Repository fixtures and tests are not saved documents. The first user-accessible external `.mhd.json`, IndexedDB draft or server revision marks the stability boundary.
- Production user saving stays unavailable until the owner explicitly declares MHD v1 stable. Not declared.
- After that declaration, structural **and semantic** breaking changes need a `schemaVersion` bump and a migration (MUSIC_ENGINE.md §3.4).
- Conditions for the declaration: A20–A23 implemented; invariants 1–16 enforced; JSON Schema regenerated; `fixtures/v1` updated; the `migrate()` framework in place (identity for v1, newer versions rejected); the semantic-change rule documented; the owner's declaration.

## Amendment 11 (2026-11-26): MHD migration framework

The original decision, Amendments 1–10 and A1–A24 are unchanged; numbering continues from A24. On 2026-11-26 the owner approved decisions D1–D8 of the PR 3b preflight and, after a finding during implementation, a narrow change to extension parsing. Phase 1 PR 3b implements them in `packages/music-model`. This amendment does **not** declare MHD v1 stable (A24) and enables no saving.

### A25. `migrate()` and its errors (approved)

- **D1:** `migrate(input: unknown): MigrationResult` returns a discriminated result, `{ ok: true, document, fromVersion, appliedSteps, issues }` or `{ ok: false, error }`, and never throws for JSON-compatible input. Unexpected processing errors, also for input that is not JSON-compatible, are returned, never thrown.
- **D2:** `migrate` and its types are exported from the package root. No `/migrations` subpath yet; the `/schema`, `/timeline` and `/migrations` subpaths are decided together later.
- **D3:** a current-version document runs no step and is returned as a validated deep-equal copy, never the same object; the input is never mutated.
- **D4:** a current-version document with validation errors is rejected as `invalid-document`; warnings are returned with the document.
- **D5:** `MigrationError` has the codes `not-an-mhd-document`, `invalid-schema-version`, `unsupported-schema-version` (the same code as `validateDocument`'s issue and the API's 422), `invalid-document` and `migration-failed`, a user-safe `message`, and optional `schemaVersion` and `issues`.
- **D6:** an exception in a migration step gives `migration-failed` with a generic message: no stack trace, path, step name or exception text.
- **D7:** no frozen schemas of older versions now; their design is decided when a real v2 is introduced.
- **Order of checks:** not an MHD document → invalid version → newer than supported (no step runs, no downgrade) → each step `vN → vN+1` once, ascending → `validateDocument` on the result.
- **Registry:** steps keyed by source version, one file `migrations/vN_to_vN+1.ts` each; empty and frozen for v1. An internal factory checks at creation that the chain is exactly 1 … current − 1; it is not part of the public API.
- **Integrity checks (approved):** a step receives a deep-frozen document and must return a new object with `schemaVersion` N + 1; otherwise `migration-failed`.
- **D8:** recorded here and in MUSIC_ENGINE.md §3.4.

### Extension values keep own `"__proto__"` keys (approved)

- **Finding:** Zod's `z.record` and `z.json` drop an own `"__proto__"` key when parsing, so `validateDocument` (and therefore `migrate`) lost such keys inside extension values, against the verbatim rule of MUSIC_ENGINE.md §3.4. A top-level `"__proto__"` key was dropped silently instead of being rejected by the `vendor.name` key rule.
- **Change:** `ExtensionsSchema` parses with its own check and copy: values must be JSON (finite numbers, plain objects, arrays without holes, no cycles), keys must match `vendor.name`, and the copy defines own data properties, so `"__proto__"` stays an ordinary key at every depth and no prototype changes. Issue codes stay `invalid_type`, `invalid_key` and `invalid_union`; a top-level `"__proto__"` key is now reported as `invalid_key`. The generated JSON Schema is unchanged. No other MHD field changes.

## Amendment 12 (2026-11-26): production `fromAlphaTab` importer (PR 4a decisions)

The original decision, Amendments 1–11 and A1–A25 are unchanged; numbering continues from A25. On 2026-11-26 the owner approved decisions K1–K13 of the `fromAlphaTab` preflight. Phase 1 PR 4a implements them in `packages/music-engine`; **nothing here is implemented yet**. No MHD schema, invariant or semantic changes; MHD v1 is not declared stable (A24) and no saving is enabled. These decisions implement A17 (S4 disposition), A20–A23 and the A2 diagnostics contract for the import direction; they do not reopen them.

### A26. Importer contract and loss policy (owner decisions K1–K13, approved)

- **K1 (API):** the public API is `importScore(bytes, options)`; the internal implementation is `fromAlphaTab(score, options)`. The public `music-engine` API never exposes alphaTab types; the PR 1 package boundary is unchanged.
- **K2 (spelling):** `Note.spelling` is imported only when alphaTab has an explicit accidental mode (`ForceNatural`, `ForceSharp`, `ForceDoubleSharp`, `ForceFlat`, `ForceDoubleFlat`). That written spelling is converted to the sounding spelling with the A22 rules. No spelling is invented from the MIDI pitch: without an explicit mode it is omitted, and ordinary automatic accidentals produce no diagnostic.
- **K3 (concert key):** the authoritative staff is the first non-transposing staff, else the first staff. When several concert keys can produce a written key, the one with the fewest accidentals is chosen, with the A22 tie rules. When a written key cannot be reproduced, or another staff conflicts with the authoritative staff, the deterministic authoritative result is kept and a warning is emitted. A22 is unchanged; key signatures are never reinterpreted silently.
- **K4 (family):** a deterministic General MIDI program → family table; percussion tracks use `drums`; programs without a family use `other` with a diagnostic. The family enum is not extended; custom bank metadata is not used to infer a family.
- **K5 (fallback values):** `fretCount = max(24, highest used fret)`; track colours `track.1` … `track.12` by track index, cycling; `documentId` is required from the caller and never generated; a missing title becomes `Untitled` and a missing track name `Track N`, each with an `info` diagnostic.
- **K6 (invalid output):** if the converted document fails `validateDocument`, the whole import fails with diagnostics; no partial document is returned, and invalid elements are never dropped or repaired to pass validation. Lossy but valid conversions succeed with warnings.
- **K7 (diagnostics):** one shared `Diagnostic` type for import and the future export, with the A2 fields and codes and a single-valued `aspect`. Additions: an optional source `location` of zero-based alphaTab indices (track, staff, bar, voice, beat, note) and three importer codes, `unsupported-format`, `load-failed` and `limit-exceeded`. alphaTab object ids are never exposed as identifiers. Validation issues stay distinguishable from conversion diagnostics. No other change to A2.
- **K8:** no raw-MusicXML pre-pass in PR 4a. D.S. al Coda arriving as Dal Segno and `steal-time-previous` graces arriving on the beat are documented alphaTab limitations; the importer does not claim to recover information the loaded Score does not contain.
- **K9:** U+00A0 in imported names is preserved verbatim; names are not normalised.
- **K10:** alphaTab beat-level legato produces an `unsupported` diagnostic and is not converted into MHD slurs.
- **K11:** the GP7 stringed-staff finding is investigated in the export PR; PR 4a is not expanded.
- **K12:** the 14 hand-authored S4 MusicXML fixtures and their `SOURCES.md` are copied into `packages/music-engine`, with provenance preserved and SHA-256 checksums verified by tests.
- **K13:** left-hand fingering is reported as unsupported until the A6 numbering decision is made; no numbering is invented or changed. *Hold lifted by Amendment 20 (A49): the importer maps left-hand fingering by the approved numbering.*

**Scope of PR 4a:** `importScore`, the internal `fromAlphaTab`, the shared `Diagnostic` type, `music-engine/COVERAGE.md` (import direction), the copied fixtures and golden import tests. Not in PR 4a: `toAlphaTab`, Render or Playback Score, `PlaybackController`, `PlaybackClock`, MIDI channel allocation, GP7/MIDI/alphaTex export and the round-trip goldens that need it, `extensions['alphatab.unmapped']`, web UI, saving, and the MHD v1 stability declaration. MUSIC_ENGINE.md §4.1–4.2 hold the detailed mapping and loss policy.

**Owner confirmations with the PR 4a authorisation (2026-11-26, approved):**

- **B1:** `extensions['alphatab.unmapped']` is not written; the importer emits the diagnostic, and extension storage is deferred until its format is defined.
- **B2:** API.md is unchanged; mapping the shared `Diagnostic` to the Phase 4/8 server `ImportWarning` is deferred to that phase.
- **K3 clarification:** for the authoritative staff, transposition modulo 12 is the key-transposition criterion, so an octave-only transposition counts as zero; the fewest-accidentals and written-key-sign tie rules stay.
- Bend-grace beats are import errors when they cannot be represented without changing musical content. A non-empty fifth voice is an import error; it is never dropped or merged into another voice.

**Owner clarification during the PR 4a review (2026-11-30, approved):**

- **K3, percussion:** the authoritative staff is chosen only among pitched staves: the first pitched staff whose transposition is 0 modulo 12, else the first pitched staff; tie rules unchanged. Percussion staves produce no key-conflict diagnostics. A document without pitched staves uses C major with an `info` diagnostic, because MHD has no absent or neutral key (invariant 8). No schema or semantic change.
- **Percussion severity (K7 audit, no new decision):** a note with a valid MIDI key 0–127 is kept with that GM key, since it is the key alphaTab plays, and a lost articulation or technique is a warning; only a note without a valid key is an error, because it cannot be represented without inventing a pitch.

**Implementation status (2026-11-26):** implemented locally in Phase 1 PR 4a on branch `phase1/from-alphatab-4a`, not reviewed or merged. **Update (2026-12-01):** PR 4a merged as PR #31 on 2026-11-30 (merge commit `b68421c`). Coverage and evidence: `packages/music-engine/COVERAGE.md`.

## Amendment 13 (2026-12-01): Render Score adapter (PR 4b) and the PR 4b / PR 4c boundary

The original decision, Amendments 1–12 and A1–A26 are unchanged; numbering continues from A26. On 2026-12-01, after PR 4a was merged (PR #31), the owner approved Phase 1 PR 4b with the decisions below. They sequence work that A1, A5 and A6 already require; they change no MHD schema, invariant or semantics, and they mark no deferred requirement as complete. MHD v1 is not declared stable (A24).

### A27. Render Score first, Strategy B deferred, endings display (owner decisions, approved)

- **Separate PRs.** PR 4b implements only the **Render Score** of A5 through the internal `toAlphaTab`: a fresh Score per conversion with every MHD track, including percussion, an MHD id ↔ alphaTab object map per Score, and the A2/K7 diagnostics. PR 4c implements the **Playback Score**, MIDI channel allocation (A5), the implicit Playback Score `repeatStart` (A10), the `midiLoad` hook (A7, A8) and the related playback requirements. A5's two Scores per conversion stay the target design. Until PR 4c, a Render Score is not suitable for playback: any MIDI channel the alphaTab model needs is a deterministic, documented placeholder that is never used to generate or play MIDI.
- **Internal API (K1).** `toAlphaTab` returns alphaTab objects, so it stays internal to `music-engine` and is not exported from the package entry point; the public API still exposes no alphaTab type.
- **Strategy B oracle deferred.** The test-only Strategy B regression oracle of A1 is implemented in a separate test-only PR after PR 4b. The deferral neither cancels A1 nor satisfies its oracle requirement; A1 is not complete until the oracle exists.
- **Endings.** The Render Score keeps every ending that alphaTab's 32-bit mask can hold. Where alphaTab cannot display the number of an ending 9–32, the adapter emits a `render-limited` warning and the limitation is documented. Endings 33 and above are reported as unsupported for rendering; their data is never truncated, wrapped or silently corrupted. No compatibility claim beyond the evidence is made.

**Implementation status (2026-12-01):** implemented locally in Phase 1 PR 4b on branch `phase1/to-alphatab-render-4b`, not reviewed or merged (MUSIC_ENGINE.md §4.1b; coverage and evidence in `packages/music-engine/COVERAGE.md`). Not implemented, as decided: the Playback Score, MIDI channel allocation, the implicit `repeatStart` (A10), the `midiLoad` hook (PR 4c) and the Strategy B oracle (separate test-only PR; A1 not complete). Adapter rules the implementation needed and that no owner decision covers are listed in MUSIC_ENGINE.md §4.1b (*Adapter rules*): the bar-0 default clef, drum-tab lines, the brush default span and mixer rounding. **Endings above 32 (owner instruction during the PR 4b review, 2026-12-01):** alphaTab 1.9.0 has no lossless form for them, so the conversion fails closed (no Render Score, an `unsupported`/error per master bar) instead of converting without them; endings 1–32 are unchanged. **Update (2026-12-01):** PR 4b merged as PR #32 (merge commit `05ba9be`). The Strategy B oracle, a test-only change, is merged as PR #33 (merge commit `72c4042`): it re-implements B in `music-engine` test support without sharing mapping tables or helpers with A (stricter than the spike, see A1), and compares complete serialized models on all 28 Render Score inputs with MIDI channels normalised (A5). It meets A1's oracle requirement for the Render Score only; A1 is **not** complete (the Playback Score comparison of A5 and A1's GP7, MIDI and upgrade checks remain with PR 4c and the export work). It found one open discrepancy, D1: a natural harmonic without `harmonic.fret` gets alphaTab harmonic value 0 from A but its note's fret from alphaTab's importers, which moves the drawn harmonic by an octave; MHD does not define an absent fret, so this is an owner decision (`packages/music-engine/COVERAGE.md`, *Strategy B oracle*). **Owner decision D1 (2026-12-01, approved):** for a natural harmonic, an explicit `harmonic.fret` is used; otherwise the note's fret; with neither no harmonic value is invented and the adapter reports it (`unsupported`/warning; the harmonic is not in the Render Score). The fallback applies to natural harmonics only; other harmonic types need a separate decision. No MHD schema change. Merged as PR #34 (MUSIC_ENGINE.md §4.1b *Harmonics*); Strategy A and the oracle now agree on all 28 inputs. A1 is still not complete.

## Amendment 14 (2026-12-01): Playback Score (PR 4c) decisions and A10 deferral

The original decision, Amendments 1–13 and A1–A27 are unchanged except where A29 defers A10 as stated. On 2026-12-01, during the PR 4c preflight, the owner decided the points that A5, A18, A27 and MUSIC_ENGINE.md §4.1b had left open for the Playback Score (P1–P6), and the A10 conflict found in the preflight. No MHD schema, invariant or semantic change; MHD v1 is not declared stable (A24).

### A28. Playback Score decisions P1–P6 (owner decisions, approved)

- **P1, brush without a span.** In the **Playback Score only**, a brush without `duration` gets alphaTab's alphaTex default span: one quarter of the beat's playback duration divided by the number of notes of the brushed chord. The **Render Score is unchanged**: span 0 (no spread in alphaTab's MIDI generator, MUSIC_ENGINE.md §4.1b adapter rule). Tests cover both paths so they cannot converge unnoticed.
- **P2, primary and secondary channels (A5 open question 3).** The S2 spike plan is adopted: up to 7 melodic tracks get consecutive channel pairs (primary, secondary); 8–15 melodic tracks get one own primary each and the spare melodic channels as secondaries in document order (the others use their primary as secondary); from the 16th melodic track, A5's rule applies (share the earliest compatible channel with the same MIDI program and bank, otherwise excluded from the Playback Score with an `engine-policy` warning). alphaTab's MIDI generator uses the secondary channel for bends, whammy and vibrato; that behaviour is kept. No other allocation strategy.
- **P3, several percussion tracks (A5 open question 4).** Every percussion track keeps channel 9. alphaTab applies mute, solo and volume per channel, so they are shared across all percussion tracks; this is documented, not hidden.
- **P4, melodic tracks sharing a channel (A5 open question 5).** A mute, solo or volume change applies to every track on that channel. This limitation is documented and covered by regression tests; no independent per-track control is implied.
- **P5, sustain pedal (A18; revised the same day).** *First decision (superseded):* insert real CC64 pedal-down/up events into the replacement Playback MIDI. *Why it was rejected:* alphaTab 1.9.0's synthesizer (`channelMidiControl`) has no case for controller 64 and ignores it; an offline render with alphaTab's own synthesizer and its bundled soundfont gave identical output with and without CC64 (C4 eighth note, pedal down for one bar), so CC64 cannot make the pedal audible in alphaTab. *Decision:* the §5.2 approach in the replacement Playback MIDI, **keyboard staves only**, without CC64 events: (1) a note that started at or before pedal-down and whose note-off is later than pedal-down has its note-off moved to the matching pedal-up tick; (2) a note started while the pedal is down has its note-off moved to the pedal-up tick; (3) a new note-on of the same key on the same MIDI channel while the pedal is held ends the previous sustained note immediately before the new note-on, in a tick and event order that cannot end the new note; (4) after pedal-up notes keep their normal note-off until the next pedal-down. Several intervals are handled deterministically. MHD note durations, the Render Score and its tick axis are unchanged. Deterministic event-level tests and an offline-synthesizer check; an owner listening check stays required before audible verification is claimed (A18).
- **P5 scope, whole keyboard track (owner clarification 2026-12-01, approved).** One physical pedal per keyboard track: a marking on any staff applies to all notes of all staves of that track; the staves' states combine with OR (down while at least one staff is down, released only when all are up); transitions are evaluated in deterministic score-time order with a tested rule for simultaneous transitions; each keyboard track has its own pedal and never sustains another track's notes; non-keyboard tracks are unaffected. The canonical grand-staff fixture (pedal markings on the lower staff only) must sustain the notes of both staves.
- **P6, scope of PR 4c.** Internal only: Playback Score construction, channel allocation and the synchronous `midiLoad` hook module (A7, A8). No public `PlaybackController`, no public alphaTab attach API, no clock (the S6 architecture and its limits are unchanged). A10 was included in P6 and is then deferred by A29.

### A29. A10 implicit repeat start deferred (owner decision, approved)

- **Finding (PR 4c preflight, Node probe, alphaTab 1.9.0).** For `|: 1 2 :| 3 4 :|` (bars 0–5), a Playback Score with an implicit `repeatStart` on bar 3 makes `MidiFileGenerator` play the MHD order `0 1 2 1 2 3 4 3 4 5` (last note-on tick 37440), while the unchanged Render Score gives alphaTab's order `0 1 2 1 2 3 4 1 2 1 2 3 4 5` (52800). alphaTab builds the cursor's tick lookup from the Render Score before `midiLoad` fires (`loadMidiForScore`), so the cursor would show bars 1, 2, 1 while bars 3, 4, 5 of the Playback MIDI play, and the two timelines end at different times. A10 ("Render Score unchanged") and A7/A8 (the Render Score keeps the time line) therefore conflict. The probe shows MIDI event order only; it does not establish visual rendering or audible correctness.
- **Decision (option b).** A10 is **deferred** and not implemented in PR 4c: no implicit repeat start is inserted into either Score. The Render Score stays faithful to MHD notation and its tick lookup is unchanged; no synthetic repeat sign is added to make the lookups agree, and alphaTab's private `_tickCache` or other internals are not modified. The Playback Score is not claimed to follow MHD invariant 7 for these patterns: such documents play in alphaTab's repeat order with a clear playback warning.
- **Conservative restriction for any future A10 implementation:** an implicit start only when the bar immediately after the previous repeat end is not an alternate-ending bar and does not belong to the previous repeat's ending group; otherwise nothing is inserted and a playback warning is emitted. No order is inferred for ending groups whose playback order invariant 14 leaves undefined.
- **Requirement for the future investigation:** MIDI playback order, the Render Score's cursor lookup and the visual timeline must stay synchronized without falsifying the canonical notation. Options D1-b and D1-c of A10 still need a new owner decision.

**Implementation status (2026-12-01):** A28 implemented locally in Phase 1 PR 4c on branch `phase1/playback-score-4c`, not reviewed or merged (MUSIC_ENGINE.md §4.1c; evidence in `packages/music-engine/COVERAGE.md`, *Playback Score*). A29: no implicit repeat start; the repeat-order warning is implemented. Verified in Node only (alphaTab's MIDI generator, a fake `AlphaTabApi`, alphaTab's offline synthesizer); the owner's listening check for the sustain pedal (A18) and mute/solo is still required, and no browser run was made. The Strategy B oracle now also compares the Playback Score (channels from the oracle's own reading of A5/P2, MIDI compared); A1 is still not complete (GP7 round trip, MIDI absence of fermatas, the upgrade suite of A1, the deferred A10 and the remaining A5 open questions 2, 6 and 7). **Update (2026-12-02):** PR 4c merged as PR #35 (merge commit `4aa0572`), including the follow-up tests and documentation; the evidence and its limits above are unchanged.

## Amendment 15 (2026-12-02): PlaybackController decisions

The original decision, Amendments 1–14 and A1–A29 are unchanged. On 2026-12-02 the PlaybackController preflight found three questions that A5, A7, A8, A28 and MUSIC_ENGINE.md §5 left open; the owner approved the recommended option for each. No MHD schema, invariant or semantic change; MHD v1 is not declared stable (A24).

### A30. Renderer ownership: an injected renderer (owner decision 1, option C, approved)

- The PlaybackController coordinates loading and playback but does not render. It calls an injected `ScoreRenderer` with the MHD document, its id and the Render Score as an opaque handle; the boundary has no alphaTab type.
- Phase 1 ships a minimal renderer that renders every track of the Render Score (`api.renderScore(score, [-1])`). The future render controller (MUSIC_ENGINE.md §6) replaces it behind the same boundary without changing the controller's contract.
- *Rationale:* alphaTab generates MIDI only for the Score it has rendered, so loading needs someone to render; the render controller does not exist yet, and building it inside the controller (option A) would change the controller's contract later, while building it first (option B) would delay playback.

### A31. Settings across loads follow the MHD document id (owner decision 2, approved)

- Reloading a document with the same MHD document id (`MhdDocument.id`) keeps the session overrides keyed by MHD track id (mute, solo, volume) and the playback speed; overrides of tracks that are no longer in the document are dropped. Loading a document with another id resets the overrides and the speed to the new document's defaults. Object identity, reference equality and serialized equality are never used.
- After every MIDI load the controller explicitly resets alphaTab's channel mute and solo state and re-applies the current effective settings; it never assumes that alphaTab clears them (verified: alphaTab 1.9.0 keeps them across MIDI loads, and its reset also clears the transposition pitches, which are re-applied).
- The document mix plus session overrides architecture (MUSIC_ENGINE.md §5) is unchanged.
- *Rationale:* an edit reloads the same document and should not lose what the listener set; another document must not inherit settings of tracks it does not have, and a kept channel state would apply to whatever track the new channel plan puts on that channel.

### A32. Conflicting mute and solo on a shared MIDI channel: last track wins (owner decision 3, approved)

- For tracks sharing a MIDI channel, the last of them in the Playback Score's track order (the MHD document order of the tracks with a playback channel) decides the channel's mute state and, by the same rule, its solo state. Volume keeps its existing precedence, also last track wins.
- Conflicting mute or solo values among the sharers are reported with the existing diagnostic contract: `engine-policy`, severity `warning`, aspect `playback`, feature `track.mixer.mute` or `track.mixer.solo`, the sharers' ids in that order.
- The channel allocation policy (A5, A28 P2–P4) is unchanged. A session change keeps P4: it applies to every track on the channel, so it creates no conflict.
- *Rationale:* deterministic, the same rule as volume, and visible through the diagnostic instead of a silent choice.

**Implementation status (2026-12-02):** implemented locally in `packages/music-engine/src/playback/` (`controller.ts`, `controller-types.ts`, `renderer.ts`, `mix.ts`) on branch `phase1/playback-controller` (MUSIC_ENGINE.md §5 *PlaybackController implementation*). **Update (2026-12-02):** merged as PR #37 (merge commit `1c0c74e`). Evidence: Node tests with a fake alphaTab API and with alphaTab's own synthesizer on the offline output. Not verified: the real `AlphaTabApi`, any browser, listening (A18).

## Amendment 16 (2026-12-02): tempo-map rules and DerivedMeta

The original decision, Amendments 1–15 and A1–A32 are unchanged. On 2026-12-02 the preflight for the Phase 1 tempo map and DerivedMeta found rules that no accepted decision or document established; the owner approved the recommended option for each (T1, T2, D1–D4), and then two format points raised while implementing D4. No MHD schema, invariant or semantic change for stored data; MHD v1 is not declared stable (A24). A10 stays deferred, A19's ending-group order stays undefined, invariants 14 and 15 are unchanged.

### A33. Pickup bar length (T1, approved)

- A pickup bar (`isAnacrusis`, bar 0) lasts as long as its longest voice. Positions inside it (tempo changes, fermatas, pedal markings) are measured against the nominal bar length of the time signature from the bar start, as everywhere else.
- This is alphaTab 1.9.0's rule (`MasterBar.calculateDuration`), also used by the S5 prototype, so the derived tick axis matches the rendered and played Score (risk R6).
- *Status (updated 2026-12-02):* implemented in the timeline (`buildTimeline`): the pickup length and the positions in it, with the tick arithmetic of A40 as revised (Amendment 17); merged in PR #39 (merge commit `4f3834f`).

### A34. Tempo across repeats and jumps (T2, approved)

- A bar's tempo changes take effect each time the bar is played. Otherwise the last tempo played continues across repeats and jumps; a jump target does not return to the tempo written before it.
- This is alphaTab 1.9.0's behaviour (tempo events are emitted for every played occurrence of a bar), so derived milliseconds match playback.
- *Status (updated 2026-12-02):* implemented in the timeline (`buildTimeline`): every played occurrence re-applies its bar's tempo changes and the last tempo played carries across repeats and jumps (Amendment 17); merged in PR #39 (merge commit `4f3834f`).

### A35. DerivedMeta fields (D1–D4, approved; tuning text and position, approved)

- **D1, `summary.durationMs`:** computed from the timeline (the played order with A33–A34). Until the timeline exists, `music-model` derives everything else; DerivedMeta is only sent when saving (Phase 4), which stays unavailable until MHD v1 is declared stable (A24).
- **D2, `summary.tempo`:** the bpm of the tempo change at bar 0, position `[0, 1]` (invariant 8).
- **D3, `summary.timeSignature` and `summary.keySignature`:** bar 0; `"numerator/denominator"`; the concert key as `"<tonic> major|minor"` spelled from `fifths` (major `Cb` … `C#`, minor `Ab` … `A#`).
- **D4, track flags and strings:** `hasTab` and `hasNotation` are true when any staff of the track shows tablature or standard notation; `stringCount` and `tuning` come from the first stringed staff of the track, null without one.
- **Tuning text (owner decision during implementation):** note names with sharps and octave numbers (C4 = MIDI 60), lowest string first, e.g. `"E2 A2 D3 G3 B3 E4"`, the format of DATABASE.md §3.6. This replaces D4's first proposal (MIDI numbers, highest string first), which conflicted with that example.
- **`tracks[].position` (owner decision during implementation):** 0-based, the index in `document.tracks`.
- `instrumentFamily` is the MHD family unchanged; DATABASE.md §3.6 lists seven families while MHD has ten (`brass`, `woodwinds`, `synth` are missing there), a question for the Phase 4 database work, not decided here.

**Implementation status (2026-12-02):** A35 without `durationMs` implemented locally in `packages/music-model/src/derive/derived-meta.ts` (`deriveMeta`) on branch `phase1/tempo-map-derived-meta` (MUSIC_ENGINE.md §3.5). **Update (2026-12-02):** merged as PR #38 (merge commit `977bc86`). A33, A34 and D1's `durationMs` wait for the timeline.

## Amendment 17 (2026-12-02): timeline playback order and tick rules

The original decision, Amendments 1–16 and A1–A35 are unchanged; A10 stays deferred and A29 in force. On 2026-12-02 the owner approved six decisions from the timeline research (playback order, tempo map, `durationMs`). The research compared MHD's rules with alphaTab 1.9.0's traversal in its source (`MidiPlaybackController`, `Repeat`, `RepeatGroup`, `Score._addMasterBarToRepeatGroups`) and with a probe of the played bar order of `MidiFileGenerator` on MHD documents converted by `toAlphaTab`. No schema change; invariants 14 and 15 are unchanged; no new validation; MHD v1 is not declared stable (A24).

### A36. Passes of a repeat whose ending group holds several repeat ends (decides A19's deferred order, approved)

- Passes run from 1 to `count` from the repeat start in written order. A bar of the ending group is played only in the passes its `alternateEndings` list. The first played repeat end of pass p closes the pass: with p < `count` playback returns to the repeat start; on the final pass it continues with the next bar, and after the ending group with the bar after it.
- Every valid document has exactly one order: ending numbers are unique in a group and its repeat ends share one count (invariant 9), and every pass before the last reaches a played repeat end (invariant 14).
- Observed: alphaTab 1.9.0 plays the same order for every valid structure probed, except the case of A38.

### A37. MHD playback order is authoritative while A10 is deferred (Option A, approved)

- The timeline implements MHD's rules (invariant 7, A36, A39, [CONV] 1–3), not alphaTab's traversal. For a repeat end without its own repeat start after an earlier repeat end (outside one ending group), alphaTab 1.9.0 plays a different order (its repeat group runs to the next repeat start and restarts it at every closing); A29's playback warning stays the report of that difference.
- The S5 parity criterion is not claimed for scenarios whose alphaTab order differs from the MHD order (including `repeat-end-after-repeat`); A10 is not reopened.
- *Rationale:* A10 kept invariant 7 as MHD semantics; following alphaTab's order would make alphaTab's traversal the meaning of MHD documents (e.g. 23 played bars for 5 written in `|: 0 1 :| 2 :| 3 :| 4`).

### A38. Ending bars after a repeat end (approved)

- Unchanged MHD rule: an ending bar is played only in the passes its `alternateEndings` list. On the final pass, ending-group bars after the played repeat end that do not list that pass are skipped.
- Observed divergence: alphaTab 1.9.0 stops tracking the repeat at the group's last repeat end (`Repeat.onClosing`), so it plays the remaining ending bars regardless of their numbers (`|: 0 |1. 1 :| |1. 2 |2. 3 | 4` plays 0 1 0 2 3 4 instead of 0 1 0 3 4). The Playback Score diagnostics report it with a warning. No new validation; the document is not rejected.

### A39. A repeat end without its own repeat start after an ending group (approved)

- It repeats from the bar immediately after the ending group: `|: 0 |1. 1 :| |2. 2 | 3 4 :| 5` plays 0 1 0 2 3 4 3 4 5. The ending group belongs to the previous repeat (invariant 9), so its last bar is that repeat's end for invariant 7. No implicit repeat start is inserted.
- Observed divergence: alphaTab 1.9.0 ignores this repeat end (0 1 0 2 3 4 5); A29's warning reports the difference and states the MHD order.

### A40. Integer tick coordinates (approved; superseded the same day by the revision below)

- *Original wording (superseded):* MHD fractions stay exact. Integer ticks are produced only when an exact position becomes a tick coordinate, by truncation as alphaTab does: a position inside a bar is `trunc(position × nominal bar length)`; a pickup bar's length (A33) is the exact length of its longest voice, truncated once. Absolute ticks are computed from exact integer bar origins, so no rounding accumulates across bars.
- **Revision (owner decision 2026-12-02, Option A — match alphaTab 1.9.0 exactly).** The goal is timeline/playback alignment, not a universal integer-tick rule. Ticks reproduce alphaTab 1.9.0's own calculation at each boundary, with no blanket truncation: a position inside a bar is `nominal × (numerator / denominator)`, fractional where alphaTab keeps the fraction (`ModelUtils.ratioPositionToTick` of the adapter's ratio; a tempo change at 1/7 of a 4/4 bar is at 548.571… ticks, not 548); a nominal bar length is `numerator × valueToTicks(denominator)`; a pickup bar (A33) is its longest voice laid out as `Voice.finish` does, from per-beat truncated lengths (`valueToTicks`, `applyDot`, `applyTuplet`; grace beats 120, 60 or 30 ticks, a before-beat group taking its time from the previous beat or starting before 0, an on-beat group from its main beat): seven 7:4 sixteenths are 959 ticks, not 960. Bar origins are sums of these integer bar lengths, so nothing drifts across bars. MHD fractions stay exact.

### A41. No fermata hold in the timeline (approved)

- The timeline and `durationMs` add no time for fermatas: duration comes from the played bars, the tempo map and ticks only (A4 left fermata playback to the timeline; alphaTab 1.9.0's MIDI ignores fermatas, so audio and timeline agree).

**Implementation status and findings (2026-12-02):** A36–A41 implemented locally in `packages/music-model/src/timeline/` (`playbackOrder`, `buildTimeline`) and in `packages/music-engine/src/playback/repeat-order.ts` (the A38 warning; the A39 wording of A29's warning) on branch `phase1/timeline-playback-order` (merged in PR #39, merge commit `4f3834f`); `deriveMeta` now includes `durationMs`. Evidence: Node tests, including a comparison with alphaTab 1.9.0's played bar order and MIDI end time (MUSIC_ENGINE.md §3.5 *Timeline implementation*). Two points need an owner decision:

- **A40 *Finding*** (resolved 2026-12-02 by the A40 revision above). A40 assumed alphaTab-compatible truncation, but alphaTab 1.9.0 does not truncate a tempo change's tick (`ModelUtils.ratioPositionToTick` keeps the fraction; a change at 1/7 of a bar ends 0.1 ms earlier in alphaTab than in the original timeline) and truncates a pickup bar's beats one by one (`MasterBar.calculateDuration`: seven 7:4 sixteenths are 959 ticks in alphaTab, 960 in the original timeline). The timeline now reproduces both; tests compare them with alphaTab.
- **Tick shift (finding; decided below).** When the first played bar starts with a before-beat grace, alphaTab 1.9.0 shifts every MIDI event later by the grace group's length (`AlphaSynthMidiFileHandler.tickShift`, 120 ticks for an eighth grace); its tick lookup, the cursor and clock axis, is not shifted. Its audio is therefore that much longer than the bar lengths (62.5 ms at 120 bpm); with a pickup the grace is counted twice (the pickup length already includes it), so a 120-tick silence precedes bar 1. The timeline does not include the shift (played tick 0 = start of the first played bar); the difference is pinned by a test and an owner decision is needed.
- **An ending bar that opens the next repeat** (`|2. C |:`, valid under invariant 9). No decision says whether its endings apply inside the next repeat; the timeline refuses such documents (`timeline-unsupported`) instead of guessing. alphaTab 1.9.0 plays `|: 0 |1. 1 :| |:2. 2 3 :| 4` as 0 1 0 2 3 4 (the second repeat is not repeated). **Resolved 2026-12-12 by owner decision M8 (Amendment 22, A56):** the structure is invalid MHD (`alternate-ending-opens-repeat`).

**Tick shift decision (owner decision 2026-12-02, Option A — include alphaTab's lead-in).** The timeline accounts for alphaTab 1.9.0's MIDI lead-in so that its duration matches playback:

- Score coordinates are unchanged: written positions and played bars are not shifted, and the first played bar starts at score tick 0. A before-beat grace at the very start lies at its negative score tick (`Voice.finish`).
- The lead-in (`Timeline.leadInTicks`) is alphaTab's tick shift (`MidiFileGenerator._detectTickShift`): the magnitude of the earliest first-beat start among bar 0's non-empty voices, 0 without one.
- Audio time has its own origin: 0 ms is score tick `-leadInTicks`, so score tick 0 comes after the lead-in. `tickToMs` and `msToTick` both use this origin, clamped to `[-leadInTicks, totalTicks]` and `[0, durationMs]`; `durationMs` includes the lead-in and equals alphaTab's MIDI end time in the tested cases (one known exception, the silent tail below, resolved 2026-12-09).
- alphaTab's own behaviour is kept: with a pickup the leading grace counts twice (it is in the pickup's length and in the shift); bar 0's own tempo events are written before the shift is detected, so on the score axis they lie `leadInTicks` earlier (bar 0's starting tempo at the audio-time origin).
- The PlaybackClock and PlaybackController contracts are unchanged: the clock's `ms` is alphaTab's `currentTime × speed`, counted from the start of the MIDI (the audio-time origin), and its `tick` is alphaTab's API tick, which the API shifts back to the score axis (negative during the lead-in).
- *Implementation status (2026-12-02):* implemented on branch `phase1/timeline-playback-order`, merged in PR #39 (merge commit `4f3834f`); tested against alphaTab's tick shift, tick lookup and MIDI end time for a regular first bar, a pickup and a tempo change inside bar 0.
- *Correction (2026-12-09, branch `phase1/grace-note-timeline-fix`; no change of this decision):* the tested cases all used one eighth grace, the only shape where the written value and alphaTab's length agree. alphaTab 1.9.0 sets a grace's duration from its group size (`Beat.finish`: one → eighth, two → 16th, three or more → 32nd) before deriving its playback length (`Beat.updateDurations`: 120, 60, 30 ticks); the timeline used the written value, so for example one 16th grace gave a 60-tick lead-in where alphaTab shifts by 120. The timeline now uses the group size (A40's rule: alphaTab's own calculation). Lead-in, pickup lengths, `durationMs` and bar 0's tempo-point ticks change only for documents whose bar 0 holds such a group; audio and the PlaybackClock never depended on them. Contract: MUSIC_ENGINE.md §3.5 *Grace notes*; evidence: `timeline.test.ts` *grace lengths*, `grace-timing.test.ts`.

**Known discrepancy: silent tail after a terminal pickup (pre-PR audit 2026-12-02; open, no decision taken).** alphaTab 1.9.0's MIDI ends at its last event. A tempo change positioned after the last note of a pickup bar (positions are measured against the nominal bar length, A33) lies past the pickup's real end; when that pickup is also the last bar played (for example a one-bar pickup document), alphaTab's tempo event comes after the last note and extends its MIDI with a silent tail: a pickup of one quarter at 120 bpm with a change at 1/2 of the 4/4 bar ends at 1000 ms in alphaTab and at 500 ms in the timeline. The timeline does not extend `durationMs` with that tail and has no special case for it; reproducing it needs an owner decision. Every other case tested agrees (among them a let-ring last note and a D.C. al Fine ending in the pickup). This is a documented limitation; S5 parity is not claimed.

*Resolution (2026-12-09, branch `phase1/final-pickup-silent-tail-fix`; no change of the tick shift decision or of A33):* the score ends at the end of its last played bar, and nothing positioned at or after that end takes effect. The timeline's tempo map holds no point at or after `totalTicks`; the Playback MIDI removes alphaTab's tempo events at or after the last played bar's end; playback and export ignore pedal markings there (a pedal still down is released at the end, P5). Both the player and the MIDI export now end at 960 ticks / 500 ms for the example above, as `durationMs` already did. A change past a pickup that is followed by another bar still falls inside that bar (A33, unchanged). Contract: MUSIC_ENGINE.md §3.5 *End of the score*; evidence: `timeline.test.ts` *the end of the score*, `score-end.test.ts`.

## Amendment 18 (2026-12-02): the NoteEvent contract

The original decision, Amendments 1–17 and A1–A41 are unchanged. On 2026-12-02 the owner approved the NoteEvent recommendations of the research report, then revised the identity rule after the contradiction it found (one MHD note can produce several MIDI note-ons in alphaTab 1.9.0). A10 stays deferred, A29 in force, A12 kept. No MHD schema change.

### A42. What a NoteEvent is (owner decisions 1–5 and 7, approved)

- **Playback semantics (option B).** A NoteEvent is a note-on as alphaTab 1.9.0's MIDI generator produces it for an MHD note, with its length: ties merged in written order (a tie destination has no event of its own), staccato, let ring, palm mute, dead notes and the other playback length changes alphaTab applies; no separate event for a legato-slide target. Notation stays in MHD; NoteEvents are derived and never stored.
- **Timing from the canonical timeline only.** Onsets and lengths use the timeline's played bars and its tick arithmetic (A33, A34, A40 revised, the lead-in); milliseconds come from `tickToMs`. No independent timing model.
- **Sustain pedal** does not lengthen `durationTicks` or `durationMs` (P5 stays a playback-only MIDI change); pedal state, if needed, is a future separate contract.
- **Velocity** is alphaTab's effective MIDI velocity, with its dynamic and accent adjustments and the default dynamic *f* (A23). `Note.velocity` is not used; its unsupported diagnostic stays.
- **Hand:** `Note.hand`, else `Staff.hand`, else on a two-staff keyboard track the upper staff `right` and the lower `left`, else `null`. No inference for one-staff keyboard tracks or other tracks.
- **Ties** follow alphaTab's written-order resolution. Where a tie's written-order destination is not the next played occurrence (a repeat return or a jump), no other semantics are invented; a diagnostic names the notes and the discrepancy.
- **Tracks:** events for every eligible MHD track, also tracks the Playback Score leaves out (A5); independent of the controller's mute, solo, volume and channels.
- **Clarifications (approved):** percussion keeps the MHD GM key (A12; alphaTab's playback remapping, e.g. half-open hi-hat 42 → 46, is not used); brush onsets use the Playback Score's brush timing with the P1 default span, not the Render Score's span 0.

### A43. Identity and expansion (owner decision 6 as revised, approved)

- Identity is `noteId + playIndex + subIndex`. `playIndex` is the zero-based index of the source bar's occurrence in the canonical played-bar sequence (`Timeline.played`; global, so ordering and identity are unambiguous). `subIndex` is zero-based and local to `noteId + playIndex`, in chronological note-on order, and alphaTab's generation order at an equal onset. An ordinary note has one event with `subIndex` 0; repeated occurrences of a written note differ in `playIndex`; generated events keep the source MHD `noteId` (no invented note ids).
- **Expansions** (audit of every note-on in alphaTab 1.9.0's `MidiFileGenerator`): `_generateTrill` (MHD `note.effects.trill`: alternating events at the note's key and `string tuning + trill fret`, each `MidiUtils.toTicks(trill speed)` long, the last one cut at the note's end) and `_generateTremoloPicking` (MHD `beat.effects.tremoloPicking`: repeated events of the same key). Not reachable from MHD and therefore not expanded: `_generateOrnament`, `_generateRasgueado`, `_generateDeadSlap` (the adapter never sets ornaments, rasgueado or dead slaps). Bends, slides, vibrato and whammy add pitch-wheel events, not note-ons.
- **Implementation approach (recorded with the decision):** the events are taken from alphaTab's own `MidiFileGenerator` run on the document's Score with the Playback brush default, playing in its own order; each note-on is attributed to its source note and bar occurrence and placed on the canonical timeline (the occurrence's start plus alphaTab's offset inside the bar). This uses two internal alphaTab 1.9.0 methods (`_generateNote`, `_generateMasterBar`) on one generator instance, the same kind of version dependence A8 accepts for the hook; an alphaTab upgrade re-runs these tests. Where alphaTab's played order differs from MHD's (A29, A38, A39), each MHD occurrence uses the events of that written bar as alphaTab generated them, and a diagnostic says so.

**Implementation status (2026-12-02):** A42–A43 implemented locally on branch `phase1/note-events`, not reviewed or merged: `NoteEvent`, `Hand` and `resolveHand` in `packages/music-model/src/contracts/note-event.ts`; `buildNoteEvents` in `packages/music-engine/src/playback/note-events.ts` (exported, MHD types only). Evidence: Node tests comparing every event with an independent run of alphaTab 1.9.0's MIDI generator (all 28 Render Score inputs and focused cases for every listed effect, the trill and tremolo expansions included), with the Playback Score MIDI for brushes, and hand-written expectations for identity, hands, ties, percussion keys, the lead-in and the pedal (MUSIC_ENGINE.md §3.5 *Note events*). The S5 parity criterion is not claimed. Not verified: audio and browsers. **Update (2026-12-02):** merged as PR #40 (merge commit `8ec9667`); `buildNoteEvents(doc)` is public in music-engine; A42–A43 unchanged.

## Amendment 19 (2026-12-07): GP7 export from the Render Score

The original decision, Amendments 1–18 and A1–A43 are unchanged. On 2026-12-07 the owner approved decisions D1–D8 for the Phase 1 GP7 export after a preflight that found three problems in alphaTab 1.9.0's `Gp7Exporter` output of the Render Score. They answer **A5 open question 2** (export channels) and the export parts of A12 (half-open hi-hat), A21 (whether GP7 keeps slurs) and K11 (the GP7 stringed-staff finding). The investigation below was done on the production `toAlphaTab` and alphaTab 1.9.0's source; the `Gp7Exporter` is not modified or patched.

**Investigation (2026-12-07).**

- **Channels:** the Render Score keeps the placeholder channels 0/0 (A27), and the exporter writes them: every track's `<MidiConnection>` was `PrimaryChannel 0, SecondaryChannel 0`, percussion included. (alphaTab's GP7 importer reassigns channels on re-import, which hides this in round trips.)
- **K11, cause found:** `GpifWriter` gives a staff that has no tuning, is not percussion and has notes alphaTab's default 6-string (first staff) or 5-string (second staff) guitar tuning (`Tuning.getDefaultTuningFor`) and assigns guitar strings and frets to its notes (`FingeringAssigner`). The piano, flute, horn and cello tracks of the test inputs were written as `acousticPiano` (or their instrument) *with* "Guitar Standard Tuning" and came back as 6- and 5-string staves. Guitar, bass and percussion were written correctly. No public alphaTab setting avoids it.
- **Slurs:** `GpifWriter` writes only beat-level legato (`Beat.isLegatoOrigin`), never note slurs (`Note.slurOrigin`/`slurDestination`, which the Render Score uses for MHD slurs, A21). No MHD slur reaches a GP7 file. Separately, `Gp7Exporter` first clones the Score through alphaTab's JSON serializer; its note-id lookup resolves a slur's start only if the start note was read before the end note (alphaTab order: track, staff, bar, voice, beat, note). A slur whose end comes first in that order (here: from a second staff to the first) throws `TypeError: Cannot set properties of undefined (setting 'slurDestination')`: 2 of the 28 Render Score inputs (`synthetic-slurs`, `mhd-notation-semantics`, one such slur each). Removing only those slurs removes the crash; keeping only them reproduces it.
- **Endings:** `GpifWriter` writes a bar's endings only while the 32-bit mask is positive, so a bar with ending 32 (bit 31) loses every ending (confirmed by a test).
- **Determinism:** the GPIF contains alphaTab's object ids, which come from global counters; two exports of the same document differed. The public `Score.resetIds()` (which alphaTab's own importers call) makes them equal.
- **Container:** `VERSION` `7.0`; `Content/score.gpif` with `GPVersion` 8.1.3, "GP8" encoding, written by alphaTab 1.9.0.

### A44. Export channels (D1, approved)

- The file's channels come from the Playback Score's channel policy (`allocateChannels`, A5, A28 P2–P4), computed on the tracks that are written, as **metadata only**: the file's music comes from the Render Score; the Playback Score is never built for an export.
- Percussion 9/9; melodic tracks in document order (pairs up to 7, then single channels, then sharing with the earliest track of the same program and bank). Sharing is `engine-policy`/`info`; a track with no channel is **left out of the file** with `engine-policy`/`warning`. No written track keeps the Render Score placeholder: every track has the plan's channels (with 8–15 melodic tracks the plan can give the first track 0/0 as its single channel; that is the plan, not the placeholder).

### A45. Staves without strings (D2, K11; approved)

- A non-percussion track with a staff without `stringed` is **left out of the file**, never written with a guitar tuning or guitar fingering it does not have: `unsupported`/`warning`, feature `staff.stringed`, the track id and the ids of those staves, location track and first such staff. The whole track is left out: removing one staff would break slurs that reach it and the track's structure.
- Guitar, bass and other stringed tracks keep their tuning; percussion keeps alphaTab's percussion representation. Instrument identity is the track's own program and instrument set.
- If no track can be written, the export fails (`unsupported`/`error`, feature `document`).
- What Guitar Pro shows for these files is not verified (A48 *Verification*).

### A46. Slurs (D3, approved)

- MHD slurs are **removed from the export's copy** of the document before its Render Score is built (the source is never changed), and every slur of a written track gets `unsupported`/`warning`, feature `track.slurs`, ids slur, from, to, location track: the GP7 writer cannot write note slurs. This also removes the serializer crash, without patching alphaTab.
- Mapping MHD slurs to GP7 beat legato is **not** done: it is a different representation (one legato chain per voice from beat to beat) that cannot hold overlapping, nested, cross-voice or cross-staff slurs; it needs its own owner decision.

### A47. Failures, the result and `export-failed` (D4–D6, approved)

- Public `exportGp7(input: unknown): Gp7ExportResult` from `@musichub/music-engine`: `{ ok: true; bytes: Uint8Array; format: 'gp7'; diagnostics; issues } | { ok: false; diagnostics; issues }` (`issues` are `validateDocument`'s, as in `ImportResult`). No alphaTab type is public; `toAlphaTab` stays internal. `bytes` is a fresh array per call; equal input gives equal bytes; the input is never changed.
- **Fails:** an invalid document (`invalid-document`), a document without a Render Score (its diagnostics), no writable track (`unsupported`/`error`), a bar with ending 32 (`unsupported`/`error`, feature `masterBar.alternateEndings`, the master bar's id and index), and a serializer exception — the one new code **`export-failed`** (`error`, aspect `export`, no exception text).
- Every export diagnostic has aspect `export`. The A2 contract is otherwise unchanged.

### A48. Losses, the browser download and verification (D4, D7, D8; approved)

- **Losses (warnings, the file is written):** every Render Score diagnostic of the written tracks is passed on with aspect `export` and the source document's track index, except `render-limited` (display only: alphaTab keeps the data and the GP7 writer writes it, e.g. an ottava on a tab-only staff, endings 9–31). Two `info` diagnostics are raised to `warning` because the file loses musical information: the half-open hi-hat on GM 42 (A12: written as alphaTab's single half-open articulation, so 42 and 46 are not distinguished) and per-note velocity. Others keep their severity (e.g. a track colour or fret count, which a GP7 file does not take from MHD, stay `info`). Tenuto with an accent, unplaced fermatas, spellings, techniques without an alphaTab form and the other A27 losses arrive as their Render Score diagnostics.
- **Browser download (D7):** `/studio/local` (still unlinked) gets "Download Guitar Pro file" (shared Button): it runs `exportGp7` on the opened document in the browser and downloads `<title>.gp` (a safe file name); nothing is uploaded or stored; one export at a time; the object URL is revoked 30 s after the click (WebKit reads it asynchronously) or on unmount. Warnings and failures are a shared Alert (warning: `role="status"` with the distinct reasons; failure: danger, `role="alert"`), separate from playback errors.
- **Verification (D8):** representative files written by the production API are committed in `packages/music-engine/fixtures/export/gp7/` with their diagnostics and a byte-for-byte test, and with a manual Guitar Pro 7/8 checklist. Automated checks inspect the GPIF; alphaTab re-imports are internal round trips, not independent evidence (OQ2). **Opening the files in Guitar Pro or another application has not happened**; the Phase 1 exit criterion "GP7 and MIDI exports open in third-party apps" stays **not met** until the owner does it.

**Implementation status (2026-12-07):** A44–A48 implemented locally on branch `phase1/gp7-export`, not reviewed or merged: `exportGp7` (`packages/music-engine/src/export/`), the fixtures, and the `/studio/local` download. MHD v1 is not declared stable; no `.mhd.json` export. *Merged (PR #55). Compatibility hardening (local on `phase1/compat-hardening`) applies the A48 loss rule to one more case found by a GP7 round trip: a GP7 file stores one transposition per track (the first staff's), so a later staff with a different `transpositionPitch` is reported (`unsupported`/`warning`, `staff.transpositionPitch`); MUSIC_ENGINE.md §4.4.*

## Amendment 20 (2026-12-07): Left-hand fingering numbering

The original decision, Amendments 1–19 and A1–A48 are unchanged; numbering continues from A48. On 2026-12-07 the owner approved the MHD left-hand fingering numbering. It answers the "left-hand fingering numbering" item of the A6 unresolved owner decisions and lifts the hold of **K13** (A26). The other A6 items stay open, in particular **rimshot on GM 40**: unchanged, a plain GM 40 with `unsupported`/`warning` (MUSIC_ENGINE.md §4.1b). No MHD schema change: `Note.effects.fingering.left` keeps its type and its range 0–5 (`schemaVersion` stays 1, no migration); this amendment gives each value its meaning. MHD v1 is not declared stable (A24).

**Verification of alphaTab 1.9.0 (2026-12-07, from `dist/alphaTab.d.ts` and `dist/alphaTab.core.mjs`).**

- `Fingers`: `Unknown` −2, `NoOrDead` −1, `Thumb` 0, `IndexFinger` 1, `MiddleFinger` 2, `AnnularFinger` 3, `LittleFinger` 4. A note has fingering when either hand is not `Unknown`.
- Readers: the GPIF reader maps `LeftFingering` P/I/M/A/C to 0–4; the GP3–5 reader maps 0–4 unchanged and anything else to `Unknown`; alphaTex `lf n` takes 1–5 counted from the thumb (no form for `NoOrDead`); the MusicXML reader maps `<fingering>` 0 to `NoOrDead` and, for a part whose MIDI program is not a keyboard program, 1–4 to the index … little finger and 5 to the thumb (MusicHub's numbering); for a keyboard part it reads keyboard numbering (1 thumb … 5 little).
- Drawing: on a non-keyboard program the left hand is drawn 0 (`NoOrDead`), T (thumb), 1–4; on a keyboard program (internal `GeneralMidi.isPiano`: programs 0–7 and 16–23) fingering is drawn in keyboard numbering and `NoOrDead` draws nothing.
- GP7 writer: writes `LeftFingering` P/I/M/A/C for 0–4 only; `NoOrDead` is not written.

### A49. MHD left-hand finger values (approved)

- `Note.effects.fingering.left` is the finger of the fretting (left) hand: **0** open string / no left-hand finger, **1** index, **2** middle, **3** ring, **4** little, **5** thumb. Absent means no left-hand fingering and is never read as 0. These are MusicHub's values; an engine's numbering never replaces them.
- **Adapter mapping** (`packages/music-engine`, both directions from one table): MHD 0 ↔ alphaTab `NoOrDead` (−1), 1–4 ↔ 1–4, 5 ↔ `Thumb` (0). alphaTab `Unknown` (−2) is no fingering: the importer writes nothing, never 0. Any other alphaTab value has no MHD form (`unsupported`/`warning`, feature `note.effects.fingering.left`, nothing imported).
- **Render Score:** every MHD value is converted. Finger 0 on a track whose MIDI program alphaTab draws as a keyboard is kept but not drawn: `render-limited`/`warning`. alphaTab draws fingers on keyboard programs in keyboard numbering (thumb as 1); the finger is the same, so that is not reported. Playback is unaffected (fingering is notation only).
- **GP7 export (A48):** fingers 1–5 are written as GPIF `LeftFingering` I, M, A, C, P. Finger 0 is not written by alphaTab 1.9.0's GP7 writer: `unsupported`/`warning`, aspect `export`, one per note of a written track, with the note id and location. That Guitar Pro reads `P` as the left-hand thumb is alphaTab's reading of the format, not verified in Guitar Pro (A48 *Verification*).
- **Strategy B (A1):** the oracle writes fingers 1–5 as alphaTex `lf` (thumb first, its own table from this decision) and records finger 0 as an oracle gap (`fingering`), removed from the compared copy only for that note.
- **Spike history:** the S2 report (§5, §10.4) lists "Left-hand finger 5" as unconvertible and the numbering as undocumented; it is historical and unchanged.

**Implementation status (2026-12-07):** A49 implemented locally on branch `phase1/left-hand-fingering`, not reviewed or merged. Rimshot on GM 40 and the other open A6 items are unchanged. *Merged (PR #56).*

## Amendment 21 (2026-12-09): MIDI export contract

The original decision, Amendments 1–20 and A1–A49 are unchanged; numbering continues from A49. **Status: approved (owner decision 2026-12-09).** The owner's task brief of 2026-12-09 ("Phase 1 — Complete MIDI Export Implementation") asked for a first-version Standard MIDI File export and for its contract to be defined; A50–A55 were proposed with the implementation on branch `phase1/midi-export`, and the owner approved them on 2026-12-09 with two clarifications, applied below: the file uses the playback velocity (A52), and a track that cannot have a channel without incompatible sharing fails the export instead of being left out (A53). MUSIC_ENGINE.md §4.4 had recorded that MIDI export needed a decision package (Score, repeat order, tempo map, SMF type, left-out tracks, download); A50–A55 answer each point.

### A50. Scope and architecture (approved)

- Public `exportMidi(input: unknown): MidiExportResult` in `@musichub/music-engine`, beside `exportGp7`. MHD types only; no alphaTab or third-party type in its declarations.
- **File writer:** MusicHub's own SMF 1.0 writer (`src/export/smf.ts`, internal; MIDI only, no MHD). No new dependency: the file needs a dozen event kinds; alphaTab's `MidiFile`/`MidiFileGenerator` output is not used for the file.
- **Notes:** the established NoteEvent contract (A42–A43, `buildNoteEvents`): MHD-attributed note-ons on the canonical timeline in MHD playback order. Consequence, stated plainly: NoteEvents are built by alphaTab 1.9.0's MIDI generator inside music-engine, so the performance of the notation (grace placement, ties, staccato, let ring, palm mute, dead notes, harmonic keys, trills, tremolo picking, accents and dynamics as velocity) is alphaTab's, exactly as in playback. The export does not re-implement it and adds no second interpretation.
- **Everything else** (tempo map, time and key signatures, played order, channels, controllers, pedal) comes from MHD, music-model's timeline and the A5 channel plan. The exporter needs no browser, audio context or PlaybackController.
- This replaces the earlier plan wording "MIDI file export via alphaTab `MidiFileGenerator`" (PROJECT_SPEC.md §2.1, MUSIC_ENGINE.md §4.3, §9; MUSIC_ENGINE.md §2.2 stays an inventory of alphaTab's capabilities): the generator is used only through NoteEvents.
- MIDI file import stays post-v1 (Q4).

### A51. File structure and timing (approved)

- Standard MIDI File **format 1**, division **960** ticks per quarter note (= MHD `PPQ`): one MIDI tick is one score tick, nothing is rescaled.
- **Order:** the MHD playback order of the timeline (repeats, endings and jumps expanded); where alphaTab's own order differs (A29, A38, A39) the file follows MHD, as NoteEvents do (their warning is passed on).
- **Time axis:** a file tick is `round(scoreTick + lead)`, always from the absolute score tick, never from a rounded delta, so no rounding error accumulates. `lead` is the timeline's lead-in (a before-beat grace at the very start), the origin the Playback MIDI and NoteEvents use. (The first version also shifted the file to an earlier NoteEvent and reported `beat.grace`, a temporary compensation for point 5 below; removed with its fix.)
- **Track 0 (conductor):** the title (track name), the copyright, time signatures and key signatures (concert key, A22) at every played bar where they change, and the timeline's tempo map (first point at tick 0; µs per quarter = `round(60 000 000 / bpm)`, so 90 bpm is stored as 666 667 µs). Sections, markers, lyrics and other text are not written.
- **First bar:** when the file's first bar (lead-in plus the first played bar) is not its nominal length (a pickup bar, a leading grace), its own length is written as its time signature (the nominal denominator if it divides, else the smallest power of two up to 64; e.g. 1/4, 33/32) and the nominal signature follows at the second played bar, so that readers place bar lines where the score has them (MuseScore 4.7.8 misplaced every later bar line without it). This is how the file represents the first bar; the MHD time signature is not changed. A length no MIDI time signature can express keeps the nominal one (`approximated`/info, `masterBar.isAnacrusis`).
- **Tracks 1…n:** one per written MHD track in document order (both staves of a two-staff track in one track), named after the track.
- **End of Track** on every track at the end of the last played bar (or at its last event if later).
- **Limits:** only the delta between two events is limited (0x0FFFFFFF ticks); absolute ticks are not. A longer gap fails the export (`export-failed`).
- **Ordering at one tick** (deterministic): the copyright notice (SMF 1.0: the first event of the first track), the other meta events; bank select MSB, LSB; program change; volume and pan; note-offs; sustain pedal; note-ons; then input order. Equal input gives equal bytes.

### A52. Notes (approved)

- Key: the NoteEvent pitch (sounding: capo, tuning and harmonics included, staff transposition not applied; for percussion the MHD General MIDI key, A12). A key outside 0–127 is left out (`unsupported`/warning, `note.pitch`).
- Start and length: the NoteEvent's, on the A51 axis; a length under one tick is written one tick long (`approximated`/info, `note.duration`).
- Velocity (owner clarification 2026-12-09: the file keeps the dynamics MusicHub playback plays): the NoteEvent velocity for every note, which is the velocity of the Playback MIDI: alphaTab 1.9.0's generator resolves it from the beat dynamic (default *f*, A23; `15 + 16 × dynamic`) with its accent, heavy-accent, ghost-note and hammer-on/pull-off adjustments; always 1–127. `Note.velocity` (MHD: "1..127, default from dynamic") is not used by playback (alphaTab has no per-note velocity; the Render Score reports it as `playback-ignored`), so it is not written either: `playback-ignored`/warning, `note.velocity`, once with every affected note id. This is the one intentional difference from the documented MHD meaning; it disappears if playback ever honours `Note.velocity`.
- One channel (all tracks on it): a key struck while it still sounds ends the sounding note at that tick (`approximated`/info, `note.duration`); two strikes of one key at one tick become one note with the longer length and the higher velocity (`approximated`/info, `note.pitch`); where tracks share a channel, a note that ends where another track strikes the same key ends one tick earlier, because the order of events of different tracks at one tick is not defined (a one-tick note cannot end earlier: `approximated`/warning).

### A53. Channels and controllers (approved)

- Channels: the A5 plan (`allocateChannels`, as playback and the GP7 export), primary channel only (the secondary carries pitch bends in playback; none are written). Percussion always on channel 10 (zero-based 9); melodic tracks never on it. From the 16th melodic track a track shares the channels of an earlier track with the same program and bank (`engine-policy`/info, or warning when its volume or pan differ, since the first track's set-up applies to both). **Channel exhaustion (owner clarification 2026-12-09):** no track is ever left out of a successful file. A track that would need incompatible sharing (a melodic track when all 15 melodic channels are in use and none has its program and bank; a percussion track whose program or bank differs from the first percussion track's, since all percussion shares channel 10) fails the export: `limit-exceeded`/error, `track.instrument`, one per such track with its id and index; no bytes.
- Set-up at tick 0 by the first track on a channel: bank select (MSB `bank >> 7`, LSB `bank & 127`), program change, volume (controller 7, `round(volume × 127)`), pan (controller 10, `round((pan + 1) × 63.5)`: 0, 64, 127).
- Mute and solo are mixer states, not MIDI: every track is written and sounds (`playback-ignored`/info, `track.mixer`).
- **Sustain pedal:** controller 64 (127 down, 0 up) on keyboard tracks (`piano`, `synth`), with the A28 P5 rule: one pedal per track, staves combined with OR in playback order, all transitions at one tick together, a pedal still down at the end released at the end of the last played bar. Note lengths are not extended (the receiving instrument holds them). A pedal on a shared channel also holds the other tracks on it: `engine-policy`/warning, `bar.sustainPedal`. This is MIDI's own pedal; A28's playback-only note-off extension exists because alphaTab's synthesizer ignores controller 64.

### A54. Losses (approved)

Reported once per feature with every affected MHD id, aspect `export`: bends, slides (out and in; after a legato slide the target is not struck and the first note is held at its own pitch), note and beat vibrato, whammy bar (`unsupported`/warning: no pitch-bend events in this version), fade-in (warning: no expression changes), crescendo/decrescendo (info: velocity follows the dynamic marks, as in playback), lyrics (info). Notation-only information (clefs, ottava, fingering, slurs, display options, fermatas, which add no time, A41) is not performance data and is not reported.

### A55. Result, failures and verification (approved)

- `MidiExportResult`: `{ ok: true, bytes: Uint8Array<ArrayBuffer>, format: 'midi', diagnostics, issues }` or `{ ok: false, diagnostics, issues }`, like `Gp7ExportResult`. Failures: `invalid-document` (validation issues returned), `unsupported` (the timeline cannot order the document, or no NoteEvents), `limit-exceeded` (A53: a track without a compatible channel), `export-failed` (a value MIDI cannot hold; the writer refuses rather than truncating). The input is never changed.
- **Fixtures:** `packages/music-engine/fixtures/export/midi/` (`.mid`, diagnostics, intended events), checked byte for byte.
- **Independent readers:** Apple AudioToolbox (`MusicSequenceFileLoad`, macOS) reads every fixture and agrees with the intended events (resolution, track count, tempo, time and key signatures, names, controllers, every note's key, start, length and velocity); MuseScore 4.7.8 opens all 14 fixtures. Both are local checks, not CI dependencies. No DAW or other application has been checked; the Phase 1 exit criterion "MIDI exports open in third-party apps" needs the owner's check.

**Owner decisions of 2026-12-09 on the open points.**
1. A50–A55 approved.
2. Velocity: the playback velocity (A52, applied).
3. A browser download in `/studio/local` like the GP7 one (D7): not in this change; a separate follow-up.
4. Pitch bends (bends, slides, vibrato, whammy): deferred.
5. **Resolved 2026-12-09** (branch `phase1/grace-note-timeline-fix`; see the correction under Amendment 17): a timeline defect found here: for a leading before-beat grace whose MHD duration alphaTab changes (a single 16th grace), `Timeline.leadInTicks` (60) is shorter than where alphaTab's generator places the grace (−120 ticks), so `tickToMs` and the playback clock origin disagree with alphaTab for such documents. Root cause: the timeline took a grace's playback length from its written value, while alphaTab 1.9.0 sets it from the size of the grace group; the timeline now does the same, and the export's compensation is removed.

**Review (2026-12-09, same branch).** A technical review of the implementation fixed: the writer refused absolute ticks above 0x0FFFFFFF although SMF limits only deltas (long expanded timelines failed); the copyright notice was not the first event; a pedal on a shared channel and a one-tick note that cannot be separated on a shared channel were not reported. The independent reader check now also compares End of Track positions.

**Implementation status (2026-12-09):** implemented on branch `phase1/midi-export`, merged (PR #61, merge commit `0214bdd`).

## Amendment 22 (2026-12-12): MHD v1 format contract (finalization audit M1–M16)

The original decision, Amendments 1–21 and A1–A55 are unchanged except where A56 resolves the open "ending bar that opens the next repeat" decision (Amendment 17). On 2026-12-12 the owner approved all sixteen recommendations of the MHD v1 finalization audit (`docs/audits/2026-12-12-mhd-v1-finalization-audit.md` §4, §9) with three modifications. This amendment does **not** declare MHD v1 stable (A24) and implements no writer, reader or export.

### A56. MHD v1 format contract (approved)

- **M1** `.mhd.json` files; the reader recognises `.mhd.json`, `.mhd` and `.json` by content; downloads `application/json`. *Reader recognition implemented (WP2, `isMhdContentCandidate`, `parseDocument`); Studio open by content and `.mhd.json` download implemented (WP3; merged, PR #75).*
- **M2** canonical form: schema key order, extension keys sorted at every depth, compact JSON with a final newline, UTF-8 without a BOM, only from a validated document. *Implemented (WP2, `serializeDocument`).*
- **M3** every string well-formed Unicode (no lone surrogate); `meta.title` and track names non-blank; no normalisation. *Validator (invariant 20).*
- **M4** a spelling must spell its pitch. *Validator (invariant 18).*
- **M5** *(modified)* time and key signatures, triplet feel and clef are stateful (in effect until changed); **repeating the current triplet feel or clef is allowed**; repeating the current time or key signature stays an error (invariant 8). *Specification.*
- **M6** *(modified)* a percussion staff has no strings or transposition; tablature only on stringed or percussion staves; sounding pitch within MIDI 0–127; **a staff with every display option off is allowed**. *Validator (invariants 13, 17).*
- **M7** string *n* is the *n*-th tablature line from the top, also for re-entrant tunings. *Specification.*
- **M8** an ending bar that opens the next repeat is invalid; the ending-bar design (invariant 9 grouping) is not reopened. *Validator (invariant 9).*
- **M9** *(modified)* `Note.velocity` is authored data, preserved exactly through validation and future serialization; current playback need not apply it; no playback semantics are invented. *Specification and tests.*
- **M10** opening a file keeps the document id and all element ids; "save as copy" gives a new document id. *Reader keeps every id (WP2); "save as copy" implemented as `copyDocumentWithNewId` and the Studio *Save as copy* download (WP3; merged, PR #75; no server save exists).*
- **M11** a Studio export writes the opened document unchanged; session state is not part of it. *Implemented (WP3, Studio *Download MusicHub file*; merged, PR #75).*
- **M12** extensions stay open; `musichub.` is reserved (v1 defines no key in it, so such keys are rejected). *Validator.*
- **M13** at most 50 MB uncompressed, matching the API; no limit on track or bar counts beyond the existing ones. *Implemented (WP2): writer and reader, 50 000 000 bytes (decimal megabytes; not 50 MiB = 52 428 800 bytes). The server's byte count is not implemented and not decided.*
- **M14** arrays keep their order; order is musical only where the specification says so. *Specification.*
- **M15** tuplets with `actual === normal` are invalid; grace rests stay valid. *Validator (invariant 19).*
- **M16** confirmed: strict schemas; a `schemaVersion` bump for every format change after v1 is declared stable; `migrate()` as the only loading path; integer versions; chord diagrams and styling outside v1; colour-token rules; mute and solo may both be on.
- **Versioning:** no `schemaVersion` bump. MHD v1 is pre-stability (A24): no saved document exists, and MUSIC_ENGINE.md §3.4 allows v1 to change without a bump until the declaration.
- **Test input adjusted (owner approval 2026-12-12):** the engine's `synthetic-transposing` input spelled MIDI 60 as D to exercise the Render Score's spelling fallback; that note now has no spelling. Its committed Render golden loses only that warning diagnostic (the Render Score is unchanged).
- **Implementation of M1, M2, M10, M13 (WP2, branch `phase1/mhd-canonical-writer-reader`; merged, PR #74):** `serializeDocument` and `parseDocument` in `music-model` (MUSIC_ENGINE.md §3.4b). Choices made within the approved contract, for the owner's review: extension keys are sorted by UTF-16 code units (JavaScript's default, as RFC 8785); strings and numbers are written as `JSON.stringify` writes them (−0 as `0`); "50 MB" is 50 × 10⁶ bytes (the stricter reading; API.md gives no byte count); the reader ignores one leading BOM (the writer never writes one); duplicate member names follow `JSON.parse` (the last wins); a file is routed to the reader when its content is a JSON object (name and media type unused). `migrate()` stays the only loading path. MHD v1 is still **not** declared stable.
- **Implementation of M1, M10, M11 in Studio (WP3, branch `phase1/studio-mhd-integration`; merged, PR #75):** `/studio/local` opens MusicHub files by content through the existing file input and drop zone (every id kept), *Download MusicHub file* writes the open document through `serializeDocument` (`<title>.mhd.json`, `application/json`), and *Save as copy* downloads `copyDocumentWithNewId` (new in `music-model`: a new UUIDv7 document id, element ids kept) without changing the open document (MUSIC_ENGINE.md §3.4b *Studio*). Choices for the owner's review: element ids are kept in a copy (M10 allows it; they are unique per document); a file that cannot be opened keeps an open score and its session state, for every format (owner decision 2026-12-13; before, a file the importer refused ended it); a failed player load of a valid document restores the previous score and its session by reloading it (owner decision 2026-12-15; transactional replacement in `apps/web`, no engine change); a file above 50 MB that starts like JSON is refused before it is read; the file input keeps no `accept` filter (DESIGN_SYSTEM.md §6). Nothing is saved; MHD v1 is not declared stable.
- **Studio replacement concurrency (branch `phase1/studio-replacement-race`; merged, PR #76; D-1 of the 2026-12-15 readiness audit):** latest request wins, with one committed fallback (MUSIC_ENGINE.md §3.4b *Concurrency*); no MHD format, schema or decision change.

## Amendment 23 (2026-12-16): MHD v1 stability-readiness decisions (S-1–S-6)

The original decision, Amendments 1–22 and A1–A56 are unchanged except where A57 tightens the
reader and validator. On 2026-12-16 the owner decided the six questions of the MHD v1 stability
readiness audit (`docs/audits/2026-12-16-mhd-v1-stability-readiness.md` §9). This amendment does
**not** declare MHD v1 stable.

### A57. MHD v1 file rules completed (approved)

- **S-1** duplicate JSON member names are refused: a name repeated in one object, at any depth and
  however it is escaped, makes `parseDocument` refuse the file (`duplicate-member`). Implemented as a
  one-pass structure scan before `JSON.parse` (`packages/music-model/src/file/structure.ts`); the
  writer never writes duplicates.
- **S-2** the size limit is **50 000 000 bytes** of UTF-8 (decimal megabytes; not 50 MiB =
  52 428 800) for the client and the server (API.md, DATABASE.md). `MHD_MAX_FILE_BYTES` unchanged.
- **S-3** the A56 implementation choices are confirmed: extension keys sorted by UTF-16 code units;
  numbers and strings as `JSON.stringify` writes them (−0 as `0`); one leading BOM ignored on
  reading and never written; element ids kept in a copy; content decides the reader.
- **S-4** the stability declaration is deferred to a separate owner decision. Production saving stays
  unavailable (A24), and `/studio/local` must not be linked or deployed before the declaration.
- **S-5** extension numbers that are integers outside ±(2^53 − 1) are refused (invariant 21,
  `extension-number-unsafe`), not rounded.
- **S-6** the maximum nesting depth is 512, counted as PHP's `json_decode` counts its `depth`: at
  most 511 arrays and objects inside each other, the root object included, so every accepted
  document decodes with `json_decode`'s default depth. The reader refuses deeper text before
  parsing (`too-deep`); `validateDocument` refuses a deeper document before the schema runs
  (invariant 22, `nesting-too-deep`).
- **Versioning:** no `schemaVersion` bump. MHD v1 is pre-stability (A24) and no user document has
  been saved; the rules only refuse files that the earlier reader accepted ambiguously or lossily.
- **Implementation status:** branch `phase1/mhd-v1-format-decisions`; merged, PR #77 (MUSIC_ENGINE.md
  §3.3 invariants 21–22, §3.4b). The canonical form, the schema, the JSON Schema and every golden are
  unchanged; one seeded test input (`1e21` in generated extension data) was replaced because it is
  no longer valid MHD.

## Amendment 24 (2026-12-17): Phase 1 closure decisions

The original decision, Amendments 1–23 and A1–A57 are unchanged except where A58 settles A6, A10
and the Phase 1 verification questions. On 2026-12-17 the owner decided the questions of the Phase
1 closure decision package (`docs/audits/2026-12-16-phase1-closure-decision-package.md` §12). This
amendment does **not** declare MHD v1 stable or Phase 1 complete.

### A58. Phase 1 closure decisions (approved)

- **A10 / D1:** the A29 exception is accepted. The timeline-parity criterion (E3, "Timeline parity
  tests (S5) pass") is closed with that exception: documents with a repeat end after an earlier
  repeat end and no own repeat start play in alphaTab's order with the playback warning, while the
  timeline, NoteEvents and the MIDI export follow MHD invariant 7 (A37). MHD semantics, the Render
  Score and the Playback Score are unchanged. **A10 moves to Phase 3** (with the editor's
  RenderScheduler and timeline work, where cursor and audio can be kept in sync without a synthetic
  repeat sign).
- **E1 fixtures:** the E1 list is the 14 legally usable MusicXML import fixtures
  (`packages/music-engine/fixtures/import/musicxml/`, mx01–mx14) and the 4 MHD v1 fixtures
  (`packages/music-model/fixtures/v1/`). Browser coverage for the 13 MusicXML fixtures that had none
  is added (`apps/web/e2e/studio-local-import-fixtures.spec.ts`, all 14 opened, rendered and played
  in Playwright Chromium, Firefox and WebKit), together with the 4 MHD fixtures. That coverage found
  **defect D-2**: `notation-semantics.mhd.json` is not drawn in any browser engine (alphaTab 1.9.0's
  render worker throws on a slur whose end it links before its start), while the Studio reports it
  ready (**D-3**); both are open, the test is marked as an expected failure, and the fix needs an
  owner decision because it changes the Render Score behaviour of A21's cross-staff and cross-voice
  slurs (closure decision package §15). The external runs in Google Chrome, a Firefox release and
  Safari remain an E1 gate. *Update (2026-12-17): both fixed without changing A21 — the owner's task
  excluded removing slurs and authorised a minimal alphaTab patch: ADR-0009 (note links independent
  of traversal order) for D-2, render readiness and render-error propagation for D-3 (MUSIC_ENGINE.md
  §5 *Render readiness*); the expected-failure marker is removed (closure decision package §16). A46
  is unchanged.*
- **OQ2 / E2a:** if Guitar Pro 7/8 cannot be accessed, MuseScore 4.7.8 plus the internal alphaTab
  round trip are accepted as **supporting** Phase 1 evidence. MusicHub makes **no Guitar Pro
  compatibility claim** (PROJECT_SPEC.md §2.1's GP7/GP8 target stays a target). Direct Guitar Pro
  verification moves to **Phase 7**. No Guitar Pro access is recorded in this repository, so the
  fallback applies until a check is recorded.
- **E2b:** the two existing MIDI readers (Apple AudioToolbox, exact; MuseScore 4.7.8, application
  import; both re-run on the current fixtures 2026-12-16) are sufficient for Phase 1. A DAW import is
  optional.
- **Dark-theme attribution:** the requirement means the app's dark theme with the light notation
  paper of T4 (no runtime `applyTheme`). The check is added to `apps/web/e2e/attribution.spec.ts`
  (dark theme set before the score opens; the mark drawn, unclipped, uncovered, staff-line token,
  ≥ 3:1 on the paper; screenshot attached).
- **A6 rimshot on GM 40:** the current behaviour is kept: GM 40 is played, rendered and exported;
  the rim-shot notation mark is lost and reported (`unsupported`/warning, `note.drumTechnique`);
  re-import gives a plain 40. No mapping to articulation 91 (it would change the instrument).
- **MHD v1:** not declared stable; a separate owner decision (S-4).
- **Phase 1:** not complete until every mandatory automated, external, legal and owner-decision gate
  is satisfied (closure decision package §11, as amended here).
