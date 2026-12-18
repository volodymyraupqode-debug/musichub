# MusicHub — Roadmap

> Status: Draft v0.2 (audited 2026‑11‑21) — awaiting approval. The order follows the required strategy: **web first → music engine before advanced editing → editor before community → mobile after web → AI after initial release.** Durations are rough estimates for a small team (1–2 developers + AI agents). They will be re-estimated after Phase 0. Sprints are 2 weeks.
>
> **Changelog v0.2.108:** Phase 1 release gate reconciliation and owner decision package (2026-12-19, `docs/audits/2026-12-19-phase1-owner-decision-package.md`; branch `phase1/release-gate-reconciliation`, not merged; baseline `4c4ef0d`): one current status per gate (CI green on `4c4ef0d`, to be re-checked on the closing commit, Google Chrome and Safari pending a person's run, Firefox blocked, listening pending, legal review pending, MHD v1 and the declaration owner decisions, Guitar Pro deferred), open findings (F-2 status line, no favicon; non-blocking), owner decisions D-1 to D-5 and the completion criteria. No gate promoted; MHD v1 not declared stable; Phase 1 not complete.
>
> **Changelog v0.2.107:** Phase 1 release-candidate validation package (2026-12-17, `docs/audits/2026-12-17-phase1-release-candidate-validation.md` and `docs/audits/2026-12-17-phase1-rc/`; branch `phase1/rc-validation-package`, not merged; documentation only): RC = `main` `94fd7bc` (PR #78 merged); one authoritative gate table (Google Chrome, Firefox release, Safari, listening, legal review, MHD v1 decision, CI, declaration), real-browser and audio-output checklists, an alphaTab legal-review package (finding: the minified production chunk carries no alphaTab licence header — a question for the review, no change made) and an MHD v1 decision packet; stale statuses corrected. No verification performed; MHD v1 not declared stable; Phase 1 not complete.

> **Changelog v0.2.106:** Final adversarial review of `phase1/closure-decisions` (2026-12-17; closure decision package §17): render gate for exact worker-error ownership and zero-width containers, controller not ready while a load is pending, A46 guard tightened, *Try again* focus, ADR-0009 and notice wording without legal conclusions. Not merged; MHD v1 not declared stable; Phase 1 not complete.
>
> **Changelog v0.2.105:** Browser render reliability (2026-12-17; branch `phase1/closure-decisions`, not merged): **D-2 fixed** by MusicHub's one approved alphaTab modification (ADR-0009: a published pnpm patch so that note links are made independently of traversal order; A21 and A46 unchanged) and **D-3 fixed** (a load is ready only when drawn and the player is ready; render-worker errors fail the load; Studio restore/hide and *Try again*). All 18 E1 fixtures pass in Playwright Chromium, Firefox and WebKit; the external E1 runs remain. MHD v1 not declared stable; Phase 1 not complete.
>
> **Changelog v0.2.104:** Phase 1 closure decisions (owner, 2026-12-17; ADR-0002 Amendment 24, A58; branch `phase1/closure-decisions`, not merged): E3 closed with the A29 exception and A10 moved to Phase 3; E1 fixtures = 14 MusicXML + 4 MHD, all 14 MusicXML now in Playwright; E2a: MuseScore plus the internal round trip as supporting evidence, no Guitar Pro claim, direct Guitar Pro check moved to Phase 7; E2b confirmed; the dark-theme attribution check added (app dark theme, light paper); A6 kept. The transport test flakes fixed (tests only). MHD v1 not declared stable; Phase 1 not complete.
>
> **Changelog v0.2.103:** Phase 1 final exit audit (`docs/audits/2026-12-16-phase1-final-exit-audit.md`; branch `phase1/final-exit-audit`, not merged; baseline `d494b16`): Phase 1 **not complete** — the implementation is complete apart from the A10/D1 owner decision; open: real-browser runs (Google Chrome, Firefox release, Safari), a listening check, the dark-theme attribution check, and eight owner decisions (including MHD v1 stability, kept separate). Stale merge statuses in MUSIC_ENGINE.md, DESIGN_SYSTEM.md, ADR-0002 and AGENTS.md corrected. No code change.
>
> **Changelog v0.2.102:** Phase 1: MHD v1 file rules completed by owner decisions S-1–S-6 of 2026-12-16 (ADR-0002 A57; branch `phase1/mhd-v1-format-decisions`, not merged): duplicate member names refused, extension integers outside ±(2^53 − 1) refused, nesting depth at most 512 (as PHP counts it), the server's limit 50 000 000 bytes, the A56 choices confirmed. The stability declaration is deferred to a separate decision (S-4); MHD v1 is **not** declared stable.
>
> **Changelog v0.2.101:** Phase 1: MHD v1 stability readiness (`docs/audits/2026-12-16-mhd-v1-stability-readiness.md`; branch `phase1/mhd-v1-stability-readiness`, not merged): a verification matrix of the MHD v1 contract with evidence, the duplicate-member options (last-wins vs rejection; recommendation: reject, not decided) with a JS/PHP probe and a rejection prototype, the exact size limit (50 000 000 bytes, not 50 MiB) written into MUSIC_ENGINE.md, API.md and DATABASE.md, and two new open questions (extension integers outside ±(2^53 − 1) change silently; no maximum nesting depth). Characterization tests only; no format change. MHD v1 is **not** declared stable.
>
> **Changelog v0.2.100:** Phase 1: Studio replacement concurrency (branch `phase1/studio-replacement-race`, not merged; MUSIC_ENGINE.md §3.4b *Concurrency*): fixes D-1 of the 2026-12-15 final readiness audit (a file opened during a replacement no longer drops the rollback or leaves a stale score on screen; latest request wins with one committed fallback); Studio test hooks compiled out of production builds (checked in CI); a template composition's MHD download and reopen covered in Playwright Chromium, Firefox and WebKit. No external validation; Phase 1 is not complete.
>
> **Changelog v0.2.99:** Phase 1: Studio MHD integration (branch `phase1/studio-mhd-integration`, not merged; MUSIC_ENGINE.md §3.4b *Studio*; owner decisions M1, M10, M11, M13): `/studio/local` opens `.mhd.json`, `.mhd` and `.json` MusicHub files by content through the file input and drop zone (every id kept; a file of any format that cannot be opened keeps an open score and its session state; a failed player load restores the previous score and its session; above 50 MB refused before reading), *Download MusicHub file* (the open document, canonical, ids kept) and *Save as copy* (`copyDocumentWithNewId`: a new document id, the open score unchanged). The canonical writer and reader are merged (PR #74). Nothing is saved; MHD v1 is **not** declared stable; Phase 1 is not complete.
>
> **Changelog v0.2.98:** Phase 1: MHD canonical writer and reader (branch `phase1/mhd-canonical-writer-reader`, not merged; MUSIC_ENGINE.md §3.4b; owner decisions M1, M2, M10, M13, M16): `serializeDocument` and `parseDocument` in `music-model` (validated document only, canonical key order, sorted extension keys, compact with a final newline, no BOM; strict UTF-8, 50 MB limit before decoding, `migrate()` as the only loading path, ids and extensions kept), round-trip and determinism tests and canonical goldens of the fixtures. The format hardening is merged (PR #73). The Studio MHD download and open (WP3) are not implemented; MHD v1 is **not** declared stable; Phase 1 is not complete.
>
> **Changelog v0.2.97:** Phase 1: MHD v1 format hardening (branch `phase1/mhd-v1-format-hardening`, not merged; owner decisions M1–M16 of 2026-12-12 with three modifications, ADR-0002 Amendment 22): new validation rules (spelling matches pitch, sounding pitch 0–127, percussion staves without strings or transposition, tablature only on stringed or percussion staves, no ending bar that opens the next repeat, no degenerate tuplets, well-formed and non-blank text, reserved `musichub.` extensions) and the approved file contract recorded (MUSIC_ENGINE.md §3.4b). The canonical writer, reader and Studio MHD export are not implemented; MHD v1 is **not** declared stable.
>
> **Changelog v0.2.96:** Phase 1: MHD v1 finalization audit (`docs/audits/2026-12-12-mhd-v1-finalization-audit.md`; branch `phase1/mhd-v1-finalization-audit`, not merged): current guarantees, a decision register M1–M16 for the owner (file extension, canonical serialization, text rules, spelling vs pitch, carry-forward of triplet feel and clef, instrument/staff consistency, the unplayable repeat structure, engine-defined defaults, identity on open, …) and a three-PR plan for the MHD export (format tightening; canonical writer and reader with the stability declaration; Studio download and open). No schema or behaviour change; MHD v1 is **not** declared stable and MHD export is not implemented.
>
> **Changelog v0.2.95:** Phase 1: composition templates (branch `phase1/composition-templates`, not merged; MUSIC_ENGINE.md §3.4a): 16 templates (blank, guitars incl. drop D and seven-string, basses, drums, four band line-ups, piano, voice and guitar, string quartet) and `createDocumentFromTemplate` in `music-model` (validated MHD, rests only, deterministic with injected ids); `/studio/local` *New composition…* opens the document through the Studio's load path. Not saved (MHD v1 not stable, A24). Evidence: Node tests and Playwright Chromium, Firefox and WebKit. MHD export and the external checks remain; Phase 1 is not complete.
>
> **Changelog v0.2.94:** Phase 1: alphaTex export (branch `phase1/alphatex-export`, not merged; MUSIC_ENGINE.md §4.6): `exportAlphaTex` writes the Render Score with alphaTab 1.9.0's alphaTex writer and refuses any text alphaTab's own reader would read as a different score (field-by-field verification); endings above 8, a natural harmonic at another fret than the note's and drum keys without a built-in kit piece are refused; left-hand finger 0, spelling and slurs between voices or staves are reported. `/studio/local` offers a *Download alphaTex file* (`.atex`). Evidence: Node tests and Playwright Chromium, Firefox and WebKit; no other alphaTex reader. MHD export, templates and the external checks remain; Phase 1 is not complete.
>
> **Changelog v0.2.93:** Phase 1: the Studio view mode in `/studio/local` (branch `phase1/studio-view-mode`, not merged; MUSIC_ENGINE.md §5 *Studio view mode*, DESIGN_SYSTEM.md §6): open by file or drop, track panel (names and instruments, visibility, display order by buttons and drag and drop, selection, mute/solo/volume on the playback channels), layout (page/horizontal) and zoom, position, duration, seek, Back to start and bar navigation from the timeline, speed, master volume, metronome, one-bar count-in and an A-B loop through the PlaybackController (additive APIs; lazy Playback MIDI unchanged). Evidence: Node tests, offline-synth tests, Playwright Chromium, Firefox and WebKit (`studio-view-mode.spec.ts`); nothing listened to. alphaTex and MHD export, templates and the external checks remain; Phase 1 is not complete.
>
> **Changelog v0.2.92:** Phase 1 exit audit (`docs/audits/2026-12-11-phase1-exit-audit.md`; branch `phase1/exit-audit`, not merged): recommendation **NOT READY — implementation blockers remain** (view-mode deliverables, alphaTex and MHD export, templates; external browser, Guitar Pro and listening checks; the A10/D1 owner decision). Exit status table: Playwright Firefox CI-verified; MIDI export met as written by two independent readers, pending owner confirmation. Out-of-date present-tense statements in the Phase 1 status paragraph marked as history. Exit criteria unchanged; no scope moved.
>
> **Changelog v0.2.91:** Phase 1 status: S3 browser benchmark of **document load to first painted frame** on `/studio/local` (branch `phase1/s3-load-paint-benchmark`, not merged; S3 audit §16): a generation-correlated probe with a two-animation-frame presentation boundary, additive render progress in music-engine, an always-on validity spec and a gated benchmark in Playwright Chromium, Firefox and WebKit. 300 × 8 warm median ≈ 440–520 ms (Chromium, WebKit), ≈ 1.2 s (Firefox). This is not A9: the edit-to-painted-frame measurement waits for `editor-core` and the RenderScheduler (Phase 3); **S3/A9 stays open**.
>
> **Changelog v0.2.90:** Phase 1 status: S3 O4 implemented in the PlaybackController on `phase1/lazy-playback-midi`, not merged: ADR-0008 **Accepted** (owner decision 2026-12-10: a Playback MIDI failure fails that Play only and is retried by the next Play; the other lifecycle points keep the existing behaviour). A load no longer builds the Playback MIDI (the player gets the silenced Render MIDI); the first Play builds it through alphaTab's `loadMidiForScore()`. Node, integrated controller (audit §15): 300 × 8 `load()` ≈ 640 → 365 ms median; the first Play after a load ≈ 315 ms (Playback MIDI, pedal and alphaTab's Render MIDI again); later Plays unchanged; 600 bars ≈ 1360 → 750 ms. Browser: Playwright runs only, no A9 measurement. S3/A9 not met.
>
> **Changelog v0.2.89:** Phase 1 status: S3 O4 (lazy Playback MIDI) investigated on `phase1/lazy-playback-midi`, not merged: ADR-0008 **Proposed** (six PlaybackController contract points need owner decisions; nothing wired), the lifecycle core `lazy-slot.ts` with deterministic tests, and measurements (300 × 8, Node: load ≈ 520 → 340 ms without the Playback MIDI, first Play + ≈ 190 ms). The O2 change is merged (PR #66). S3/A9 not met.
>
> **Changelog v0.2.88:** Phase 1 status: one validation per PlaybackController load (S3 audit O2) implemented locally on `phase1/load-validation-score`, not merged: 3 → 1 `validateDocument` per load (2 when the channel plan leaves tracks out), outputs equal to the previous path on 83 documents; O3 investigated, no Score build removable safely (two remain). 300 × 8 in Node: conversion ≈ 419 → 250 ms, conversion to loaded synth ≈ 781 → 622 ms (same-process A/B). The pedal fix is merged (PR #65). Document-loading latency only; S3/A9 not met.
>
> **Changelog v0.2.87:** Phase 1 status: the sustain-pedal step of the `midiLoad` hook fixed locally on `phase1/pedal-scalability` (from the unmerged audit branch, not merged): a linear `applyPedal` with unchanged placement (5000 random cases and 88 documents equal to the previous code), no spread of event arrays, so scores above ≈ 121 k MIDI events load again (Node; Playwright Chromium regression); 300 × 8 single-note edit to `load()` resolved ≈ 0.69 s median in Node (was ≈ 3.1 s). S3/A9 not met; no other audit candidate implemented.
>
> **Changelog v0.2.86:** Phase 1 status: S3 edit-loop latency audit on `phase1/s3-latency-audit`, not merged (`docs/audits/2026-12-10-s3-edit-loop-latency.md`): Node stage timings of today's load path per single-note edit (2 sessions, ≥ 100 edits on `performanceDocument(300)`), no browser or A9 measurement. Findings: the sustain-pedal step of the `midiLoad` hook (`applyPedal`, quadratic) is ≈ 83 % of ≈ 3.1 s per edit on 300 × 8; the same function fails closed above ≈ 121 k MIDI events (call-stack overflow), so larger scores cannot be played; `validateDocument` runs three times per load. No production code changed; S3 stays not met (A9, A16); fixes and fallbacks await owner decisions. The S5 parity audit is merged (PR #64).
>
> **Changelog v0.2.85:** Phase 1 status: S5 timeline parity audit on `phase1/s5-timeline-parity`, not merged: a parity harness against the MIDI the player loads, 46 scenarios and 29 inputs, every difference documented; no new defect. *Exit status* row "Timeline parity tests (S5) pass" updated; still partial (A10 deferred, one refused structure). The end-of-score fix is merged (PR #63).
>
> **Changelog v0.2.84:** Phase 1 status: the silent tail after a final pickup fixed locally on `phase1/final-pickup-silent-tail-fix`, not merged (MUSIC_ENGINE.md §3.5 *End of the score*): a tempo change or pedal marking positioned past the real end of a pickup played last no longer lengthens playback or the exported MIDI. The grace-note timing fix is merged (PR #62). No exit criterion met.
>
> **Changelog v0.2.83:** Phase 1 status: grace-note timing fixed locally on `phase1/grace-note-timeline-fix`, not merged: the timeline takes a grace's playback length from its group size as alphaTab does (one leading 16th grace: lead-in 120, not 60), so the timeline, NoteEvents, playback and the MIDI export share one origin; the MIDI export's temporary compensation is removed. No exit criterion met.
>
> **Changelog v0.2.82:** Phase 1 status: the MIDI export contract approved by the owner (2026-12-09, ADR-0002 Amendment 21, A50–A55) with the playback velocity and a failing export on channel exhaustion; still local on `phase1/midi-export`, not merged. No exit criterion met.
>
> **Changelog v0.2.81:** Phase 1 status: MIDI export implemented locally on `phase1/midi-export`, not merged (`exportMidi`, MUSIC_ENGINE.md §4.5; contract proposed in ADR-0002 Amendment 21, A50–A55, awaiting owner review); *Exit status* row "MIDI export opens in third-party apps" moves from "not implemented" to "not verified" (independent AudioToolbox and MuseScore reads, no DAW). No exit criterion met.
>
> **Changelog v0.2.80:** Phase 1 status: GP7 export gap audit on `phase1/gp7-export-gaps` (not merged): every known export loss classified (MusicHub defect, alphaTab limitation, GP7 format limitation, owner decision, needs Guitar Pro); no open MusicHub defect, so the exporter is unchanged; guard tests pin the alphaTab 1.9.0 behaviour behind the losses. PRs #57, #58 and #59 recorded as merged in the status text. No exit criterion met.
>
> **Changelog v0.2.79:** Phase 1 status: GP7 export hardening on `phase1/gp7-compat-hardening` (not merged): collision-free input numbers for custom drum-kit pieces and no ottava on percussion staves in the GP7 file, after the MuseScore check. No exit criterion met.
>
> **Changelog v0.2.78:** Phase 1 *Exit status*, GP7: an independent-reader check with MuseScore 4.7.8 (all 13 GP7 fixtures open; MuseScore's reading limits and two confirmed export defects recorded in the GP7 fixture README). Guitar Pro still unchecked; no exit criterion met.
>
> **Changelog v0.2.77:** Phase 1 status: GP7 compatibility hardening implemented locally on `phase1/gp7-compat-hardening`, not merged (GPIF staff transposition on import, mute and solo reported on export, a false import warning removed, the GP7 compatibility matrix, the rimshot-on-GM-40 and MIDI-export decision briefs). No exit criterion met.
>
> **Changelog v0.2.76:** Phase 1 status: playback readiness and audio failure handling implemented locally on `phase1/playback-readiness`, not merged (MUSIC_ENGINE.md §5 *Audio start*). No exit criterion met.
>
> **Changelog v0.2.75:** Phase 1 *Exit status*, Firefox: the first CI run failed 3 Firefox playback tests (no audio output on the Linux runner); fixed with a PulseAudio null sink in the CI e2e job, validated locally in the official Playwright Linux image; still not CI-verified. No exit criterion met.
>
> **Changelog v0.2.74:** Phase 1 *Exit status*: Firefox is a permanent Playwright project and installed in the CI e2e job; the table separates CI-verified from local-only browser evidence. Firefox is local-only until the workflow runs on GitHub Actions. No exit criterion met.
>
> **Changelog v0.2.73:** Phase 1 *Exit status*: Firefox row updated with the first local runs of Playwright's Firefox 159.0 (revision 1572; full suite 60/60 twice) and the scroll-handler fix they led to; not in CI. No exit criterion met.
>
> **Changelog v0.2.72:** Phase 1 status: the GP7 export merged (PR #55) and the left-hand fingering numbering merged (PR #56, ADR-0002 A49, with the UI typecheck build-order fix). Phase 1 compatibility hardening implemented locally on `phase1/compat-hardening`, not merged: a GP7 export → re-import round trip on every input, a GP7 export warning for a staff whose transposition differs from the track's first staff, the ported S5 order scenarios with note-on parity, a percussion cross-path test (rimshot on GM 40 unchanged, still open), a public-declaration check and GP7 browser tests. New §Phase 1 *Exit status* table. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.71:** Phase 1 status: the `/studio/local` accessibility pass merged (PR #54); the GP7 export (owner decisions D1–D8, ADR-0002 Amendment 19, A44–A48: `exportGp7`, export channels, tracks without strings and slurs left out, ending 32 fails, `/studio/local` download, fixtures with a manual Guitar Pro checklist) implemented locally on `phase1/gp7-export`, not merged. The exit criterion "GP7 and MIDI exports open in third-party apps" is **not met**: no exported file has been opened in Guitar Pro or another application. Phase 1 not complete.
>
> **Changelog v0.2.70:** Phase 1 status: the first `packages/ui` consumer (PR #50), the CSS cascade layers (PR #51), the UI audit (PR #52) and the Alert (PR #53) merged; the `/studio/local` accessibility and interaction pass implemented locally on `phase1/studio-local-accessibility`, not merged. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.69:** Phase 1 status: `packages/ui` foundation merged (PR #49); its first consumer (`/studio/local`'s Play, Pause and Stop as the shared Button, `apps/web` importing the compiled `@musichub/ui/styles.css`) implemented locally on `phase1/web-ui-first-consumer`, not merged; no other screen migrated. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.68:** Phase 1 status: notation colours merged (PR #48); `packages/ui` foundation (Button, Storybook; owner decisions U1–U8) implemented locally on `phase1/ui-foundation`, not merged. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.67:** Phase 1 status: web token integration merged (PR #47); alphaTab notation colours at creation (owner decisions Q1–Q4) implemented locally on `phase1/music-engine-apply-theme`, not merged. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.66:** Phase 1 status: `packages/design-tokens` merged (PR #46); web token integration implemented locally on `phase1/web-design-token-integration`, not merged; light theme by default (owner decision 2026-12-03). No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.65:** Phase 1 status: `packages/design-tokens` implemented locally on `phase1/design-tokens-package`, not merged; no consumer yet. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.64:** Phase 1 status: `/legal/notices`, the licence assets and the attribution check merged (PR #44); design-token owner decisions T1–T5 approved (DESIGN_SYSTEM.md v0.2.2), token package not implemented. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.63:** Phase 1 status: `/legal/notices` and the geometric alphaTab attribution check (owner decisions N1–N3, 2026-12-03; ADR-0004 Addendum 5) implemented locally on `phase1/legal-notices-attribution`, not merged; the canonical Apache License 2.0 text (Apache Software Foundation) is vendored for the SoundFont notice; the dark-theme attribution run is open. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.62:** Phase 1 status: the alphaTab browser integration (owner decisions O1–O6, 2026-12-03; ADR-0004 Addendum 4) implemented locally on `phase1/web-alphatab-integration`, not merged: public `createBrowserPlayback`, music-engine's asset copy into `/alphatab/1.9.0/`, `generateDocumentId` (UUIDv7) in music-model, the unlinked `/studio/local` route. Playwright Chromium and WebKit only; no exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.61:** Phase 1 status: NoteEvent contract recorded (ADR-0002 A42–A43) and implemented locally on `phase1/note-events` (`NoteEvent` in music-model, `buildNoteEvents` in music-engine). No exit criterion met; S5 parity not claimed; Phase 1 not complete.
>
> **Changelog v0.2.60:** Phase 1 status: the timeline PR merged (PR #39, `4f3834f`; playback order, tempo map, tick ↔ ms, `durationMs`). The NoteEvent contract (MUSIC_ENGINE.md §3.5) is recorded (owner decisions 2026-12-02, ADR-0002 A42–A43). No exit criterion met; S5 parity not claimed; Phase 1 not complete.
>
> **Changelog v0.2.59:** Phase 1 status: the timeline includes alphaTab's MIDI lead-in for a leading before-beat grace (owner decision; implemented locally on `phase1/timeline-playback-order`). Open: an ending bar that opens the next repeat. No exit criterion met; S5 parity not claimed; Phase 1 not complete.
>
> **Changelog v0.2.58:** Phase 1 status: A40 revised (owner decision: match alphaTab 1.9.0's tick calculations exactly; implemented locally on `phase1/timeline-playback-order`); new open finding: alphaTab's tick shift for a leading before-beat grace. No exit criterion met; S5 parity not claimed; Phase 1 not complete.
>
> **Changelog v0.2.57:** Phase 1 status: the timeline (playback order, tempo map, tick ↔ ms, `durationMs`; ADR-0002 A36–A41) implemented locally on `phase1/timeline-playback-order`, not merged; open: A40 vs alphaTab's tick behaviour and an ending bar that opens the next repeat. No exit criterion met; S5 parity not claimed; Phase 1 not complete.
>
> **Changelog v0.2.56:** Phase 1 status: DerivedMeta merged (PR #38, `977bc86`). Timeline owner decisions recorded (ADR-0002 A36–A41: ending-group pass rule, MHD playback order authoritative while A10 is deferred, ending bars after a repeat end, repeat end after an ending group, integer tick truncation, no fermata hold). No exit criterion met; S5 parity not claimed; Phase 1 not complete.
>
> **Changelog v0.2.55:** Phase 1 status: the PlaybackController PR merged (PR #37, `1c0c74e`). Owner decisions A33–A35 recorded (pickup-bar length, tempo across repeats and jumps, DerivedMeta fields and formats); `deriveMeta` without `durationMs` implemented locally on `phase1/tempo-map-derived-meta`, not merged. The tempo map and `durationMs` wait for the timeline. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.54:** Phase 1 status: the PlaybackController decisions recorded (ADR-0002 A30–A32) and the controller implemented locally on `phase1/playback-controller` (load through an injected renderer, transport, clock, mute/solo/volume by MHD track id), not merged. Node and offline-synth evidence only. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.53:** Phase 1 status: the PlaybackClock PR merged (PR #36, `91242cb`). PlaybackController work started on `phase1/playback-controller`: only the internal clock driver is implemented (local, not merged); the controller is blocked on three owner decisions (load and render ownership, settings across loads, conflicting document mute/solo on a shared channel). No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.52:** Phase 1 status: the `PlaybackClock` contract (`music-model`) and the internal audio-anchored clock (`music-engine`, ADR-0004 Addendum 2) are implemented locally on branch `phase1/playback-clock`, not merged; tick interpolation by a caller-supplied effective rate (owner decision Option B, ADR-0004 Addendum 3). Node evidence only: no browser, real player or audio timing verified. No `PlaybackController`; no exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.51:** Phase 1 status: PR 4c merged (PR #35, merge commit `4aa0572`), with its follow-up tests and documentation. Its evidence is unchanged: Node only; the owner's listening check (A18) and a browser run are outstanding; A10 stays deferred (A29); A1 and A5 are not complete. No exit criterion met; Phase 1 not complete.
>
> **Changelog v0.2.50:** Phase 1 status: PR 4c (internal Playback Score, channel allocation, Playback brush default, whole-keyboard-track sustain pedal by note-off extension, `midiLoad` hook; ADR-0002 A28) implemented locally, not merged; A10 deferred (A29) with a repeat-order warning. Node evidence only; the owner's listening check (A18) is outstanding. No exit criterion met; A1 not complete.
>
> **Changelog v0.2.49:** Phase 1 status: PR 4c (Playback Score) authorised with owner decisions P1–P6 (ADR-0002 A28); A10 (implicit repeat start) deferred (A29) because it conflicts with the Render Score's cursor lookup. Not implemented yet. No exit criterion or other decision changed.
>
> **Changelog v0.2.48:** Owner decision D1 (2026-12-01): a natural harmonic without `harmonic.fret` uses the note's fret (explicit fret wins; with neither, no value is invented and the loss is reported). Implemented locally on branch `phase1/d1-natural-harmonic` after the oracle was merged (PR #33), not reviewed or merged; the oracle now agrees with the Render Score on all 28 inputs. A1 not complete. No exit criterion or other decision changed.
>
> **Changelog v0.2.47:** Phase 1 status: PR 4b merged (PR #32). The A1 Strategy B regression oracle is implemented locally as a test-only change, not merged: an independent alphaTex generator compared with the Render Score on the complete serialized model for all 28 inputs; one open discrepancy (D1, natural harmonic without a fret) reported for an owner decision. A1 is not complete (Playback Score comparison, export and MIDI checks remain). No exit criterion or other decision changed.
>
> **Changelog v0.2.46:** PR 4b review correction (local, not merged): a document with an alternate ending above 32 fails closed in `toAlphaTab` (no Render Score, error diagnostic per bar); endings 1–32 unchanged (ADR-0002 A27, MUSIC_ENGINE.md §4.1b). No exit criterion or other decision changed.
>
> **Changelog v0.2.45:** Phase 1 status: PR 4b (internal `toAlphaTab` Render Score adapter, ADR-0002 A27, MUSIC_ENGINE.md §4.1b) implemented locally, not merged. No Playback Score, channel allocation, implicit repeat start or `midiLoad` hook (PR 4c); Strategy B oracle still outstanding (A1 not complete). MHD v1 not declared stable. No exit criterion or other decision changed.
>
> **Changelog v0.2.44:** Phase 1 status: PR 4a merged (PR #31). PR 4b (internal `toAlphaTab` Render Score adapter) authorised with owner decisions ADR-0002 Amendment 13 (A27): Render Score in PR 4b, Playback Score and playback requirements in PR 4c; Strategy B oracle deferred to a separate test-only PR (A1 not complete until it exists); endings 9–32 `render-limited` if not displayable, 33+ reported as unsupported for rendering, never truncated. MHD v1 not declared stable. No exit criterion or other decision changed.
>
> **Changelog v0.2.43:** PR 4a review corrections (local, not merged): K3 percussion clarification (only pitched staves decide the concert key; percussion-only documents use C major with an `info` diagnostic) and the percussion severity audit (ADR-0002 A26). No exit criterion or other decision changed.
>
> **Changelog v0.2.42:** Phase 1 status: PR 4a (production `fromAlphaTab` importer) authorised and implemented locally, not merged; owner confirmations B1, B2 and the K3 modulo-12 rule recorded (ADR-0002 A26). MHD v1 not declared stable. No exit criterion or other decision changed.
>
> **Changelog v0.2.41:** Phase 1 status: PR 3b merged (PR #30). PR 4a (production `fromAlphaTab` importer) decisions K1–K13 recorded (ADR-0002 Amendment 12, A26); not implemented, implementation not yet authorised. MHD v1 not declared stable. No exit criterion or other decision changed.
>
> **Changelog v0.2.40:** Phase 1 status: PR 3a merged (PR #29); PR 3b (MHD migration framework, ADR-0002 Amendment 11) implemented locally, not merged. MHD v1 not declared stable; production saving stays unavailable. No exit criterion or other decision changed.
>
> **Changelog v0.2.39:** Phase 1 status: PR 2 and the S5 fixture adaptation are merged together (PR #28). MHD v1 decisions recorded (ADR-0002 Amendment 10, A20–A24: tenuto, slurs and invariant 16, concert keys and derived written notation, default dynamic *f* per voice, stability boundary); PR 3a implements them in `music-model`, implemented locally, not merged. MHD v1 not declared stable; production saving unavailable until it is. No exit criterion, S5 status or other decision changed.
>
> **Changelog v0.2.38:** Phase 1 status: the separate S5 fixture adaptation is owner-authorised and implemented locally (`553d1be`, stacked on PR 2); the full workspace suite passes on the stack. PR 2 and the adaptation still need review and merge; S5 parity criterion unchanged and unmet; no later Phase 1 PR authorised.
>
> **Changelog v0.2.37:** Phase 1 status: PR 1 merged (PR #27); PR 2 (MHD invariants 14 and 15) authorised and implemented locally, not merged; invariant 14 as the group-level rule of owner decision C2 (ADR-0002 A19). The S5 fixture adaptation (S2-05 `repeats`, scenario `ending-closing-skipped`) is recorded as a pending separate task that PR 2 depends on. Phase 1 scope, exit criteria and S5 status unchanged.
>
> **Changelog v0.2.36:** Phase 1 approved to begin by the owner (2026‑11‑25) through an incremental, owner-reviewed PR workflow (§Phase 1 status). PR 1 (`packages/music-engine` and the alphaTab boundary) is implemented locally, not yet reviewed or merged; no later Phase 1 PR is authorised. Phase 1 scope and exit criteria, Phase 0 gaps, open decisions and risks are unchanged.
>
> **Changelog v0.2.35:** Phase 0 declared complete by the owner (2026‑11‑25) under the Q0 Option C rule (§Phase 0): all three exit criteria are met (criterion 3 through the accepted S6 fallback) and every unmet spike has a recorded owner disposition. No spike criterion changes status; Phase 1 is **not** approved or started and needs a separate, explicit owner approval. Sprint 1 and Sprint 2 housekeeping (including S2-11 and S2-13) is unchanged and left to separate owner decisions.
>
> **Changelog v0.2.34:** S7 owner disposition recorded (2026‑11‑25, ADR-0002 Amendment 8, A18; Option B1): S7 stays technically not met (A7–A8 unchanged); Phase 1 owns sustain-pedal playback, Phase 2 the hand-split playback score and its audible verification. Owner decision 5 struck through; S2-07 status unchanged. Both Q0 conditions are now met; Phase 0 is not yet declared complete and Phase 1 is not approved (owner decisions).
>
> **Changelog v0.2.33:** S4 owner disposition recorded (2026‑11‑25, ADR-0002 Amendment 7, A17; Option 2): the S4 criterion is unchanged and not met; Phase 1 owns the production importer, coverage matrix, golden round-trip tests on legally usable MusicXML fixtures, the three recorded import deviations, the tenuto/slur/transposing-key MHD questions and the GP7 stringed-staff finding; Phase 7 owns independent GP3–GP8 evidence before v1.0. Owner decision 3 struck through; S2-09 status unchanged; S7 disposition pending; Phase 0 not complete. The Phase 1 exit criterion on GP7 export in third-party apps is unchanged and recorded as an open verification risk.
>
> **Changelog v0.2.32:** S3 owner disposition recorded (2026‑11‑25, ADR-0002 Amendment 6, A16; Option B + D): the S3 gap is placed in Phase 3 (Editor), measured there under the unchanged A9 with the real `editor-core` and RenderScheduler on 300 × 8; Phase 1 gets an architecture constraint (keep a partial Render Score, off-main-thread conversion and MIDI regeneration on play feasible). Owner decision 2 struck through; S3 remains technically not met (S2-10 status unchanged); S4 and S7 dispositions pending; Phase 0 not complete.
>
> **Changelog v0.2.31:** S5 owner decisions recorded (2026‑11‑25, ADR-0002 Amendment 5, MUSIC_ENGINE.md v0.2.5): D1 keeps MHD invariant 7 with an implicit Playback Score `repeatStart` (not yet verified); D2 rejected by a new validation invariant; the timeline reports the MHD hi-hat key (42 + halfOpen stays 42, documented alphaTab exception); [CONV] 1–3 adopted; at most one segno and one coda; default dynamic open until MHD v1 finalisation. Owner decision 4 (S5) is struck through as decided; the S5 pass criterion is not met yet (Phase 1 parity tests). Phase 0 stays not complete (S3, S4, S7 open). S2-06 status unchanged.
>
> **Changelog v0.2.30:** Q0 decided by the owner (2026‑11‑25, Option C): Phase 0 is complete when the three exit criteria are met **and** the owner has recorded a disposition for each open MUSIC_ENGINE.md §10 gap (S3, S4, S5, S7); a disposition does not mean the original criterion was met. The three criteria are met; the four dispositions are pending, so Phase 0 is not complete. Stale S6 and recording statements in §Phase 0 and §Sprint 2 corrected; no criterion, measurement or spike status changed.
>
> **Changelog v0.2.29:** S6 audio clock fallback accepted by the owner (2026‑11‑25, ADR-0004 Addendum 2) on the evidence of the offline replay (`9b21fe8`); S2-08 is done through fallback selection, Phase 0 exit criterion 3 is met through its fallback alternative, and the 10 ms target remains unmet. Phase 0 is not declared complete (Q0 open). S3, S4, S5, S7 unchanged.
>
> **Changelog v0.2.28:** Phase 0 exit criterion 1 (clean clone) verified 2026‑11‑25: the literal `pnpm dev` and the corrected README web step (`pnpm turbo run dev --filter=@musichub/web`) pass from an isolated clean clone. The S6 criterion and the other spike results are unchanged; Phase 0 is not complete.
>
> **Changelog v0.2.27:** S2-12 (approved 2026‑11‑24): Phase 0 evidence consolidation and exit-criteria audit. ADR-0002 Amendment 4 records the S2, S4 and S5 results (findings only); MUSIC_ENGINE.md §10 gets a results table; §Phase 0 gets an exit-status checklist. S2-08, S2-09, S2-10 stay partly done; S2-11 and S2-13 stay TBD; Phase 0 is not complete.
>
> **Changelog v0.2.26:** S3 acceptance criterion defined by the owner (ADR-0002 Amendment 3, A9): single-edit interval from edit command to the first painted frame, p95 < 150 ms on 300 × 8, with sample-size, environment, MIDI-readiness and fallback rules. S2-10 stays partly done (target not met, no fallback selected); Phase 0 is not complete.
>
> **Changelog v0.2.25:** S2-10 (spike S3) partly done: edit-loop latency measured in Playwright Chromium and WebKit; < 150 ms met for small documents only, no fallback reaches it on 300 × 8 and none is selected; numbers in ADR-0002 Amendment 3 (*Deferred*). S2-08 and S2-09 keep their statuses; Phase 0 is not complete.
>
> **Changelog v0.2.24:** S2-09 extended to 14 hand-authored MusicXML fixtures (multiple parts, grace notes, percussion, a transposing instrument, lyrics, a compressed `.mxl`). The owner cannot provide Guitar Pro files: GP3–GP8 stay not evaluated, as a test-data gap, not a compatibility result. S2-09 stays partly done; the S4 criterion is not met; Phase 0 is not complete.
>
> **Changelog v0.2.23:** S2-09 (spike S4) partly done: 8 hand-authored MusicXML fixtures, a spike alphaTab → MHD converter and a first coverage matrix; GP3–GP5 and public-domain MusicXML wait for owner approval of tools and sources, GP6–GP8 not evaluated. The S4 criterion is not met; Phase 0 is not complete.
>
> **Changelog v0.2.22:** S2-09 (spike S4) started. OQ2 (options B + D: no Guitar Pro purchase; TuxGuitar for verified GP3–GP5 exports; hand-authored and individually verified public-domain MusicXML; GP6–GP8 not evaluated) and OQ3 (no alphaTab test-data files) recorded in §Sprint 2. The S4 criterion is unchanged; Phase 0 is not complete.
>
> **Changelog v0.2.21:** S2-08 (spike S6) partly done: the automated part is complete and documented; loopback, Safari and Firefox measurements are outside the current scope (owner decision), so the Phase 0 clock criterion stays unverified and Phase 0 is not complete. ADR-0004 gets a *Deferred* addendum; no clock decision is taken.
>
> **Changelog v0.2.20:** S2-08 (spike S6) in progress: automated player-event clock measurements recorded (Chromium meets p95 < 10 ms, headless WebKit does not at the default interval); loopback, Safari and Firefox pending. The Phase 0 clock criterion is not verified; Phase 0 is not complete.
>
> **Changelog v0.2.19:** S2-07 (spike S7) done: the Render/Playback Score separation is kept with alphaTab's `midiLoad` event as the playback hook (ADR-0002 Amendment 2). S2-08…S2-10 stay planned; Phase 0 is not complete.
>
> **Changelog v0.2.18:** Sprint 2 status corrected: S2-05 (spike S2, PRs #10–#13) and S2-06 (spike S5, PR #14) are done. S2-07 (spike S7, playback-score variants) is in review; S2-08 (S6), S2-09 (S4) and S2-10 (S3) are planned. Completed spikes are not Phase 0 exit criteria; Phase 0 is not complete.
>
> **Changelog v0.2.17:** S2-05 follow-up, decisions Q-D and Q-E (MUSIC_ENGINE.md §3.2): `Bar.ottava` is a display-only octave line over the current bar; `MasterBar.fermata` is replaced by positioned `fermatas`. Implemented in `music-model` (schema, validation, JSON Schema, `band-repeats` fixture) and in spike S2. S2-06 stays TBD; Phase 0 is not complete.
>
> **Changelog v0.2.16:** ADR-0004 (alphaTab under Turbopack) accepted with documented limitations after spike S1.
>
> **Changelog v0.2.15:** S2-04 done: Firefox passed the manual check (owner); spike S1 verified in Chromium, WebKit (Playwright), Safari and Firefox.
>
> **Changelog v0.2.14:** S2-04: Safari passed the manual check (owner); Firefox verification still open.
>
> **Changelog v0.2.13:** S2-04 defined as spike S1 (alphaTab in Next.js 16 + Turbopack, `spikes/s1-turbopack`); automated checks done, manual Safari/Firefox verification pending.
>
> **Changelog v0.2.12:** S2-03 done: three canonical MHD v1 fixtures (guitar, piano grand staff with pedal, band with repeats) with expected-result sidecars and fixture tests in `packages/music-model`. S2-04…S2-13 stay TBD.
>
> **Changelog v0.2.11:** Sprint 2 formalised (§Sprint 2): S2-00…S2-02 recorded as done, S2-03 planned, S2-04…S2-13 TBD. The design-token skeleton is removed from Sprint 2 and stays in Phase 1 (decision C1).
>
> **Changelog v0.2.10:** S2-00 CI verification recorded in S1-10: the PR trigger and red checks (lint, test, codegen drift) are confirmed on GitHub; merge protection on `main` is not configured yet; intermittent SeaweedFS start failures in the `php` job are listed as technical debt.
>
> **Changelog v0.2.9:** Sprint 1 closed: first GitHub Actions run green on `main` (`3e19d87`, run 45060685119).
>
> **Changelog v0.2.8:** Sprint 1 reconciliation. Statuses re-checked against the code; Q22 (SeaweedFS); OpenAPI response validation and the Compose `full` profile moved to Phase 4; technical debt listed.
>
> **Changelog v0.2.7:** Sprint 1 statuses updated after implementation.
>
> **Changelog v0.2.6:** Q20/Q21: optional MIDI-guitar spike S8 in Phase 2 (no v1 commitment); Phase 9 split into 9a learning system design, 9b Audio/AI and 9c other deferred items.
>
> **Changelog v0.2.5:** Q16: local practice outbox in Phase 2, server sync in Phase 4, data export in Phase 7, synced progress on mobile.
>
> **Changelog v0.2.4:** the mobile audio/MIDI prototype becomes Phase 2M, right after Phase 2 (owner decision). Phase 8 keeps a short re-check (8.0) before development (8.1).
>
> **Changelog v0.2.3:** Phase 8 split into 8.0 (mandatory mobile audio/MIDI prototype gate) and 8.1 (development).
>
> **Changelog v0.2.2:** Q2b approved; pending markers on Sprint 1 tasks removed.
>
> **Changelog v0.2.1:** Q2/Q11 decisions applied (shadcn/ui, Zustand, React Hook Form; Expo confirmed). Sprint 1 tasks that use Q2b tooling are marked.
>
> **Changelog v0.2:**
> - Phase 0 is split into Sprint 1 (foundation, §Sprint 1) and Sprint 2 (spikes).
> - Practice mode joins Phase 2.
> - Server-side import and `music-worker` move from Phase 4 to Phase 8; Phase 4 uses client-side import + uploads.
> - Added spike S7.
> - The T0.x backlog from v0.1 is replaced by Sprint 1 tasks. T0.1 was completed as part of S1-01…S1-04.

Each phase has exit criteria. A phase is done only when all of them are met and the docs are updated.

## Phase 0 — Foundation & spikes (≈ 4 weeks, Sprints 1–2)

**Sprint 1, foundation:** see §Sprint 1. No music functionality.

**Sprint 2, spikes and model draft:** see §Sprint 2.
- Spikes S1–S7 (MUSIC_ENGINE.md §10) in `spikes/`; results recorded in ADR‑0002 and ADR‑0004.
- MHD v1 schema draft in `music-model` (types + Zod + invariants), 3 hand-written fixtures (guitar, piano grand staff with pedal, band with repeats/endings).
- Legally usable import fixtures (own or public-domain GP3–8 and MusicXML files).

**Exit:**
- `pnpm install && pnpm dev` and `docker compose up` work from a clean clone; CI is green.
- Spike numbers are recorded and the `toAlphaTab` strategy is decided.
- S6 clock jitter < 10 ms, or a fallback is chosen.

**Exit status (2026‑11‑25, S2-12; criteria above unchanged):**

| Exit criterion | Status | Evidence | Missing / blocking |
|---|---|---|---|
| `pnpm install && pnpm dev` and `docker compose up` work from a clean clone; CI is green | **Met** (verified 2026‑11‑25) | CI green on `main` `51b6443` (JS, PHP, E2E jobs). Clean-clone recheck below: `pnpm install --frozen-lockfile`, `docker compose up -d --wait` and the literal `pnpm dev` pass; web app HTTP 200 with "API: ok", spike S1 HTTP 200 | Verified on one macOS machine with a warm pnpm store and an isolated compose project name; not a cold network install |
| Spike numbers are recorded and the `toAlphaTab` strategy is decided | Met for the recording, with gaps in the evidence itself | Strategy A decided (ADR-0002 A1); every spike's numbers and status recorded (ADR-0002 Amendments 1–4, ADR-0004 and its Addendum; index in ADR-0002 Amendment 4) | Recorded results include unmet spike criteria: S3, S4 partly done; S5 semantics decided 2026‑11‑25 (ADR-0002 Amendment 5), parity under them still to be shown in Phase 1; S7 sustain pedal and hand split not covered (technical verification outstanding; owner disposition recorded 2026‑11‑25, ADR-0002 A18); S6 decided through the fallback (criterion 3), its MUSIC_ENGINE.md §10 pass criterion unverified |
| S6 clock jitter < 10 ms, or a fallback is chosen | **Met through the fallback alternative** (owner decision 2026‑11‑25) | Fallback chosen and recorded in ADR-0004 Addendum 2 and MUSIC_ENGINE.md §5.1; evidence: offline replay of the 18 S6 runs (`spikes/s6-audio-clock/REPLAY.md`, commit `9b21fe8`). The 10 ms target itself is unchanged and **not** met: headless WebKit exceeds it at the default interval in 3 of 4 speed-1.0 runs; at interval 0 the worst WebKit p99 is 9.54 ms (3 runs) | Accepted limitations: no physical output loopback; no real Safari, Firefox, mobile or other hardware; historical browser-clock data against the player's own audio-frame timeline; CPU/message cost of interval 0 not measured; speed changes, pauses, loops and count-in covered by synthetic tests only; output latency and calibration (Phase 2) unverified; the policy must be implemented and verified in Phase 1 |

Clean-clone check (2026‑11‑24, S2-12), in an isolated scratch directory: local clone of `main` at `c8afcea`; Node 26.13.1, pnpm 12.21.0; services under a separate compose project name (`-p s212-clean-clone`, because `infra/docker-compose.yml` pins the project name `musichub`, which would reuse the owner's existing containers and volumes); Composer and artisan under `php84` (Herd note in README.md). All isolated containers and volumes were removed afterwards; the owner's containers, volumes and running servers were not touched.

| Step (README.md *Quick start*) | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass (warm pnpm store on this machine, not a cold network install) |
| `docker compose -f infra/docker-compose.yml up -d --wait` (+ `-p s212-clean-clone`) and `run --rm seaweedfs-init` | pass: postgres, redis, mailpit, seaweedfs healthy; bucket `musichub-local` ready |
| `composer install`, `cp .env.example .env`, `artisan key:generate`, `artisan migrate` | pass |
| `artisan serve --port 8000`, `GET /api/v1/health` | pass: HTTP 200, database ok, redis ok |
| `composer test` | pass: 10 Pest tests, 60 assertions (isolated PostgreSQL, Redis, SeaweedFS) |
| `pnpm dev` (exit criterion) | **not verified**: the spike S1 dev server failed with `EADDRINUSE :3200` because the owner's own S1 dev server was running on this machine; Turbo then stopped the whole run, including the web app. The owner's server was not stopped |
| `cp apps/web/.env.example apps/web/.env.local && pnpm --filter @musichub/web dev` | **fails**: HTTP 500, `Module not found: Can't resolve '@musichub/api-client'`; the package exports `dist/`, which a clean clone has not built, and this command does not build workspace dependencies. Documentation finding, not fixed in S2-12 |
| `pnpm turbo run dev --filter=@musichub/web` (builds `^build` first) | pass: HTTP 200, the page shows "API: ok" |

Clean-clone recheck (2026‑11‑25), after the README fix of the web step; isolated scratch clone of branch `docs/phase0-clean-clone-dev` at `bd6a38e` (= `main` `51b6443` + README/AGENTS.md change), compose project `phase0-clean-clone`, `php84`, Node 26.13.1, pnpm 12.21.0. Port :3200 was freed by the owner for the `pnpm dev` run. The owner's containers, volumes and servers were not touched; the isolated containers, network, volumes and clone were removed afterwards.

| Step | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass (`packages/api-client/dist` absent afterwards: 0 files) |
| `docker compose -f infra/docker-compose.yml up -d --wait` (+ `-p phase0-clean-clone`), `run --rm seaweedfs-init` | pass |
| API steps of README.md, `GET /api/v1/health` | pass: HTTP 200, database ok, redis ok |
| README web step `cp apps/web/.env.example apps/web/.env.local && pnpm turbo run dev --filter=@musichub/web` | pass: Turbo builds `api-client` first (`dist`: 4 files); `GET http://localhost:3000/` HTTP 200, page shows "API: ok" |
| `pnpm dev` (literal, repository root; exit criterion) | pass: Turbo runs dev in 7 packages; `GET http://localhost:3000/` HTTP 200 with "API: ok", `GET http://localhost:3200/` (spike S1) HTTP 200 |

Owner decisions needed before Phase 0 can be declared complete (none is taken by S2-12):

1. ~~**S6:** a clock fallback, or measurements against the audio output~~ — decided 2026‑11‑25: fallback accepted (ADR-0004 Addendum 2).
2. ~~**S3:** a fallback under ADR-0002 A9's policy, or work on the unmeasured options for large scores, with new A9-conformant measurements~~ — decided 2026‑11‑25 (ADR-0002 Amendment 6, A16; Option B + D): The S3 gap is placed in Phase 3 (Editor). ADR-0002 A9 remains unchanged; S3 remains technically not met. In Phase 3, with the real `editor-core` and RenderScheduler, the edit loop must be measured under A9 on the 300 × 8 reference document. S3 closes only through an A9 pass or an A9-compliant fallback explicitly selected and accepted by the owner. Phase 1's `toAlphaTab`, render-controller and Playback Score architecture must not preclude a partial Render Score, off-main-thread conversion, or MIDI regeneration on play. This resolves S3's owner disposition under Q0, not the S3 technical criterion.
3. ~~**S4:** how to treat the missing GP3–GP8 evidence (criterion not met)~~ — decided 2026‑11‑25 (ADR-0002 Amendment 7, A17; Option 2): S4 remains technically not met; the original criterion is unchanged. Phase 1 owns the production importer, coverage matrix and golden round-trip tests using legally usable MusicXML fixtures; the three recorded import deviations; the MHD questions concerning tenuto, slur and transposing key signature; and the GP7 stringed-staff finding. Phase 7 (Hardening & Web v1.0 launch) owns independent GP3–GP8 import evidence using legally usable fixtures under OQ2/OQ3, before v1.0. If no such fixtures are available by then, the owner will decide how Guitar Pro import is presented at launch. Missing GP evidence is not evidence of incompatibility. The spike converter is not production code. This resolves S4's owner disposition under Q0, not the S4 technical criterion.
4. ~~**S5:** D1, D2, the half-open hi-hat key and the [CONV] conventions~~ — decided 2026‑11‑25 (ADR-0002 Amendment 5): D1-a (MHD invariant 7 kept; implicit `repeatStart` in the Playback Score only, not yet verified against alphaTab), D2-a (skipped closing bar rejected, invariant 14), H-a (timeline reports the MHD GM key; 42 + halfOpen vs alphaTab's sounding 46 is a documented exception), [CONV] 1–3 adopted as MHD rules, [CONV] 4 replaced by at most one segno and one coda (invariant 15); default dynamic left open until MHD v1 finalisation in Phase 1. The remaining gap, parity under these rules, is placed in Phase 1 (§Phase 1). The S5 pass criterion is **not** met by these decisions.
5. ~~**S7:** the uncovered sustain-pedal and hand-split questions~~ — decided 2026‑11‑25 (ADR-0002 Amendment 8, A18; Option B1): S7 remains technically not met: the playback mechanism is decided (ADR-0002 A7–A8, unchanged), but "one-hand practice audible correctly" has no evidence. Phase 1 owns sustain-pedal playback: verify audibly whether alphaTab 1.9.0 plays it and, if not, implement and verify the playback-only pedal variant of MUSIC_ENGINE.md §5.2. Phase 2 owns the hand-split playback score and its audible verification through the existing exit "One-hand practice plays only the other hand". Playwright WebKit evidence is not Safari evidence. This resolves S7's owner disposition under Q0, not the S7 technical criterion.
6. ~~**Clean clone:** verify the literal `pnpm dev` and fix the README web-only step~~ — resolved 2026‑11‑25: README web step changed to `pnpm turbo run dev --filter=@musichub/web`; literal `pnpm dev` verified (recheck above).

With S6 decided, all three exit criteria above are met.

**Q0 — Phase 0 completion rule (owner decision 2026‑11‑25, Option C).** Phase 0 is complete when (a) the three exit criteria above are met **and** (b) the owner has recorded a disposition for each MUSIC_ENGINE.md §10 spike whose pass criterion is not met: S3, S4, S5 and S7 (items 2–5 above). A disposition is either an accepted alternative (for S3 only under the conditions of ADR-0002 A9) or an explicit placement of the gap as a constraint or deferred item in a named later phase. A disposition does not mean that the original criterion was met, and the §10 pass criteria are unchanged. Rejected readings: A (the three criteria alone, gaps carried over without a decision) and B (every §10 criterion must pass).

**Status (2026‑11‑25):** (a) is met; (b) is recorded for S5 (2026‑11‑25, item 4: semantics decided, parity verification placed in Phase 1) and S3 (2026‑11‑25, item 2: gap placed in Phase 3, Phase 1 architecture constraint; S3 technically not met) and S4 (2026‑11‑25, item 3: Phase 1 importer and MusicXML work, Phase 7 independent GP3–GP8 evidence; S4 technically not met) and S7 (2026‑11‑25, item 5: sustain pedal in Phase 1, hand split in Phase 2; S7 technically not met). Both Q0 conditions are met as of 2026‑11‑25: (a) the three exit criteria, and (b) a recorded owner disposition for every unmet §10 spike (S3, S4, S5, S7; S6 through its accepted fallback). No unmet spike criterion has passed through these dispositions. Phase 0 is **complete** as of 2026‑11‑25 (owner declaration below): the Q0 Option C conditions are satisfied. Phase 1 was approved to begin by a separate owner decision on 2026‑11‑25, with incremental, owner-reviewed pull requests (§Phase 1 status).

**Phase 0 completion (owner decision 2026‑11‑25).** Phase 0 is declared complete under the Q0 Option C rule: the three ROADMAP Phase 0 exit criteria are met (criterion 3 through the accepted S6 fallback), and every MUSIC_ENGINE.md §10 spike whose pass criterion is not met has a recorded owner disposition (S3 ADR-0002 A16, S4 A17, S5 A10–A15, S6 ADR-0004 Addendum 2, S7 A18). No unmet spike criterion is thereby passed; the deferred work stays with the phases named in those decisions. This declaration does **not** approve or start Phase 1: Phase 1 requires a separate, explicit owner approval.

Still open after the declaration (owner decisions, not Phase 0 conditions): the scope or removal of S2-11 and S2-13, and the owner review of Sprint 1 (§Sprint 1).

## Phase 1 — Music engine: viewer & player (≈ 4 weeks)

**Phase 1 status (owner decision 2026‑11‑25).** Phase 1 is **approved to begin** through an incremental, owner-reviewed pull-request workflow. *PR 1* (create `packages/music-engine` and enforce the alphaTab integration boundary) is **merged** (PR #27). *PR 2* (MHD invariants 14 and 15; invariant 14 as the group-level rule of owner decision C2, ADR-0002 A19) and the separate, owner-authorised *S5 fixture adaptation* (S2-05 `repeats`, scenario `ending-closing-skipped`) are **merged together** through PR #28 (the stacked branch merged into `main`; CI green). The S5 technical parity criterion is unchanged and **not** met, and the playback order of ending groups with several repeat ends stays deferred to the Phase 1 timeline work. *PR 3a* (MHD v1 schema and validation per ADR-0002 Amendment 10) is **merged** (PR #29). *PR 3b* (the MHD migration framework, `migrate()`, and the extension-value fix for own `"__proto__"` keys; ADR-0002 Amendment 11) is **merged** (PR #30). *PR 4a* (the production `fromAlphaTab` importer: public `importScore`, shared `Diagnostic` type, import `COVERAGE.md`, copied S4 MusicXML fixtures and golden import tests; owner decisions K1–K13 and confirmations B1, B2, ADR-0002 Amendment 12, A26; MUSIC_ENGINE.md §4.1a) is **merged (PR #31, 2026-11-30)**. *PR 4b* (the internal `toAlphaTab` adapter producing the **Render Score only**; owner decisions 2026-12-01, ADR-0002 Amendment 13, A27) is **merged** (PR #32; MUSIC_ENGINE.md §4.1b). The test-only *Strategy B regression oracle* (A1) is **merged** (PR #33); it meets A1's oracle requirement for the Render Score only and found one discrepancy, D1 (natural harmonic without a fret), fixed by owner decision D1 (merged, PR #34). `toAlphaTab` stays internal (K1). *PR 4c* (authorised 2026-12-01 with owner decisions P1–P6, ADR-0002 A28) builds the Playback Score, MIDI channel allocation (A5), a playback-only sustain pedal for keyboard staves (note-off extension) and the `midiLoad` hook (A7, A8), internal only; the implicit `repeatStart` (A10) is deferred (A29). PR 4c is **merged** (PR #35, merge commit `4aa0572`; MUSIC_ENGINE.md §4.1c); its sustain pedal and mute/solo still need the owner's listening check (A18). The Render Score never enters the MIDI playback pipeline: the hook replaces its MIDI with the Playback Score's (A5, A7). No `PlaybackController` existed yet then, so no app played a score (history; the controller and browser playback followed in PRs #37 and #42). *The playback clock* (the `PlaybackClock` contract in `music-model` and the internal audio-anchored clock in `music-engine`, ADR-0004 Addendum 2; tick interpolation by a caller-supplied effective rate, owner decision 2026-12-02, ADR-0004 Addendum 3) is **merged** (PR #36, merge commit `91242cb`; MUSIC_ENGINE.md §5.1 *Implementation*); Node unit tests only, nothing in a browser. *PlaybackController* (owner decisions 2026-12-02, ADR-0002 A30–A32: an injected renderer, settings by MHD document id with a channel reset after every MIDI load, last-track-wins on shared channels with a diagnostic): the internal controller, the Phase 1 all-tracks renderer and the clock driver are **merged** (PR #37, merge commit `1c0c74e`) (MUSIC_ENGINE.md §5 *PlaybackController implementation*); the contract types are exported, the factory stays internal until the web integration. Loops, metronome, count-in and an event API are not implemented. Evidence: Node tests with a fake alphaTab API and with alphaTab's synthesizer offline; no browser run and no listening check (A18). *DerivedMeta and the tempo map* (owner decisions 2026-12-02, ADR-0002 A33–A35): `deriveMeta` (DerivedMeta without `summary.durationMs`) is **merged** (PR #38, merge commit `977bc86`); *Timeline* (owner decisions 2026-12-02, ADR-0002 A36–A41): the MHD playback order, written and played ticks, the tempo map, tick ↔ ms and `durationMs` are **merged** (PR #39, merge commit `4f3834f`); the timeline follows MHD's order where alphaTab differs (reported by the Playback Score, A29, A38, A39); A40 revised to match alphaTab 1.9.0's tick calculations exactly; alphaTab's MIDI lead-in for a leading before-beat grace included (owner decision: audio-time origin before score tick 0); open owner decision: an ending bar that opens the next repeat (refused by the timeline). Note events (`buildNoteEvents`, ADR-0002 A42–A43) are **merged** (PR #40, merge commit `8ec9667`; public `buildNoteEvents(doc)`); their note-ons equal alphaTab's on all 28 Render Score inputs (Node; largely by construction, since they come from alphaTab's generator). The independent S5 scenario harness is not ported; S5 parity is not claimed. (Compatibility hardening ports the S5 order scenarios with note-on parity; the criterion stays unmet, see *Exit status*.) *Browser integration* (owner decisions O1–O6, 2026-12-03; ADR-0004 Addendum 4): the public `createBrowserPlayback({ container, assetBaseUrl })` in music-engine, the music-engine-owned asset copy into the versioned `/alphatab/1.9.0/`, `generateDocumentId()` (UUIDv7) in music-model and the unlinked local-development route `/studio/local` (open a local file, import, render every track, Play/Pause/Stop) are **merged** (PR #42, merge commit `7795b29`; browser playback lifecycle with `dispose()` on unmount). Evidence: Node tests and Playwright Chromium and Playwright WebKit on a production build; Playwright WebKit is not Safari, Firefox was not run then (it is a permanent Playwright project since PR #57), nothing is listened to, and `/legal/notices` with its attribution test does not exist yet, so the build is not shown to users. Exit criterion 1 was not met then (current status: *Exit status* below and `docs/audits/2026-12-11-phase1-exit-audit.md`). *Third-party notices and attribution* (owner decisions N1–N3, 2026-12-03; ADR-0004 Addendum 5): `/legal/notices` (alphaTab 1.9.0 `LICENSE` and `LICENSE.header`, Bravura OFL, the SONiVOX Apache-2.0 notice, read at build time from the copied pinned files, and the vendored canonical Apache License 2.0 text; plain English, N2) and a geometric Playwright check of the alphaTab attribution on an original 12-bar fixture with negative controls are **merged** (PR #44, merge commit `97b625e`; Playwright Chromium and WebKit, production build). The roadmap item below is **not complete**: the dark-theme run waits for `applyTheme` *(2026-12-17: no longer — ADR-0002 A58 defined the dark-theme check as the app's dark theme with the light paper and it runs in `attribution.spec.ts`; the legal review is still open)* and the page has had no legal review (the SoundFont's Apache-2.0 notice from the pinned package is followed by the canonical Apache License 2.0 text from the Apache Software Foundation, vendored in `apps/web/public/licenses/`); `/studio/local` stays unlinked. *Design tokens*: owner decisions T1–T5 (2026-12-03; DESIGN_SYSTEM.md §2, §4) are **approved**: a provisional accent, the 12-slot track palette with one shade per theme and non-colour track identity, neutrals, status and notation colours (light notation paper in both themes, `notation.staffLine` ≥ 3:1 for the attribution), and the `packages/design-tokens` architecture (W3C `tokens.json` → `--mh-color-` CSS variables and a TypeScript object; pure, no alphaTab). The token package `packages/design-tokens` (canonical `tokens.json`, generated CSS and TypeScript, tests of the values, the generated files, contrast and the colour-vision baselines) is **merged** (PR #46, merge commit `cf41e16`); the web app's token integration (token CSS in the root layout, server-rendered light theme by default (owner decision 2026-12-03), the dark theme available through `data-theme="dark"`, light notation paper, visible playback cursor and selection colours) is **merged** (PR #47, merge commit `d8e9245`; Playwright Chromium and WebKit); the initial notation colours for alphaTab (owner decisions Q1–Q4: `createBrowserPlayback`'s `notation` option, staff lines and the attribution `notation.staffLine`, glyphs, bar separators and score information `notation.ink`, secondary glyphs and bar numbers `notation.inkMuted`, the same in both app themes) are **merged** (PR #48, merge commit `007d014`); runtime theme switching (`applyTheme`) and fonts are later work, and the `packages/ui` foundation (owner decisions U1–U8: Tailwind v4 compiled into plain CSS, the shadcn-compatible theme mapping onto the tokens, the Button only, Storybook 10.6 with light and dark, stories tested in Playwright Chromium and WebKit) is merged (PR #49). Its first consumer is merged (PR #50): `apps/web` imports the compiled `@musichub/ui/styles.css` and `/studio/local`'s Play, Pause and Stop are the shared Button. The CSS cascade layers (PR #51), the UI audit (`docs/audits/2026-12-07-ui-next-component.md`, PR #52) and the Alert for the `/studio/local` import error (PR #53) are merged. A `/studio/local` accessibility and interaction pass (labelled and described file input, plain-language status line, labelled playback group, non-announced position timer) is merged (PR #54). The GP7 export (owner decisions D1–D8, ADR-0002 Amendment 19, A44–A48; MUSIC_ENGINE.md §4.4) is **merged** (PR #55): public `exportGp7` from the Render Score with the Playback Score's channel plan as metadata, tracks with a staff without strings and all slurs left out with warnings (alphaTab 1.9.0 limits), a bar with ending 32 fails the export, a "Download Guitar Pro file" action in `/studio/local`, and committed `.gp` fixtures with a manual Guitar Pro 7/8 checklist (`packages/music-engine/fixtures/export/gp7/README.md`). Automated checks inspect the written files; alphaTab's re-import is an internal round trip, not independent evidence. **No exported file has been opened in Guitar Pro or another application**, so the GP7 part of the exit criterion below stays unmet until the owner does it; MIDI export was then not implemented (its later implementation: *MIDI export* below). *GP7 compatibility hardening* (merged, PR #59): a GP6–GP8 import gives every staff the track's transposition (alphaTab's reader sets the first staff only), a track both muted and soloed is reported on export, a bank automation that repeats the track's bank is no longer reported as a loss, and a GP7 compatibility matrix (`packages/music-engine/COVERAGE.md`) records every feature with its evidence; all evidence is alphaTab reading its own files. *MIDI export* (merged, PR #61; MUSIC_ENGINE.md §4.5; ADR-0002 Amendment 21, A50–A55, approved by the owner 2026-12-09): public `exportMidi` writes a Standard MIDI File (format 1, division 960) with MusicHub's own SMF writer: a conductor track (tempo map, time and key signatures in played order), one track per MHD track with the A5 channels, the notes of NoteEvents (MHD playback order), CC 64 for keyboard pedals, the playback velocity; a track without a compatible channel fails the export; pitch bends, slides and vibrato are reported as not written (deferred); no `/studio/local` download (a separate follow-up). *S5 timeline parity audit* (merged, PR #64; MUSIC_ENGINE.md §3.5 *S5 timeline parity*): MusicHub's timeline, NoteEvents and MIDI export equal the MIDI the player loads on 46 scenarios and the 29 Render Score inputs, except decided differences; no new defect. *End of the score* (merged, PR #63; MUSIC_ENGINE.md §3.5 *End of the score*): nothing positioned at or after the end of the last played bar takes effect, so the player's MIDI and the MIDI export end with the timeline (the open silent-tail discrepancy is fixed). *Grace-note timing* (merged, PR #62; MUSIC_ENGINE.md §3.5 *Grace notes*): the timeline's grace lengths follow alphaTab's group-size rule, so its lead-in, pickup lengths and `durationMs` and NoteEvents' milliseconds match alphaTab's audio; the MIDI export's temporary compensation is removed. *Playback readiness* (merged, PR #58; MUSIC_ENGINE.md §5 *Audio start*): the PlaybackController reports whether the latest Play produces audio (`starting`, `running`, `stalled`, `failed`) with stable diagnostics, a SoundFont or MIDI that does not load fails the load instead of leaving it pending, and `/studio/local` explains when no sound comes; a suspended audio context and a missing output device cannot be told apart through alphaTab's public API, and the clock still extrapolates after an interruption (a decision for the `PlaybackClock` contract). The left-hand fingering numbering (owner decision 2026-12-07, ADR-0002 Amendment 20, A49) is **merged** (PR #56) with the UI typecheck build-order fix; rimshot on GM 40 stays an open owner decision (ADR-0002 A6). *Compatibility hardening* (merged, PR #57): a GP7 export → re-import round trip on every input, a reported loss for a staff whose transposition differs from its track's first staff (GP7 stores one per track), the ported S5 order scenarios with note-on parity, a percussion cross-path test, a public-declaration check and GP7 browser tests (MUSIC_ENGINE.md §4.4, `packages/music-engine/COVERAGE.md`). No other screen is migrated, and further primitives, fonts, visual-regression baselines and an accessibility audit are later work. The Strategy B regression oracle (A1) is deferred to a separate test-only pull request after PR 4b; A1 is not complete until it exists (merged as PR #33; A1 still not complete). No Phase 1 exit criterion is met by it: GP3–GP8 import remains unevaluated, and round-trip goldens need the later export work. MHD v1 is **not** declared stable, and production user saving stays unavailable until the owner declares it (ADR-0002 A24). *Authorisation for later work:* no further Phase 1 pull request may begin until PR 4b is reviewed and merged **and** the owner explicitly authorises the next step. This approval does not mean that any Phase 1 exit criterion below is met; the Phase 0 technical gaps, open owner decisions and risks stay exactly as documented (§Phase 0, ADR-0002 A10–A19, ADR-0004 Addendum 2).

- `music-model`: MHD v1 final, `validateDocument`, IDs, tempo map, timeline (playback order + `NoteEvent` incl. hand), `DerivedMeta`, migrations framework, templates, JSON Schema export.
- `music-engine`: `fromAlphaTab` (import), `toAlphaTab` (render/playback/export variants), `PlaybackController`, audio-anchored `PlaybackClock`, exports (MHD, GP7, MIDI, alphaTex), theme mapping.
- S3 architecture constraint (owner decision 2026‑11‑25, ADR-0002 A16): Phase 1's `toAlphaTab`, render-controller and Playback Score architecture must not preclude a partial Render Score, off-main-thread conversion, or MIDI regeneration on play. They are options kept feasible for Phase 3, not Phase 1 deliverables or proven optimisations.
- S5 timeline semantics (owner decisions 2026‑11‑25, ADR-0002 Amendment 5): Phase 1 work: implement and verify the implicit Playback Score `repeatStart` for D1 (report a failure to the owner, no silent change of semantics) — *moved to Phase 3 by ADR-0002 A58 (2026-12-17): the A29 exception is accepted for Phase 1*; implement invariant 14 (D2) in `validateDocument` and adapt the S2-05 `repeats` fixture in a separately scoped task; keep and test the half-open hi-hat exception; implement and test [CONV] rules 1–3; implement and test invariant 15 (marker count); decide the default dynamic during MHD v1 finalisation (decided 2026‑11‑25: *f*, per voice in score order, ADR-0002 A23).
- Web studio in **view mode**: open a local file (drag & drop), multi-track view, track visibility, layout mode, zoom, transport, A‑B loop (Selection API), speed, metronome, count-in, mixer.
- Coverage matrix (`music-engine/COVERAGE.md`); round-trip golden tests.
- S7 sustain pedal (owner decision 2026‑11‑25, ADR-0002 A18): verify audibly whether alphaTab 1.9.0 plays the sustain pedal and, if it does not, implement and verify the playback-only pedal variant of MUSIC_ENGINE.md §5.2 (notation unchanged).
- S4 import work (owner decision 2026‑11‑25, ADR-0002 A17): production `fromAlphaTab` importer, `music-engine/COVERAGE.md` and golden round-trip tests on legally usable MusicXML fixtures; handling of the three recorded import deviations (D.S. al Coda → Dal Segno, U+00A0 in part names, `steal-time-previous` grace timing); MHD decisions on tenuto, slur and the transposing-staff key signature (decided 2026‑11‑25, ADR-0002 A20–A22); investigation and handling of the GP7 stringed-staff finding. Independent GP3–GP8 evidence is Phase 7 work.
- Third-party notices page `/legal/notices` (alphaTab MPL‑2.0, Bravura OFL, SONiVOX Apache‑2.0) before any build is shown to users. A Playwright test asserts that the alphaTab attribution is visible and not clipped on a fixture with > 10 bars, in light and dark themes.
- Design tokens (including the design-token skeleton, moved from Sprint 2 by decision C1); Tailwind v4 + shadcn/ui setup in `packages/ui` with core primitives themed by tokens; Storybook.

**Exit:**
- Fixtures import, render and play correctly in Chrome, Firefox and Safari.
- GP7 and MIDI exports open in third-party apps.

*Open verification risk (recorded 2026‑11‑25, no decision taken; 2026-12-07: ADR-0002 A48 adds committed GP7 fixtures and a manual checklist for the owner, the risk itself is unchanged):* the exit criterion above is unchanged and not verified; PROJECT_SPEC.md §2.1 states that the GP7 export opens in GP7/GP8 only, and under OQ2 no Guitar Pro is purchased, so how it will be verified is an **open verification risk**, not decided here.
- Timeline parity tests (S5) pass.

*Owner decisions on the exit criteria (2026-12-17, ADR-0002 A58; the criteria above are kept as written):* **E3** is closed with the A29 exception (S5 parity passes except the documented `repeat-end-after-repeat` order; A10 moved to Phase 3). **E1** fixtures = the 14 MusicXML import fixtures and the 4 MHD v1 fixtures; all 14 MusicXML fixtures and the 4 MHD fixtures now run in Playwright (`studio-local-import-fixtures.spec.ts`); that coverage found **defect D-2** (`notation-semantics.mhd.json` is not drawn in the browser: alphaTab's render worker throws on backward-order slurs) and **D-3** (the Studio still reports it ready) — *both fixed 2026-12-17 (ADR-0009 and render readiness; closure decision package §16): all 18 fixtures now open, render and play in Playwright Chromium, Firefox and WebKit*; the Google Chrome, Firefox release and Safari runs remain. **E2a:** without Guitar Pro access, MuseScore plus the internal round trip are supporting Phase 1 evidence, no Guitar Pro compatibility claim is made, and direct Guitar Pro verification moves to Phase 7. **E2b:** the two MIDI readers are sufficient; a DAW is optional. **Attribution:** the dark theme is the app's dark theme with the light notation paper (T4); the check runs in `attribution.spec.ts`. Phase 1 is not complete until every mandatory automated, external, legal and owner-decision gate is satisfied.

*Phase 1 owner decision package (2026-12-19, `docs/audits/2026-12-19-phase1-owner-decision-package.md`, baseline `4c4ef0d`):* **the current status of every Phase 1 gate, the open findings, the owner's decisions (MHD v1 declare or keep provisional; whether the legal review gates Phase 1; Firefox; optional fixes) and the exact completion criteria** — it supersedes the gate statuses of the RC validation package below, which keeps the procedures and evidence.

*Phase 1 release-candidate validation package (2026-12-17, `docs/audits/2026-12-17-phase1-release-candidate-validation.md`, RC = `main` `94fd7bc`):* **the current, authoritative status of the remaining Phase 1 gates** — supersedes the status lists of the final exit audit and the closure decision package below, which are kept as history. Remaining: E1 in Google Chrome, a Firefox release and Safari (`docs/audits/2026-12-17-phase1-rc/real-browser-checklist.md`); the owner's listening check (A18, mute/solo, playback; `audio-output-checklist.md`); the legal review of `/legal/notices` and the modified alphaTab (`alphatab-legal-review-package.md`; whether it gates the declaration is an owner decision); the MHD v1 decision (`mhd-v1-stability-decision.md`); CI green on the closing commit (the push run for `94fd7bc` failed one WebKit e2e test intermittently, not reproduced locally; RC document §5); the owner's declaration. None of them has been performed. Phase 1 is **not** complete; MHD v1 is **not** declared stable.

*Phase 1 final exit audit (2026-12-16, `docs/audits/2026-12-16-phase1-final-exit-audit.md`, baseline `d494b16`):* the consolidated status at its date (2026-12-16) of every exit criterion and deliverable — supersedes the status tables and audit summaries below, which are kept as history. Verdict: **not complete**; 3 blocking items (real-browser runs, a listening check, the dark-theme attribution check), 8 owner decisions (A10/D1, the E1 fixture list, OQ2, E2b confirmation, the dark-theme requirement, A6, MHD v1 stability, the declaration itself) and a four-task closure plan.

*MHD v1 stability readiness (2026-12-16, `docs/audits/2026-12-16-mhd-v1-stability-readiness.md`, baseline `d8e9899`):* the decision package for the MHD v1 declaration (A24): contract verified item by item; open owner decisions S-1 (duplicate members), S-2 (server byte count), S-3 (A56 choices), S-4 (the declaration), S-5 (integers outside ±(2^53 − 1)), S-6 (maximum nesting depth). Not declared.

*Phase 1 final readiness audit (2026-12-15, `docs/audits/2026-12-15-phase1-final-readiness-audit.md`, baseline `3a107ca`):* consolidated status of every exit criterion and deliverable after PR #75; MHD v1 ready for the owner's stability decision once the duplicate-member, 50 MB byte-count and A56 choices are decided (not declared); Phase 1 **not complete**: one confirmed Studio recovery defect (a file opened during a replacement drops the rollback), external validation (Google Chrome, Firefox release, Safari, listening, Guitar Pro) and owner decisions remain; a four-task closure plan. The 2026-12-11 audit below is kept as history.

*Phase 1 exit audit (2026-12-11, `docs/audits/2026-12-11-phase1-exit-audit.md`):* recommendation **NOT READY — implementation blockers remain**: MHD export is not implemented; its prerequisites and the owner decisions it needs are in the MHD v1 finalization audit (`docs/audits/2026-12-12-mhd-v1-finalization-audit.md`; decisions M1–M16 approved, format hardening merged in PR #73, canonical writer and reader merged in PR #74; Studio open, download and save as copy on `phase1/studio-mhd-integration`, not merged; MHD v1 not declared stable) (alphaTex export is implemented and merged, PR #71, audit §8; templates are implemented and merged, PR #72, audit §9; the view-mode deliverables — drag & drop, track visibility, layout mode, zoom, A-B loop, speed and mixer controls, metronome, count-in — are implemented and merged, PR #70; audit §7); E1 needs Google Chrome, Firefox release and Safari runs and a listening check; E2a needs Guitar Pro (or an owner decision under OQ2); E3 needs the owner's decision on the D1 implicit `repeatStart` (A10, deferred by A29). Playwright Firefox is now CI-verified (GitHub Actions E2E job green on `main` since PR #63); E2b is met as written by two independent readers (AudioToolbox, MuseScore 4.7.8), pending the owner's confirmation that no DAW check is required. The criteria below are unchanged.

*Exit status (2026-12-07, local evidence on `phase1/compat-hardening`; GP7 row updated 2026-12-09 by the GP7 export gap audit; Firefox and MIDI rows updated 2026-12-11 by the exit audit; no criterion is met in full):*

| Criterion | Status | Evidence | What is missing |
|---|---|---|---|
| Fixtures import, render and play in Chrome | partial | Playwright Chromium on a production build: MusicXML (`e2e/studio-local.spec.ts`), GP7 (`e2e/studio-local-gp7.spec.ts`: import, render, fingering glyphs, play/stop, truncated file). **CI-verified** (GitHub Actions, `ubuntu-latest`): the specs merged up to PR #56; the GP7 specs merged in PR #57 and later: their CI runs are not recorded here | Playwright's Chromium is not Google Chrome; no listening check (A18); only some fixtures run in a browser |
| … in Firefox | partial | Playwright's Firefox 159.0 (revision 1572, the build of the pinned Playwright 1.65.1) is a permanent project in `apps/web/playwright.config.ts` and installed by the CI e2e job (`playwright install --with-deps chromium firefox webkit`); it runs the whole suite (61 tests, the same as Chromium and WebKit). **Local only so far**: the CI command (`CI=1 pnpm turbo run test:e2e --filter=@musichub/web`) twice on macOS (180/180 before the playback-progress test, 183/183 after it), and in the Linux image with the null sink at 2 workers 183/183 and 182 + 1 flaky (a Chromium page load through the test harness's container-to-host forwarding); its first run found a page scroll on Play after a load, fixed in `LoadStableScrollHandler` (MUSIC_ENGINE.md §5). The first GitHub Actions run (PR #57) failed 3 Firefox playback tests (177/180 passed): Playwright's Firefox on Linux without a sound server never starts an `AudioContext`, so nothing played. Reproduced and fixed in Microsoft's Playwright 1.65.1 Linux image with a PulseAudio null sink, which the CI e2e job now provides (MUSIC_ENGINE.md §5). **CI-verified since** (2026-12-11 audit): the GitHub Actions E2E job (Chromium, Firefox, WebKit) is green on `main` for PRs #63–#67 | Playwright's Firefox is a patched build, not a Firefox release; no listening check |
| … in Safari | not run | Playwright WebKit runs the same specs (CI-verified up to PR #56; later specs' CI runs not recorded here); it is not Safari (ADR-0004) | a run in Safari itself |
| GP7 export opens in third-party apps | not verified | automated GPIF checks and an internal alphaTab round trip on every input and on two feature documents covering the GP7 compatibility matrix (`export/gp7.test.ts`, `gp7-round-trip.test.ts`; `packages/music-engine/COVERAGE.md`); one independent reader, MuseScore 4.7.8, opens all 13 fixtures and reads most of the music as written, and found two export defects on percussion staves, fixed in PR #59 (`packages/music-engine/fixtures/export/gp7/README.md`); a gap audit (2026-12-09) classifies every remaining export loss: no open MusicHub defect, the rest are alphaTab 1.9.0 or GP7 format limits, owner decisions or need Guitar Pro (`packages/music-engine/COVERAGE.md` *GP7 export gap audit*); not Guitar Pro | opening the committed fixtures in Guitar Pro 7/8 or another application (checklist: `packages/music-engine/fixtures/export/gp7/README.md`; OQ2 risk above) |
| MIDI export opens in third-party apps | met as written, pending owner confirmation (2026-12-11 audit) | `exportMidi` merged (PR #61; MUSIC_ENGINE.md §4.5; ADR-0002 Amendment 21, A50–A55, approved by the owner 2026-12-09): SMF format 1, hand-worked unit tests, byte-level SMF tests, 14 committed `.mid` fixtures checked byte for byte; two independent readers, Apple AudioToolbox (all 14 read exactly as intended) and MuseScore 4.7.8 (all 14 open), locally (`packages/music-engine/fixtures/export/midi/README.md`) | opening the fixtures in a DAW or other MIDI application (checklist in the fixture README); no DAW, Windows or Linux reader checked, nothing listened to. MIDI *file import* stays post-v1 (PROJECT_SPEC.md Q4) |
| Timeline parity tests (S5) pass | partial | Node: `playback/s5-parity.test.ts` compares MusicHub's timeline with its NoteEvents, and the MIDI export, with the MIDI the player loads (alphaTab 1.9.0, `midiLoad` hook, offline synthesizer) on 46 scenarios (the S5 spike's 19, ties, graces and multi-track included) and the 29 Render Score inputs: notes (tick, key, velocity, length, ms), tempo, order and end equal except the documented differences (A12, A29, A38, P5, A42/A5, A52, A51); `playback/timeline-parity.test.ts` (orders, A36–A41) | the A10 implicit `repeatStart` (deferred, A29), the open "ending bar that opens the next repeat" decision; no browser or audio evidence |

## Phase 2 — Piano Visualizer, MIDI input & Practice (≈ 5 weeks)

- `piano-visualizer`: studio bottom panel + full-screen mode; hand colors.
- `midi-engine`: Web MIDI input (device picker, hot-plug, sustain), live key highlight, monitoring sound (latency check of `playNote` vs own sampler).
- `practice-core` + `/practice/[id]` view: listen / play-along / wait modes, hand selection with hand-split playback score (S7), loop, speed, correctness check, per-loop stats.
- S7 hand split (owner decision 2026‑11‑25, ADR-0002 A18): build the hand-split playback score of MUSIC_ENGINE.md §5.2 and verify one-hand practice audibly through the existing exit "One-hand practice plays only the other hand".
- Practice results: `PracticeSession` summaries in a local IndexedDB outbox, already in the final sync format (API.md §7a), plus local progress display. No account needed yet.
- Optional spike S8, MIDI guitar (Q21): only if hardware is available. It does not block the phase exit. The result goes to the owner for a decision on v1 scope.
- Guitar practice: listen/play-along with time/BPM/attempt stats, without correctness checking.
- Calibration screen (audio offset).
- WAV export (`exportAudio` + WAV encoder).

**Exit:**
- 60 fps on the reference laptop with a dense piano fixture; offset < 20 ms after calibration; MIDI highlight < 30 ms.
- Wait mode and evaluation pass the table tests.
- One-hand practice plays only the other hand.

## Phase 2M — Mobile audio/MIDI prototype (≈ 2 weeks, right after Phase 2)

Decided by the owner on 2026‑11‑21: the mobile prototype runs right after Phase 2, not at the start of Phase 8, so mobile risks are known early.

- Real iOS and Android devices with USB and BLE MIDI keyboards. Questions M1–M7 (MOBILE.md §6).
- It uses what Phase 2 produced (`midi-engine` contracts, `practice-core`, the audio-anchored clock, `piano-visualizer` geometry) and a minimal `ScoreView` bundle.
- Code lives in `spikes/mobile-*`: a throw-away Expo app outside the pnpm workspace, consuming the shared packages via workspace links or a local build. It is not the production `apps/mobile`.
- Scheduling: with one developer it runs sequentially before Phase 3 (+2 weeks). With two developers it runs in parallel with the start of Phase 3.

**Exit:**
- ADR‑0005 updated with the chosen audio option (A1/A2/A3) and visualizer option (V1/V2), the native modules list, the library approvals requested (Q18) and a go/no-go per mobile v1 feature.
- Any finding that affects shared packages (e.g. clock or contract changes) is fed back into the web plan before Phase 3 work depends on it.

## Phase 3 — Editor: tablature & notation (≈ 6–8 weeks)

- `editor-core`: commands with inverses, undo/redo, selection, caret, keyboard map; Zustand vanilla studio store.
- Tab entry, notation entry, durations/tuplets/dots/ties/rests, voices (1–4), techniques and effects, sustain pedal.
- A10/D1 implicit Playback Score `repeatStart` (moved from Phase 1 by ADR-0002 A58): reproduce MHD invariant 7's order in playback with cursor and audio in sync, without a synthetic repeat sign or alphaTab internals (A29's requirement); then the S5 parity test without the A29 exception.
- Bar and track operations: insert/delete bars, time/key signature, tempo (BPM) changes, repeats, sections, instruments, tunings, capo.
- Caret/selection overlay from `boundsLookup`; render scheduler with the fallback strategy chosen in S3; playback-stop/restore behaviour on edit.
- S3 edit-loop latency (deferred here by owner decision 2026‑11‑25, ADR-0002 A16): measure the real edit loop, with the real `editor-core` and RenderScheduler, under the unchanged ADR-0002 A9 method on the 300 × 8 reference document (`performanceDocument(300)`); evaluate a partial Render Score, off-main-thread conversion and MIDI regeneration on play, and/or an A9 fallback; report MIDI readiness and playback-position restoration separately. S3 closes only through an A9 pass or an A9-compliant fallback explicitly selected and accepted by the owner. *Phase 1 audit (2026-12-10, local on `phase1/s3-latency-audit`; `docs/audits/2026-12-10-s3-edit-loop-latency.md`):* Node stage timings only, not A9: on 300 × 8 the load path an edit triggers costs ≈ 3.1–4.3 s median per single-note edit, ≈ 83 % of it the pedal step of the `midiLoad` hook (quadratic); validation runs three times per load; the whole-sheet layout proxy alone exceeds 150 ms. Ranked candidates and the fallback alternatives are listed there for owner decisions; O1 (linear `applyPedal`, which also fixes the large-score failure F1) is merged (PR #65; audit §12: ≈ 0.69 s instead of ≈ 3.1 s per edit in Node); O2 (one validation per load) is merged (PR #66) and O3 was found not safely possible (audit §13: ≈ 0.62 s from edit to a loaded synthesizer in a same-process A/B); A browser benchmark of document load to first painted frame exists (audit §16, not A9; its probe and generation correlation are the starting point for the A9 edit measurement here). O4 (lazy Playback MIDI) is implemented in the PlaybackController under ADR-0008, Accepted (audit §14–§15; branch `phase1/lazy-playback-midi`, not merged): loads no longer build the Playback MIDI, the first Play does; O5–O7 are open. These are document-loading times in Node, not the A9 edit-to-painted-frame interval.
- Note audition (`playNote`), MIDI step entry.
- Local persistence: IndexedDB drafts (≤ 2 s), crash recovery, single-tab lock, "new composition" templates.

**Exit:**
- A user can create a 2-track (guitar + bass) song from scratch, play it and export GP7 without another tool.
- Undo/redo covers all commands.
- No data loss on reload or crash.

## Phase 4 — Accounts, library & cloud sync (≈ 4 weeks)

- Identity module (register/login/verify/reset), Sanctum SPA, profile and avatar (verified email required for uploads, API.md §1.1); auth/settings forms with React Hook Form + Zod.
- Library: compositions, folders, tags, search, trash (DATABASE.md, API.md §3–5).
- Document revisions (`If-Match`, revision kinds), server autosave cadence, conflict dialog, version history, named versions, thinning job.
- Client-side import flow with `POST /uploads` (originals retained); import warnings UI.
- Practice sync: Practice module, `/me/practice/*` endpoints, outbox flush, progress/goals/resume across devices, sync toggle, practice export/delete (ARCHITECTURE.md §6a).
- Object storage (managed S3 in prod; SeaweedFS locally), Horizon, rate limits, Sentry.
- **API contract validation (moved from Sprint 1):** add OpenAPI schema validation (`opis/json-schema` or an approved OpenAPI validator) and contract checks of API responses in Pest. Every Laravel response covered by `openapi.yaml` must be validated against the spec.
- **Compose `full` profile (moved from Sprint 1):** `api` (php-fpm 8.4 + Caddy) and `horizon` containers.

**Exit:**
- Editing in two browsers produces a conflict that can be resolved.
- Offline edits sync on reconnect.
- Contract tests validate all implemented endpoints against `openapi/openapi.yaml`.
- Policy tests for private data pass, including practice data never appearing in public/community responses.
- A practice session recorded offline on one browser appears on another after reconnect.
- Revision thinning is verified.

## Phase 5 — Piano Roll, recording & MIDI output (≈ 4 weeks)

- Piano Roll projection with quantised editing (MUSIC_ENGINE.md §8), sharing keyboard geometry with the visualizer.
- MIDI recording against the playback clock, with quantisation.
- MIDI device output scheduler in `midi-engine` (optional per track).

**Exit:**
- 8 bars recorded from a MIDI keyboard into a piano track can be edited in the piano roll and show correct notation.
- MIDI out drives an external synth with < 10 ms jitter.

## Phase 6 — Community (≈ 4 weeks)

- Publishing (visibility, license), public composition page (SSR, SEO, read-only player + visualizer + practice link).
- Profiles, user search, follows, likes, comments (one reply level), explore and following feed, tags, notifications.
- Moderation: reports, blocks, admin queue, takedown workflow; Terms of Service and privacy policy (legal review).
- Optional social sign-in (Q8). Access matrix enforcement for community actions (API.md §1.1, Q14) and anti-spam rules (new-account limits, link limits, duplicate detection, report auto-hide; API.md §10.1).

**Exit:**
- Public pages render server-side with < 1 s TTFB.
- The moderation flow is tested end to end.
- The ToS is live.

## Phase 7 — Hardening & Web v1.0 launch (≈ 3 weeks)

- Performance pass on large scores, accessibility audit (WCAG 2.2 AA chrome), UK i18n, security review, backup and restore drill, API load test.
- Direct Guitar Pro 7/8 verification of the GP7 export (moved from Phase 1 by ADR-0002 A58): the checklist in `packages/music-engine/fixtures/export/gp7/README.md`; until then no Guitar Pro compatibility claim.
- S4 Guitar Pro import evidence (owner decision 2026‑11‑25, ADR-0002 A17): independent GP3–GP8 import evidence from legally usable fixtures under OQ2/OQ3, before v1.0. Such fixtures are not guaranteed to exist; if none are available, the owner decides how Guitar Pro import is presented at launch. Missing GP evidence is not evidence of incompatibility.
- Node 26 patch update, dependency/license audit, notices page review.
- Personal data export (`POST /me/data-export`) and account deletion verified end to end.
- Onboarding, help and shortcut sheet, error-reporting UX.

**Exit:** v1.0 is released to production; runbooks exist in `docs/ops/`.

## Phase 8 — Mobile apps (≈ 6–8 weeks)

**8.0 Prototype re-check, ≈ 2–3 days.** The prototype ran in Phase 2M. Re-run M1–M3 and M5 on current Expo, React Native and alphaTab versions, because about 6 months will have passed. Update ADR‑0005 if results changed.

**8.1 Mobile v1 development:**
- `apps/music-worker` + server-side import endpoints (API.md §6) for the share sheet.
- Expo app: auth, library with offline cache, `ScoreView` (WebView, notation), playback per ADR‑0005, Piano Visualizer, MIDI via the native module, practice with synced progress (SQLite outbox), community.
- No port of the web editor (MOBILE.md §2).
- TestFlight / Play internal testing → store release.

**Exit:** apps are approved in both stores; crash-free sessions ≥ 99.5 % in beta; MIDI key → highlight < 30 ms on the reference devices.

## Phase 9 — Post-release (not scheduled)

### 9a. Learning system design (Q20)

A separate product and architecture design for MusicHub learning: course catalog, course/module/lesson hierarchy, curriculum builder, teacher roles, certificates and LMS-like features. It builds on the v1 practice data (`source`/`source_ref`, fragments, goals) without reworking it. It starts with its own specification and owner approval.

### 9b. Audio/AI phase (Q21)

Research and specification first, then implementation:
- Microphone pitch detection.
- Single note and chord recognition.
- Rhythm detection.
- Error detection.
- Comparison of the user's performance with the original part (MUSIC_ENGINE.md §11a).

AI features (separate spec) belong here too.

### 9c. Other deferred items

MIDI file import (Q4), MusicXML export (Q3), real-time collaboration, tablet editing on mobile, better SoundFonts (license review), printing/PDF.

## Dependencies between phases

```
P0 ─▶ P1 ─▶ P2 ─▶ P2M ─▶ P3 ─▶ P4 ─▶ P5 ─▶ P6 ─▶ P7 ─▶ P8 ─▶ P9
                    (P2M runs in parallel with P3 when two developers are available)
```

- P2 needs P1's clock and timeline. P3 needs P1's adapter and render controller, not P2.
- P2 and early P3 can overlap when two developers are available.
- P4 backend work (Identity, Library) can start in parallel with P3 once API.md §3–5 is frozen in `openapi.yaml`.
- P5 needs P2 (`midi-engine`) and P3 (`editor-core`).
- P2M needs P2. P8 needs P7 (web v1.0) and the P2M results (ADR‑0005).

---

## Sprint 1 — Foundation (2 weeks)

**Goal:** a clean, reproducible monorepo with an empty Next.js app, an empty Laravel API, local services, tests and CI. No music features, no UI components and no alphaTab (alphaTab arrives in Sprint 2, spike S1).

**Complexity:** S ≤ ½ day · M 1–2 days · L 3–5 days.

| ID | Title | Depends on | Complexity | Status (2026‑11‑22, `main` at `3e19d87`) |
|---|---|---|---|---|
| S1-01 | Monorepo initialisation | — | S | ✅ done |
| S1-02 | pnpm & Turborepo configuration | S1-01 | S | ✅ done: explicit workspace members without `apps/api`, pnpm catalog, turbo `codegen`/`test:e2e`/`inputs`/env; second run is a full cache hit |
| S1-03 | TypeScript & ESLint presets | S1-02 | M | ✅ done: tsconfig `react-library`/`nextjs`, ESLint 10 `react`/`next` layers, dependency-cruiser rules verified with probe violations (ADR‑0006 D1, D2) |
| S1-04 | Code formatting | S1-01 | S | ✅ done: Prettier, EditorConfig, Pint (`declare_strict_types`) |
| S1-05 | Next.js application skeleton | S1-03 | M | ✅ done: Next 16.4.6 Turbopack; SSR homepage shows `API: ok/unavailable` via the generated client |
| S1-06 | Laravel API skeleton | S1-01 | M | ✅ done: Laravel 13.43, PHP `^8.4` (locally `php84`, ADR‑0006 D3), API-only, `/api/v1/health`, problem details, Pest 5, Larastan level 8, Pint |
| S1-07 | Docker Compose services | — | M | ✅ done: PostgreSQL 18, Redis 8, Mailpit, SeaweedFS 4.54 (ADR‑0007) with idempotent bucket bootstrap `seaweedfs-init`. The `full` profile is deferred to Phase 4 |
| S1-08 | PostgreSQL & Redis integration | S1-06, S1-07 | M | ✅ done: pgsql, Redis cache/queue/session, `citext`/`pg_trgm`, health checks, S3 disk on SeaweedFS verified by a real Pest integration test (put/get/delete, presigned URL) |
| S1-09 | Test environments | S1-05, S1-08, S1-11 | M | ✅ done: Vitest (node/jsdom, v8), Pest on PostgreSQL `musichub_test`, Playwright with auto-started Next.js |
| S1-10 | GitHub Actions CI | S1-04, S1-09, S1-12 | M | ✅ done: first run on GitHub green (push to `main`, run 45060685119): `js` 37 s, `php` with PostgreSQL/Redis/SeaweedFS 51 s, `e2e` 45 s; total ≈ 1.5 min. PR trigger and red checks verified in S2-00 (see §S1-10 *Verification results*). ⚠️ **Open:** merge protection on `main` (no ruleset / required checks yet) |
| S1-11 | Base shared package (`music-model` skeleton) + boundary enforcement | S1-03 | S | ✅ done (only the `.` export; subpaths arrive with real content in Sprint 2) |
| S1-12 | OpenAPI contract & `api-client` codegen | S1-02, S1-06 | M | ✅ done: OpenAPI 3.1, openapi-typescript + openapi-fetch, deterministic codegen, drift check. **Note:** the Pest health test checks the response *shape* by hand; it is **not** OpenAPI/JSON Schema validation (that is a Phase 4 task) |
| S1-13 | Documentation structure & ADRs | — | M | ✅ done: README, ADR‑0000…0007, glossary, PR template, AGENTS.md |
| S1-14 | Node.js 26 LTS toolchain (Q12 resolved) | S1-01 | S | ✅ done |

**Summary:**
- Done: S1-01…S1-14.
- Deferred to Phase 4: the Compose `full` profile (API + Horizon containers) and OpenAPI schema validation of API responses.

**Remaining to close Sprint 1:**
1. ~~Add the SeaweedFS service, bucket bootstrap and Pest S3 integration test~~ (done).
2. ~~Push the branch and get a green CI run on GitHub~~ (done: merged to `main`, run 45060685119 green).

Sprint 1 is closed pending owner review.

**Non-blocking technical debt:**
- The health contract test is a hand-written shape check, not OpenAPI validation (→ Phase 4).
- ESLint peer exceptions for `eslint-plugin-react` / `eslint-plugin-jsx-a11y`, plus an explicit React version setting (ADR‑0006 D1). Re-check when the plugins support ESLint 10.
- The `openapi-typescript` peer exception for TypeScript 6 (ADR‑0006 D2).
- The standard Laravel queue migration is kept: `jobs` is unused with Redis, `failed_jobs` is used (DATABASE.md §3.14).
- PHP 8.4 must be invoked as `php84` on Herd machines (ADR‑0006 D3).
- Intermittent CI failure: the `php` job failed at "Start SeaweedFS and create the bucket" in runs [45061294454](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45061294454) and [45066980858](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45066980858). The cause is not established; the job logs need to be analysed and the fix is a separate task.
- Merge protection on `main` is not configured (see S1-10 *Verification results*); owner action in the GitHub repository settings.

### S1-01 Monorepo initialisation
- **Description:** root `package.json` (private, ESM, `packageManager: pnpm@12.21.0`, engines), `.nvmrc`, `engineStrict: true` in `pnpm-workspace.yaml` (pnpm 12 ignores `engine-strict` in `.npmrc` for the root project), `.editorconfig`, `.gitignore`, directory conventions (`apps/`, `packages/`).
- **Acceptance:** a clean clone + `nvm use` + `corepack enable` + `pnpm install` succeeds; wrong Node or pnpm versions fail fast.
- **Tests:** `pnpm install --frozen-lockfile` in CI.

### S1-02 pnpm & Turborepo configuration
- **Description:** `pnpm-workspace.yaml` lists `apps/web`, `apps/mobile`, `apps/music-worker`, `packages/*` (or `apps/*` + `!apps/api`). `turbo.json` tasks: `build`, `dev`, `lint`, `typecheck`, `test`, `test:e2e`, `codegen` with correct `dependsOn`/`outputs`/`inputs`. Remote cache disabled for now.
- **Acceptance:** `pnpm turbo run lint typecheck test` runs across all JS packages; a second run is a full cache hit; `apps/api` is not a workspace member (`pnpm ls -r` does not list it).
- **Tests:** CI runs turbo twice locally to verify caching (manual check); `pnpm ls -r --depth -1`.

### S1-03 TypeScript & ESLint presets
- **Description:** `packages/config` presets: `tsconfig/base.json`, `library.json` (exist), `react-library.json`, `nextjs.json`. ESLint layers: `base` (exists, incl. the alphaTab ban), `react` (react, react-hooks, jsx-a11y), `next` (`@next/eslint-plugin-next`). Add a dependency-cruiser config implementing ARCHITECTURE.md §3.1.
- **Acceptance:** each preset is used by at least one package in this sprint; ESLint rejects alphaTab imports outside `music-engine` and `any`; dependency-cruiser fails on a forbidden import (verified with a temporary probe file, then removed).
- **Tests:** `pnpm lint`, `pnpm typecheck`, `pnpm depcruise`.

### S1-04 Code formatting
- **Description:** Prettier config (exists; Markdown specs excluded on purpose), `format`/`format:check` scripts; Laravel Pint config (`pint.json`, Laravel preset) in `apps/api`.
- **Acceptance:** `pnpm format:check` and `composer format:check` (Pint `--test`) pass; CI fails on unformatted code.
- **Tests:** CI format steps.

### S1-05 Next.js application skeleton
- **Description:** `apps/web` with Next.js 16.4, App Router, Turbopack, React 19, TS via the `nextjs` preset, ESLint `next` layer. One server-rendered page that shows the API health status (`GET /api/v1/health`), with no design system. Environment config (`NEXT_PUBLIC_API_URL`), `.env.example`. No alphaTab, no studio.
- **Acceptance:** `pnpm --filter web dev` serves `/`; `pnpm --filter web build` succeeds; the page shows "API: ok/unavailable" without crashing when the API is down.
- **Tests:** typecheck, lint, Playwright smoke (S1-09).

### S1-06 Laravel API skeleton
- **Description:** `apps/api` as a standalone Composer project: Laravel 13, PHP 8.4, API-only (remove Vite/Tailwind/`package.json`/`resources/js|css`), routes under `/api/v1`, `GET /api/v1/health` (DB + Redis checks) per API.md §2a, problem-details exception rendering (API.md §1), Pest, Larastan (level ≥ 8), Pint, Composer scripts `lint`, `test`, `format:check`. Sanctum is **not** installed yet (Phase 4).
- **Acceptance:** `composer install && php artisan serve` (or Herd) serves `/api/v1/health`; JSON follows API.md; `composer lint` and `composer test` pass; no `node_modules` in `apps/api`.
- **Tests:** Pest feature tests for health `200` and `503` (Redis/DB unavailable simulated), and for the problem-details 404 format.

### S1-07 Docker Compose services
- **Description:** `infra/docker-compose.yml`: `postgres:18`, `redis:7.4` or `8` (Q13), `seaweedfs` (single node, S3 on 8333, ADR‑0007; replaces MinIO) + bucket bootstrap (`musichub-local`), `mailpit`. Healthchecks, named volumes, ports from `.env`. The optional profile `full` with `api` (php-fpm 8.4 + Caddy) and `horizon` is **deferred to Phase 4** and does not block Sprint 1. `infra/README.md` with start/stop/reset.
- **Acceptance:** `docker compose -f infra/docker-compose.yml up -d` gives healthy services; data persists across restarts; `down -v` resets.
- **Tests:** CI job (or manual) runs `docker compose config` validation; healthcheck status checked by a script.

### S1-08 PostgreSQL & Redis integration
- **Description:** Laravel `.env.example` for `pgsql`, Redis cache/queue/session drivers, S3 disk pointing to SeaweedFS (`AWS_ENDPOINT=http://127.0.0.1:8333`, path-style). First migration enables `citext` and `pg_trgm` (DATABASE.md §1.1). A separate test database `musichub_test`.
- **Acceptance:** `php artisan migrate` on a fresh compose stack succeeds; health reports both checks `ok`; `php artisan queue:work` connects to Redis; a test file can be put to and read from the S3 disk.
- **Tests:** Pest: migration test asserting the extensions exist; health integration test against real services.

### S1-09 Test environments
- **Description:** Vitest preset in `packages/config` (node + jsdom variants, coverage via v8) used by `music-model`; Pest uses PostgreSQL (not SQLite) with `RefreshDatabase`; Playwright in `apps/web` with one smoke test, starting the Next.js server automatically.
- **Acceptance:** `pnpm test` runs Vitest in every package that has tests; `composer test` runs Pest against `musichub_test`; `pnpm --filter web test:e2e` passes headless in Chromium.
- **Tests:** the suites themselves; a deliberately failing assertion makes the command exit non-zero (checked once).

### S1-10 GitHub Actions CI
- **Description:** `.github/workflows/ci.yml` on PR and `main`, with concurrency cancel.
  - Job `js`: Node from `.nvmrc`, corepack, pnpm cache, `pnpm install --frozen-lockfile`, `format:check`, `turbo run lint typecheck test build`, depcruise, codegen drift check (`git diff --exit-code`).
  - Job `php`: `shivammathur/setup-php` 8.4, Composer cache, Pint `--test`, Larastan, Pest with `postgres:18` and `redis` services, plus SeaweedFS started from `infra/docker-compose.yml` for the S3 integration test.
  - Job `e2e`: Playwright smoke (Chromium) after `js`.
- **Acceptance:** all jobs are green on a PR. A lint error, a failing test and a codegen drift each make CI red (verified on a throw-away branch). Runtime < 10 min.
- **Tests:** the workflow itself; `actionlint` locally (optional).
- **Verification results (S2-00, 2026‑11‑22).** All runs below were triggered by `pull_request` on the throw-away branches `ci/verify-red-checks` (PR #1) and `ci/verify-red-checks-2` (PR #2).

  | Scenario | Commit | Run | JS | PHP | E2E |
  |---|---|---|---|---|---|
  | Neutral PR | `08b6b32` | [45064056816](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45064056816) | success | success | success |
  | A. Lint failure | `70068df` | [45065440359](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45065440359) | failure (`@typescript-eslint/no-explicit-any`) | success | skipped |
  | Revert A | `b643a0b` | [45065762506](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45065762506) | success | success | success |
  | B. Test failure | `8b3b9bc` | [45066120753](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45066120753) | failure (Vitest assertion) | success | skipped |
  | Revert B | `75ce9b4` | [45066667253](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45066667253) | success | success | success |
  | C. Codegen drift | `6131bd0` | [45066980858](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45066980858) | failure (codegen drift check) | failure (SeaweedFS start; unrelated to the OpenAPI change, see technical debt) | skipped |
  | Revert C | `1fa26ce` | [45067148932](https://github.com/volodymyraupqode-debug/musichub/actions/runs/45067148932) | success | success | success |

  - **Confirmed:** CI runs on pull requests; a lint error, a failing test and a codegen drift each turn the `js` job red at the expected step; a red `js` is not masked by a green `php`; `e2e` is skipped when `js` fails (`needs: js`). Runtime ≈ 1.5 min.
  - **Not confirmed — merge protection.** At verification time `main` had no ruleset or branch protection with required checks. PR #1 was merged before its CI run finished, and PR #2 was merged after the run on its last commit was green (PR #1 added only a README comment, removed again by the S2-00 results change; PR #2 contained only probe/revert pairs and left the `main` tree unchanged). CI therefore detects errors but does **not block merging** until the owner configures a GitHub ruleset for `main` (pull request required; required checks JS, PHP and E2E, all three, because a skipped `e2e` counts as passing).

### S1-11 Base shared package (`music-model` skeleton) + boundary enforcement
- **Description:** `packages/music-model` with the `library` tsconfig, ESLint base, Vitest, `build` (tsc), subpath export layout (`.`, `./schema`, `./timeline`, `./contracts`) and only the public constant `MHD_FORMAT = 'musichub'` / `MHD_SCHEMA_VERSION = 1`. The real schema comes in Sprint 2. `apps/web` imports it once to prove the wiring. dependency-cruiser rules are active in CI.
- **Acceptance:** `pnpm --filter music-model build test` passes; web build consumes it; depcruise forbids `music-model → react|@coderline/alphatab|dom`.
- **Tests:** one unit test of the exported constants; depcruise probe.

### S1-12 OpenAPI contract & `api-client` codegen
- **Description:** `openapi/openapi.yaml` (3.1) with `info`, servers, the problem-details schema and `GET /health`. `packages/api-client` generated with `openapi-typescript` + a thin `openapi-fetch` wrapper. Turbo `codegen` task; generated output is committed. A Pest test checks the health response shape by hand (OpenAPI schema validation follows in Phase 4).
- **Acceptance:** changing the spec and running `pnpm codegen` updates types; the web health page uses the generated client; CI fails on drift; the Pest health test fails if the health JSON shape deviates (a hand-written shape check, not OpenAPI validation; full validation is a Phase 4 task).
- **Tests:** `pnpm codegen && git diff --exit-code`; Pest health shape test.

### S1-13 Documentation structure & ADRs
- **Description:**
  - `docs/adr/0000-template.md`.
  - ADR‑0001…0003 accepted (monolith + Composer API, MHD, snapshot sync); ADR‑0005 accepted (Expo native-first; WebView only for notation; audio/visualizer placement left open for the Phase 2M prototype); ADR‑0004 proposed until spike S1. ADR‑0006 records the approved library list (PROJECT_SPEC §5.1–5.2).
  - Root `README.md` titled **MusicHub**, with the product description (PROJECT_SPEC.md §1), quick start and a link to AGENTS.md.
  - `docs/glossary.md` (EN/UK music terms).
  - `.github/pull_request_template.md` (AGENT_RULES §10 checklist).
  - The AGENTS.md commands section updated with real commands.
- **Acceptance:** every ADR follows the template and links the spec sections; AGENTS.md commands work as written.
- **Tests:** markdown link check (e.g. `lychee` in CI, optional).

### S1-14 Node.js 26 LTS toolchain
- **Description:** Node 26.13.1 in `.nvmrc`; `engines.node` `>=26.13.0 <27`; pnpm 12.21.0 via `packageManager`; CI uses `actions/setup-node` with `node-version-file: .nvmrc` plus `pnpm/action-setup` (reads `packageManager`) (S1-10); `@types/node@26` where Node types are needed. Never use Current/odd Node releases. Node 25+ no longer bundles Corepack, so install it with `npm i -g corepack` before `corepack enable`.
- **Acceptance:** `pnpm install` fails on Node ≠ 26 (`ERR_PNPM_UNSUPPORTED_ENGINE`, verified on 22.23.2); all Sprint 1 checks pass on Node 26; a dependency whose `engines` excludes Node 26 is rejected.
- **Tests:** `node -v` in CI logs; full CI.

**Sprint 1 Definition of Done:**
- A clean clone, a short README section and three commands give a running web page showing `API: ok` backed by PostgreSQL + Redis in Docker.
- CI enforces lint, format, types, tests, boundaries and codegen drift.
- No music code exists yet.

## Sprint 2 — Spikes & model draft

**Goal:** answer the Phase 0 spike questions (MUSIC_ENGINE.md §10, S1–S7), draft MHD v1 in `music-model` with hand-written fixtures, collect legally usable import fixtures, and record the results in ADR‑0002 and ADR‑0004 (Phase 0 scope above). Design tokens are not part of Sprint 2 (Phase 1, decision C1).

**Status (2026‑11‑25):** in progress. Done: S2-00…S2-07. Done through fallback selection: S2-08 (S6, owner decision 2026‑11‑25). Partly done: S2-09 (MusicXML part), S2-10 (measured; target not met for large scores). Done: S2-12 (PR #19). TBD: S2-11, S2-13. Spike ids S3–S7 (MUSIC_ENGINE.md §10) are kept in the technical docs; task ids and spike ids differ (S2-06 = S5, S2-07 = S7, S2-08 = S6, S2-09 = S4, S2-10 = S3).

Done research spikes do not by themselves meet the Phase 0 exit criteria (§Phase 0 *Exit*). The three exit criteria are met (S6 through the accepted fallback, 2026‑11‑25; spike results recorded by S2-12), and under the Q0 rule (§Phase 0, owner decision 2026‑11‑25) every unmet §10 spike now has a recorded owner disposition; S7's (2026‑11‑25, ADR-0002 Amendment 8) places the sustain pedal in Phase 1 and the hand split in Phase 2. Phase 0 was declared complete by the owner on 2026-11-25 (§Phase 0). S4's disposition is recorded (2026‑11‑25, ADR-0002 Amendment 7): S2-09 stays partly done (14 of 20 files, MusicXML only, no GP3–GP8); the importer and MusicXML work move to Phase 1, independent GP3–GP8 evidence to Phase 7. S5's disposition is recorded (2026‑11‑25, ADR-0002 Amendment 5); its parity criterion moves with the Phase 1 work. S3's disposition is recorded (2026‑11‑25, ADR-0002 Amendment 6): S2-10 stays partly done (< 150 ms not met on large scores, no fallback selected) and the gap moves to Phase 3.

| ID | Title | Depends on | Status | Result / scope |
|---|---|---|---|---|
| S2-00 | CI pull-request verification | Sprint 1 | ✅ done (PR #1, #2, #3) | PR trigger confirmed; JS, PHP and E2E green on a neutral PR; a lint error, a failing test and a codegen drift each turn `js` red (runs in §S1-10 *Verification results*). Open: merge protection on `main` (ruleset not enforced) and intermittent SeaweedFS start failures (technical debt, §Sprint 1) |
| S2-01 | Spike workspace infrastructure | S2-00 | ✅ done (PR #4) | `spikes/*` workspace glob and `spikes/README.md`; catalog entries `@coderline/alphatab` 1.9.0 and `zod` 4.6.7; ESLint preset `@musichub/config/eslint/spike` (alphaTab allowed only in `spikes/`); dependency-cruiser rules for spikes and the `exclude` fix that restored checks on `node_modules` targets; import boundaries verified with probes |
| S2-02 | MHD v1 schema and validation | S2-01 | ✅ done (PR #5) | Strict Zod schemas and types in `packages/music-model`; UUIDv7 document id and 12-character base62 element ids; `validateDocument` with the cross-field invariants of MUSIC_ENGINE.md §3.3; JSON Schema `json-schema/mhd-v1.schema.json`; `fixtures/v1/` reserved and documented; versioning rule (every structural change bumps `schemaVersion` after the first public release or saved document). Follow-up D1: `drumTechnique` replaces `drumArticulation` |
| S2-03 | Hand-written MHD v1 fixtures | S2-02 | ✅ done | `packages/music-model/fixtures/v1/`: `guitar-basic`, `piano-grand-staff`, `band-repeats` (`.mhd.json`), original synthetic content, each valid with zero issues. Sidecars `<name>.expected.json` hold the validation result and structural counts only (D4); `src/fixtures.test.ts` imports both as JSON modules (D3) and runs negative mutations. Conventions O1–O5 in `fixtures/v1/README.md` |
| S2-04 | Spike S1: alphaTab 1.9.0 in Next.js 16 + Turbopack | S2-01 | ✅ done | `spikes/s1-turbopack`; report `docs/spikes/s1-turbopack.md`. Turbopack setup works without the webpack plugin: Turbopack-bundled workers, audio worklet from `core.scriptFile`, playback cycle, `display.resources` themes. Chromium (dev + prod) and Playwright Chromium/WebKit checked automatically; Safari and Firefox passed manual checks by the owner, including audible playback. ADR-0004 accepted with documented limitations. Spike kept until the end of Sprint 2. Import fixtures for S4 are a separate task after OQ2 |
| S2-05 | Spike S2: MHD → alphaTab, Strategy A vs B | S2-03, S2-04 | ✅ done (PR #10, #11, #12, #13) | `spikes/s2-mhd-to-alphatab`; report `docs/spikes/s2-mhd-to-alphatab.md`. Both strategies convert all 3 canonical, 10 synthetic and a 300 × 8 document with identical facts, MIDI notes and layout; shared alphaTab losses documented. Recommendation: A (direct model + `finish()`) with B (alphaTex) as test oracle; median 55–63 ms vs 105–121 ms for 300 × 8. Owner decisions Q-A…Q-E taken; ADR-0002 Amendment 1 records Strategy A, the diagnostics contract and separate Render and Playback Scores (PR #12, #13). Follow-up (Q-D/Q-E): `Bar.ottava` defined as a display-only bar octave line, positioned `MasterBar.fermatas` replace `fermata: true` (MHD v1, no version bump) |
| S2-06 | Spike S5: timeline parity | S2-05 | ✅ done (PR #14) | `spikes/s2-mhd-to-alphatab/src/timeline`; report `docs/spikes/s5-timeline-parity.md`. Independent MHD playback-order and MIDI-event prototype compared with alphaTab 1.9.0 `MidiFileGenerator` on the Playback Score: 17 of 19 golden scenarios at 100 % note-on, note-off and tempo parity. Open decisions for the owner at the time: D1 (repeat end after an earlier repeat), D2 (skipped closing bar), half-open hi-hat key (MHD 42, alphaTab 46), the [CONV] conventions. **Decided 2026‑11‑25** (ADR-0002 Amendment 5): D1-a, D2-a, H-a, [CONV] 1–3 adopted, at most one segno and one coda; default dynamic open (Phase 1). The pass criterion (100 % note-on parity) is not met until the Phase 1 parity tests pass under these rules |
| S2-07 | Spike S7: playback-score variants | S2-05 | ✅ done (PR #15) | `spikes/s2-mhd-to-alphatab` (`src/playback-variants`, `e2e`); report `docs/spikes/s7-playback-score-variants.md`. alphaTab 1.9.0 has no native API to play a Score other than the rendered one; a hook on the public `midiLoad` event that rewrites the MIDI with the Playback Score passed all automated criteria in Node (time axis, content, cursor beats, offline mute/solo) and with the real `AlphaTabApi` in Playwright Chromium and WebKit. Owner decision: keep the Render/Playback separation and the hook, with the constraints in ADR-0002 Amendment 2 (A7–A8); the fallback is not implemented. Manual browser verification by the owner passed, no issues observed (report §8). Sustain pedal and hand split not covered. **Owner disposition 2026‑11‑25** (ADR-0002 A18, Option B1): Phase 1 verifies sustain-pedal playback (§5.2 pedal variant if needed), Phase 2 builds and audibly verifies the hand split. S7 criterion not met |
| S2-08 | Spike S6: audio clock accuracy | S2-04 | ✅ done through fallback selection (owner decision 2026‑11‑25; the 10 ms target is not met; PR #16, offline replay `9b21fe8`) | `spikes/s6-audio-clock`; report `docs/spikes/s6-audio-clock-accuracy.md`; raw data `spikes/s6-audio-clock/data/raw`. **Done:** 18 automated runs measuring alphaTab `playerPositionChanged` against the browser's audio-frame clock (Playwright Chromium and WebKit, headless): p95 anchor jitter < 10 ms in Chromium 9/9 runs (0.24–0.76 ms at 10 ms); in WebKit above 10 ms at the default 10 ms in 3 of 4 speed-1.0 runs (up to 14.37 ms) and below 10 ms at 0 ms (5.79–8.87 ms). `currentTime` excludes `playbackSpeed`; the score position comes from `currentTick` (MUSIC_ENGINE.md §5.1 note). ADR-0004 addendum *Deferred*. **Not verified:** real audio output latency and jitter (no loopback), Safari on a real device, Firefox. These measurements are not part of the current scope (owner decision 2026‑11‑24). **Fallback accepted 2026‑11‑25** (ADR-0004 Addendum 2, MUSIC_ENGINE.md §5.1): audio-anchored interpolated clock, score time `currentTime × playbackSpeed` with `currentTick` tracked separately, slew below 30 ms at 10 %, snap at 30 ms or more, interval 0 for WebKit/Safari and 10 elsewhere, no extrapolation before the first main-playback anchor; evidence `spikes/s6-audio-clock/REPLAY.md`; limitations as in ADR-0004 Addendum 2; to be implemented and verified in Phase 1 |
| S2-09 | Spike S4: import fidelity | S2-05, import fixtures | 🟡 partly done (MusicXML part; criterion not met; PR #17) | `spikes/s2-mhd-to-alphatab` (`src/import`, `fixtures/import`); report `docs/spikes/s4-import-fidelity.md`. Criterion unchanged (MUSIC_ENGINE.md §10: 20 public-domain/own GP3–8 and MusicXML files → MHD → GP7, coverage matrix) and **not met**. **Done:** 14 original hand-authored MusicXML fixtures (13 distinct contents + 1 compressed `.mxl`; synthetic own work, SHA-256 in `SOURCES.md`); spike alphaTab → MHD converter with explicit losses; coverage matrix for import (verified against independent intent), MHD and GP7 round trip (alphaTab on both sides). Deviations: D.S. al Coda → Dal Segno, no-break spaces in part names, grace timing from `steal-time-previous`; tenuto and slur not in MHD v1; GP7 round trip turns non-guitar staves stringed. **Not evaluated:** GP3, GP4, GP5, GP6/GPX, GP7, GP8 — no independent legally usable fixtures (a test-data gap, not evidence of incompatibility); an open gap that can be closed later if legal files appear. **Owner disposition 2026‑11‑25** (ADR-0002 A17, Option 2): Phase 1 owns the production importer, coverage matrix, MusicXML golden round-trip tests and the recorded findings; Phase 7 owns independent GP3–GP8 evidence before v1.0. Status unchanged: criterion not met |
| S2-10 | Spike S3: edit-loop latency | S2-05 | 🟡 partly done (measured; target not met for large scores, no fallback selected; PR #18) | `spikes/s2-mhd-to-alphatab` (`src/edit-loop`, `e2e/edit-loop*`); report `docs/spikes/s3-edit-loop-latency.md`; raw data `data/edit-loop`; ADR-0002 Amendment 3 (numbers and criterion A9). Edit command → next frame, Playwright Chromium / WebKit (median / p95): 8 × 4 16 / 22 and 27 / 79 ms (< 150 ms met); 50 × 8 84–98 / 147–185 and 114–169 / 245–558 ms (borderline / missed); 300 × 8 535 / 726 and 619 / 1312 ms (missed). No §6 fallback and no measured combination (best: render window + no MIDI, 244 / 352 ms) reaches < 150 ms on 300 × 8; none selected. Position restore after an edit during playback works (within 1 tick). **Acceptance criterion** (owner decision 2026‑11‑24, ADR-0002 A9): edit command received → first painted frame with the edited notation visible, p95 < 150 ms over ≥ 100 single edits in ≥ 2 sessions per reference environment, on `performanceDocument(300)`; MIDI readiness and position restore reported separately. **Status under A9: target not met, no fallback selected**; the historical runs above are lower bounds (no scheduler, no painted-frame confirmation) and cannot establish a pass. **Open at the time:** unmeasured options for large scores (partial Render Score, off-main-thread conversion, MIDI only on play) and new A9-conformant measurements for any future pass claim. **Owner disposition 2026‑11‑25** (ADR-0002 A16, Option B + D): the gap is placed in Phase 3 (real `editor-core` + RenderScheduler, unchanged A9, 300 × 8); Phase 1 must keep those three options feasible. Status unchanged: target not met |
| S2-11 | TBD | — | ❔ TBD | Not defined yet |
| S2-12 | Phase 0 evidence consolidation and exit-criteria audit | S2-04…S2-10 | ✅ done (PR #19) | Findings-only: ADR-0002 Amendment 4 records the S2, S4 and S5 results and indexes every Phase 0 spike result; MUSIC_ENGINE.md §10 results table; Phase 0 exit checklist (§Phase 0 *Exit status*); clean-clone check; AGENTS.md status. No decision, criterion or spike status changed |
| S2-13 | TBD | — | ❔ TBD | Not defined yet |

A numbering for S2-03…S2-13 was proposed in the Sprint 2 planning audit (2026‑11‑22). S2-00…S2-10 are confirmed by the owner (S2-07…S2-10 on 2026‑11‑24); S2-11…S2-13 get a scope when the owner approves them.

**Decisions taken for S2-03:** D3 native JSON module imports (`with { type: 'json' }`, no `@types/node`); D4 sidecars with validation result and structural counts only (playback order follows with the Phase 1 timeline).

**Decisions taken for S2-09 (spike S4, import fixtures), 2026‑11‑24:** OQ2 and OQ3 were raised in the Sprint 2 planning audit (2026‑11‑22) and are recorded here so they no longer exist only in conversation history.
- **OQ2** — *question:* should Guitar Pro 8 be bought for GP7/GP8 fixtures, and where can legally usable GP6 `.gpx` files come from? *Decision (owner): options B + D.* No Guitar Pro purchase and no paid software. GP3–GP5 may come from TuxGuitar exports, but only for formats and versions TuxGuitar is verified to *export* (opening a format is no proof). MusicXML comes from original, hand-authored fixtures (own work, labelled synthetic) and from public-domain sources such as OpenScore, each file's provenance and licence verified individually. GP6–GP8 stay **not evaluated** unless independent, legally usable files are found; alphaTab's own `Gp7Exporter` output is never independent GP7 reference data. S2-09 does not claim GP3–GP8 coverage.
- **OQ3** — *question:* may files from alphaTab's test-data repository be used? *Decision (owner): no*, unless the provenance and licence of each file are independently verified and the owner approves it; for S2-09 they are not approved.
- External tools and downloads (TuxGuitar, MuseScore, public-domain files) need the owner's approval before installation or download.

**Open decisions:**
- Document id ownership (client UUIDv7 as composition id) and a UUIDv7 generator: before Phase 1, not blocking S2-03.

**Open infrastructure items:** enforce the GitHub ruleset for `main` (owner action); root cause of the SeaweedFS start failures in the `php` job.
