# Phase 1 exit audit (2026-12-11)

- **Baseline:** `main` = `origin/main` = `5758659` (PR #68 merged), clean; branch `phase1/exit-audit`.
- **Source of truth:** ROADMAP.md §Phase 1 *Exit* (unchanged by this audit) and the Phase 1 deliverables
  listed above it, with the owner decisions in ADR-0002, ADR-0004 and ADR-0008.
- **Recommendation:** **NOT READY — IMPLEMENTATION BLOCKERS REMAIN** (§5). Exit criteria also need
  external validation and owner decisions that this repository cannot supply.

Status words: **verified** (the evidence proves the criterion as written), **partially verified**
(some of it proven; the missing part named), **not verified** (no evidence), **blocked** (waits for
an owner decision or an external resource), **deferred** (assigned to a later phase by a recorded
decision).

## 1. Exit criteria (ROADMAP.md §Phase 1 *Exit*)

| # | Criterion | Implementation (owner) | Tests and what they prove | Evidence | Status | Remaining action | Phase |
|---|---|---|---|---|---|---|---|
| E1a | Fixtures import, render and play correctly in **Chrome** | `importScore`, `toAlphaTab`, `PlaybackController`, `createBrowserPlayback` (music-engine); `/studio/local` (web) | `studio-local.spec.ts` (MusicXML import, render, Play/Pause/Stop with clock, position and cursor advancing), `studio-local-gp7.spec.ts` (GP7 import, render, fingering glyphs, play/stop), `studio-local-audio.spec.ts` (audio-start states), `studio-local-large-pedal.spec.ts` (≈ 196 000-event score plays). They prove import, render and that audio positions advance; not that the sound is right | Playwright Chromium 159 locally and on GitHub Actions (`ubuntu-latest`, run 48647768176 for `f47e8ef`: E2E job green) | **partially verified** | a run in Google Chrome itself; a listening check of the played fixtures (A18); the owner to name which fixtures "fixtures" means (only some import fixtures run in a browser) | Phase 1 |
| E1b | … in **Firefox** | as E1a | the same specs in the `firefox` project | Playwright Firefox 159.0 locally and **now CI-verified**: the GitHub Actions E2E job (Chromium, Firefox, WebKit with a PulseAudio null sink) green on `main` since PR #63 (runs for `72bcf23`, `711f4f9`, `2621fbc`, `adb97cb`, `f47e8ef`) | **partially verified** | a Firefox release; a listening check | Phase 1 |
| E1c | … in **Safari** | as E1a | the same specs in the `webkit` project | Playwright WebKit 27.2 only (ADR-0004: not Safari) | **not verified** | a run in Safari (macOS); not possible from this environment without changing Safari's developer settings | Phase 1 (external) |
| E2a | **GP7** export opens in third-party apps | `exportGp7` (music-engine), Download action in `/studio/local` | `export/gp7.test.ts`, `gp7-round-trip.test.ts`, `fixtures.test.ts` (13 committed `.gp`, byte-checked), `studio-local-gp7.spec.ts` (download in three browsers). alphaTab's re-import is an internal round trip, not independent | one independent reader: **MuseScore 4.7.8** opened all 13 fixtures (2026-12-09, `fixtures/export/gp7/README.md`); **no Guitar Pro** (PROJECT_SPEC.md §2.1 targets GP7/GP8; OQ2: none purchased) | **partially verified** (opens in MuseScore; Guitar Pro unchecked) | opening the fixtures in Guitar Pro 7/8 with the README checklist, or an owner decision on what counts (open verification risk, ROADMAP) | Phase 1 (external) |
| E2b | **MIDI** export opens in third-party apps | `exportMidi` (music-engine) | `export/midi*.test.ts`, `midi-fixtures.test.ts` (14 committed `.mid`, byte-checked) | two independent readers, 2026-12-09 (`fixtures/export/midi/README.md`): **Apple AudioToolbox** (macOS 26.7.3) read all 14 exactly as intended; **MuseScore 4.7.8** opened all 14. No DAW, Windows or Linux reader; nothing listened to | **verified as written** (two third-party applications open every fixture); the earlier status table asked for a DAW as well | the owner to confirm that two readers suffice or to run the README's DAW checklist; there is no `/studio/local` MIDI download (a separate follow-up) | Phase 1 |
| E3 | Timeline parity tests (**S5**) pass | `buildTimeline`, `buildNoteEvents` (music-model, music-engine), `exportMidi` | `s5-parity.test.ts` (46 scenarios and 29 Render Score inputs: notes, tempo, order and end equal to the player's MIDI except documented differences), `timeline-parity.test.ts`, `score-end.test.ts`, `grace-timing.test.ts` — all green | Node only | **partially verified / blocked** | the D1 implicit `repeatStart` that ROADMAP's S5 bullet assigns to Phase 1 is deferred by owner decision A29 (A10): an owner decision is needed to implement it or to move it out of Phase 1; the open decision on an ending bar that opens the next repeat (refused by the timeline); no browser or audio evidence | Phase 1 (owner) |

## 2. Phase 1 deliverables (ROADMAP.md §Phase 1, the list above *Exit*)

| Deliverable | Status | Evidence / gap |
|---|---|---|
| `music-model`: MHD v1, `validateDocument`, IDs, tempo map, timeline, `NoteEvent`, `DerivedMeta`, migrations framework, JSON Schema export | implemented | `packages/music-model` (schema, `validateDocument`, `generateDocumentId`, `buildTimeline`, `deriveMeta`, `migrate`, `json-schema/mhd-v1.schema.json`); 467 tests |
| MHD v1 **final** | **not done (owner)** | MHD v1 is not declared stable; production saving stays unavailable (A24) |
| `NoteEvent` incl. **hand** | implemented | `NoteEvent.hand` with the A42 hand rule (`music-model/src/contracts/note-event.ts`); the hand-split *playback* is Phase 2 (A18) |
| templates | **missing** | no template code in `music-model` or the app |
| `music-engine`: `fromAlphaTab` import, `toAlphaTab` Render Score, Playback Score, `PlaybackController`, audio-anchored clock, lazy Playback MIDI | implemented | merged PRs #31–#37, #65–#67; ≈ 2 300 tests |
| `toAlphaTab` **export variant** | not separate | GP7 export uses the Render Score with the Playback channel plan (A44); no third variant |
| exports: GP7, MIDI | implemented | E2a, E2b |
| exports: **MHD**, **alphaTex** | **missing** | no `exportMhd`/alphaTex exporter; MHD export depends on MHD v1 final (A24) |
| theme mapping | partial | notation colours at creation (Q1–Q4); runtime `applyTheme` is later work |
| S3 architecture constraint (A16) | met | Render and Playback Score separate, validation once per load, lazy MIDI (ADR-0008); browser load benchmark (S3 audit §16). S3/A9 itself stays open for Phase 3 |
| S5 semantics work (invariants 14, 15, [CONV] 1–3, hi-hat exception, default dynamic) | implemented, except D1 | D1 implicit `repeatStart` deferred (A29) — see E3 |
| Web studio **view mode**: open a local file | partial | file input only; **no drag & drop** |
| … multi-track view | implemented | all tracks rendered (`allTracksRenderer`) |
| … track visibility, layout mode, zoom, A-B loop, metronome, count-in, mixer, speed (UI) | **missing** | the controller has speed and mix (`setSpeed`, `setTrackMix`), but `/studio/local` offers Play, Pause, Stop and the GP download only; no loop, metronome or count-in exists |
| transport | partial | Play/Pause/Stop; no seek control in the UI |
| Coverage matrix, round-trip goldens | implemented | `packages/music-engine/COVERAGE.md`; MusicXML golden import tests, GP7 round trip |
| S7 sustain pedal (A18) | implemented; **listening check outstanding** | playback-only pedal (P5) with Node and offline-synth evidence; the owner's audible check has not been recorded |
| S4 import work | implemented | importer, deviations and decisions A20–A22 (MUSIC_ENGINE.md §4.1a); independent GP3–GP8 evidence is Phase 7 |
| `/legal/notices` and attribution test | partial | page and light-theme check merged (PR #44); **dark-theme check** waits for `applyTheme`; **no legal review**; `/studio/local` stays unlinked |
| Design tokens, `packages/ui`, Storybook | implemented (foundation) | PRs #46–#53; only Button and Alert exist |

## 3. Architecture and invariants (checked against the code)

| Check | Result | How |
|---|---|---|
| alphaTab only in `packages/music-engine` | holds | ESLint ban in `@musichub/config/eslint/base`; `pnpm depcruise` 0 violations (404 modules) |
| No alphaTab type in public declarations | holds | `public-declarations.test.ts` emits the package's declarations in memory and finds no `@coderline/alphatab` in any file the entry reaches (with a negative control); it covers the new `RenderProgress` and `BrowserPlayback` additions; source-level checks in `import-score.test.ts` and `create-browser-playback.test.ts` |
| Render Score never plays; Playback Score separate | holds | hook fail-closed and deferred paths (`hook.test.ts`), A5/A7 tests, ADR-0008 silenced MIDI |
| PlaybackController lifecycle, lazy MIDI, failures | holds | `controller.test.ts` (71), `controller-offline.test.ts`, `lazy-slot.test.ts`; Playwright audio spec |
| Timeline, NoteEvents, tempo, time signatures, repeats, graces, pickups, end of score | holds (documented differences) | S5, timeline-parity, grace-timing, score-end suites |
| Pedal note-offs | holds (Node) | `pedal*.test.ts`, equivalence with the previous implementation; audible check outstanding |
| Transposition, fingering (A49), dynamics (A23) | holds (Node) | GP7/import tests, `COVERAGE.md` |
| Validation, migrations, freeze | holds | music-model suites; MHD v1 not declared stable (A24) |
| Deferred decisions kept | yes | A10 (A29), the ending-bar decision, rimshot on GM 40 (A6) stay open; nothing reopened |

No product code defect was found. **One test-reliability defect was found and fixed:** the first
full baseline run (`pnpm turbo run test --force`, all packages in parallel) failed one
music-engine test (2 315 passed, 1 failed); two further full runs and an isolated run passed. The
output kept only the summary, so the failing test is not named; a duration survey of the passing
runs found exactly three heavy tests left at Vitest's 5 s default timeout, all added by the O4
work: `score-end.test.ts` *every S5 scenario* (≈ 4.2–4.4 s), `controller-offline.test.ts` *every S5
scenario … before and after the first Play* (≈ 2.7 s) and *plays a repeat to the end …* (≈ 3.4 s).
They now carry explicit 60 s timeouts like the other heavy tests (no assertion changed). This is
the most likely cause, not a proven one.

## 4. Validation (this machine and CI)

**This machine (2026-12-11, branch `phase1/exit-audit`, after the fix below):** `pnpm format:check`
and `git diff --check` clean; `pnpm turbo run lint typecheck build` 28/28; `pnpm turbo run test
--force` 14/14 tasks (music-engine 2 316 passed, 7 gated benchmark tests skipped; music-model 467;
web 51; ui 61; design-tokens 50; api-client 2; S2 spike 677 + 4 skipped; S6 spike 32); `pnpm
depcruise` no violations (404 modules, 1 245 dependencies); `pnpm test:e2e` 207 passed and 3
skipped (the gated S3 browser benchmark, one per project) in Playwright Chromium, Firefox and
WebKit, plus the S1 spike's 2. Not run here: the PHP suite (`composer lint`, `composer test`; no
PHP changes; green in CI).

**GitHub Actions (read through the public API):** all three jobs (JS, PHP, E2E) green for the
current `main` head `5758659` (run 48667996187) and for PRs #63–#67; PR #62's run failed in the S1
spike's Playwright smoke and the next run passed.

**CI enforcement** (`.github/workflows/ci.yml`): format, codegen drift, lint, typecheck, build, unit
tests (all packages; `@musichub/ui` in the E2E job's browser runner), depcruise, PHP (Pint,
Larastan, Pest with PostgreSQL, Redis and SeaweedFS), Playwright e2e in Chromium, Firefox and WebKit
with a PulseAudio null sink, and the S1 spike's Playwright smoke. **Not in CI:** the gated
benchmarks (`S3_BENCH`, `S3_LAZY_*`, `S3_BROWSER_BENCH`) — measurements, not checks; any external
application; listening.

**Test kinds:** most engine tests use alphaTab's real generator and offline synthesizer; the
controller tests also use a fake alphaTab API (its MIDI from alphaTab's real generator, its player
answers delivered by the test); Playwright runs the production build in real browser engines.
External: MuseScore 4.7.8 and Apple AudioToolbox (2026-12-09, by the procedure in the fixture
READMEs). Manual, never performed: Guitar Pro, Google Chrome, Firefox release, Safari, listening.

## 5. Classification

**A. Implementation blockers (Phase 1 deliverables that do not exist).** Not fixed here: each is
feature work with its own design and owner decisions, and together they are a body of work, not a
hardening change.
1. Web studio view mode: drag & drop, track visibility, layout mode, zoom, A-B loop (Selection
   API), speed and mixer controls, metronome, count-in, a seek control.
2. Exports: alphaTex; MHD (also needs MHD v1 final, A24).
3. Templates.
4. The D1 implicit `repeatStart` (S5 bullet) — deferred by A29: needs an owner decision either way.

**Confirmed documentation defects (fixed in this PR).** ROADMAP's Phase 1 status paragraph stated in
the present tense facts that later merges changed ("No `PlaybackController` exists yet, so no app
plays a score"; "Firefox is not run"; "Exit criterion 1 is not met"), and the *Exit status* table
(2026-12-07/09) recorded Playwright Firefox as not CI-verified and E2b as "not verified" without the
two-reader evidence. The table now points to this audit and the sentences are marked as history.

**B. Evidence gaps (external validation).** Google Chrome, a Firefox release and Safari runs of the
fixtures; a listening check (A18: sustain pedal, mute/solo, playback in general); Guitar Pro 7/8
opening the GP7 fixtures (or an owner decision under OQ2); optionally a DAW for MIDI; the
`/legal/notices` dark-theme run (needs `applyTheme`) and a legal review.

**C. Explicitly deferred.** S3/A9 edit-to-painted-frame (Phase 3, A16; only document load is
measured, S3 audit §16); the RenderScheduler and `editor-core` (Phase 3); hand split and
one-hand practice (Phase 2, A18); independent GP3–GP8 evidence (Phase 7, A17); MIDI file import
(post-v1).

**Owner decisions open:** MHD v1 final (A24); A10 / D1; the ending bar that opens the next repeat;
rimshot on GM 40 (A6); how GP7 compatibility is verified (OQ2); whether two independent readers
satisfy E2b; which fixtures E1 means.

## 6. Recommendation

**NOT READY — IMPLEMENTATION BLOCKERS REMAIN.** Phase 1's own deliverables (view mode, alphaTex and
MHD export, templates) are not implemented, and every exit criterion except E2b needs evidence or a
decision this repository cannot produce. What *is* ready: the engine (import, Render/Playback Score,
PlaybackController with lazy MIDI, clock, timeline, NoteEvents, GP7 and MIDI export) with green Node,
browser and CI suites.

**Next:** the owner decides whether the missing view-mode and export deliverables stay in Phase 1 or
move (a scope decision, not made here), decides A10/D1, and arranges the external checks above.
Phase 2 (Piano Visualizer, MIDI input, practice) and Phase 3 (editor-core, RenderScheduler, A9) should
not start on the assumption that Phase 1 is closed.

## 7. Update: Studio view mode (2026-12-11, branch `phase1/studio-view-mode`, not merged)

The owner kept the view-mode deliverables in Phase 1. Implemented (MUSIC_ENGINE.md §5 *Studio view
mode*; DESIGN_SYSTEM.md §6), with the evidence named there:

| Deliverable (§2) | Status now | Evidence |
|---|---|---|
| open a local file (drag & drop) | implemented | file input and drop anywhere on the studio; `studio-view-mode.spec.ts` (drop) |
| multi-track view, track visibility | implemented | `BrowserPlayback.setTrackView` (display only, no reload, no MIDI); `create-browser-playback.test.ts`, `studio-state.test.ts`, e2e (hide, refuse last, show all; score drawn without the track) |
| track order (display) | implemented | the same API; Move up/down and drag and drop; e2e (order in panel and score) |
| layout mode, zoom | implemented | `setLayout` (Page, Horizontal: alphaTab 1.9.0 has these two), `setScale`; horizontal scrolls in the score pane; e2e |
| transport | implemented | Play, Pause, Stop, Back to start; position, duration, current bar, seek, Go to bar (music-model timeline); e2e |
| speed | implemented | controller `setSpeed`; e2e (clock speed 0.5) |
| mixer | implemented | controller `setTrackMix` per MHD track on its playback channels (sharers reported); master volume `setMasterVolume`; e2e (state through the first Play); offline-synth tests of mute/solo/volume (existing) |
| A-B loop (Selection API) | implemented, **not** through alphaTab's Selection API | controller `setLoop` on alphaTab's `playbackRange` + `isLooping` with markers chosen by bar (selects, "at current bar"); validated; offline-synth test that the loop repeats; e2e (stays in bars 2–3) |
| metronome, count-in | implemented | controller `setMetronome`, `setCountIn` (alphaTab's own); offline-synth tests (clicks add energy; one bar before the score); e2e |

Not done in this update: selecting the loop by dragging over the notation (alphaTab's Selection
API highlight) — the loop is set by bar, which the timeline makes exact; no listening check of
any of it. Phase 1 remains **not ready**: alphaTex and MHD export, templates, the D1 decision and
the external checks (§5) are unchanged.

## 8. Update: alphaTex export (2026-12-11, branch `phase1/alphatex-export`, not merged)

The §2 row "exports: **MHD**, **alphaTex**" is now split:

| Deliverable (§2) | Status now | Evidence |
|---|---|---|
| alphaTex export | implemented | `exportAlphaTex` (MUSIC_ENGINE.md §4.6): MHD → Render Score → alphaTab 1.9.0's `AlphaTexExporter`; alphaTab's own `AlphaTexImporter` reads every text back and a field-by-field comparison with the Render Score refuses any difference. Refused: endings above 8, a natural harmonic at another fret than the note's, drum keys without a built-in kit piece. Reported: left-hand finger 0, spelling, slurs between voices or staves. Node: `alphatex.test.ts`, `alphatex-round-trip.test.ts` (every Render Score input and the export synthetic documents); browser: `/studio/local` *Download alphaTex file*, `studio-local-alphatex.spec.ts` (Playwright Chromium, Firefox, WebKit) |
| MHD export | **missing** | unchanged; depends on MHD v1 final (A24) |

Not verified: any alphaTex reader other than alphaTab 1.9.0 itself; Safari, Google Chrome or a
Firefox release. Phase 1 remains **not ready**: MHD export, templates, the D1 decision and the
external checks (§5) are unchanged.

## 9. Update: composition templates (branch `phase1/composition-templates`, not merged)

| Deliverable (§2) | Status now | Evidence |
|---|---|---|
| templates | implemented | `COMPOSITION_TEMPLATES` and `createDocumentFromTemplate` in `music-model` (MUSIC_ENGINE.md §3.4a): 16 templates, each generating a valid MHD document with zero validation issues; Node: `templates.test.ts` (model), `integration/templates.test.ts` (Render Score, GP7, MIDI, alphaTex and re-import, results pinned per template); browser: `/studio/local` *New composition…*, `studio-new-composition.spec.ts` (Playwright Chromium, Firefox, WebKit: every template opened in the Studio) |

Limits recorded, not defects of the templates: a new composition is not saved (MHD v1 is not
declared stable, A24); the GP7 export writes no track for the blank, piano and string-quartet
templates (A45); the alphaTex export refuses the string quartet while it has no notes (alphaTab
1.9.0's alphaTex reader gives an empty violin, viola or cello staff a default tuning). Phase 1
remains **not ready**: MHD export, the D1 decision and the external checks (§5) are unchanged.

## 10. Update: MHD v1 finalization audit (2026-12-12, branch `phase1/mhd-v1-finalization-audit`, not merged)

The MHD export deliverable now has a separate audit, `docs/audits/2026-12-12-mhd-v1-finalization-audit.md`:
confirmed guarantees, the owner decisions M1–M16 needed before the stability declaration (A24),
and a three-PR implementation plan. Nothing is implemented or declared by it; the MHD export row of
§2 stays **missing**, and Phase 1 remains **not ready**.

## 11. Update: MHD v1 format hardening (2026-12-12, branch `phase1/mhd-v1-format-hardening`, not merged)

The owner approved the MHD v1 decisions M1–M16 (with modifications to M5, M6 and M9; ADR-0002
Amendment 22). The first work package — the format rules in `validateDocument` and the recorded file
contract — is implemented. The MHD export row of §2 stays **missing** (writer, reader and Studio
export are the next two work packages), MHD v1 is not declared stable, and Phase 1 remains **not
ready**.

## 12. Update: MHD canonical writer and reader (2026-12-12, branch `phase1/mhd-canonical-writer-reader`, not merged)

The format hardening is merged (PR #73). The second MHD work package is implemented in `music-model`:
the canonical writer `serializeDocument` and the reader `parseDocument` (strict UTF-8, 50 MB limit,
`migrate()` as the only loading path, ids and extensions kept), with round-trip and determinism tests
and committed canonical goldens (MUSIC_ENGINE.md §3.4b). There is still no Studio MHD download or
open (WP3), so the MHD export row of §2 stays **missing**. MHD v1 is not declared stable, and Phase 1
remains **not ready**.

## 13. Update: Studio MHD integration (2026-12-13, branch `phase1/studio-mhd-integration`, not merged)

The canonical writer and reader are merged (PR #74). `/studio/local` now opens MusicHub files by
content (ids kept), downloads the open document as a canonical `.mhd.json` and offers "Save as copy"
(a new document id; the open score unchanged), with Playwright Chromium, Firefox and WebKit tests
(MUSIC_ENGINE.md §3.4b *Studio*). The MHD export row of §2 is therefore **implemented, not merged**;
it is not complete until the branch is merged and the owner declares MHD v1 stable (A24). Nothing is
saved. External browser, Guitar Pro and listening checks and the A10/D1 decision are unchanged, and
Phase 1 remains **not ready**.

## 14. Superseded status: final readiness audit (2026-12-15)

The Studio MHD integration is merged (PR #75). The consolidated status of every exit criterion and
deliverable now lives in `docs/audits/2026-12-15-phase1-final-readiness-audit.md` (baseline
`3a107ca`); the sections above are kept as history. In short: the MHD export row of §2 is implemented
and merged, pending the owner's MHD v1 declaration; Phase 1 remains **not ready** (one confirmed
Studio recovery defect, external validation, owner decisions).
