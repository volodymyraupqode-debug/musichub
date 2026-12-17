# Phase 1 closure decision package (2026-12-16)

- **Base:** `main` = `origin/main` = `d494b16` (PR #77). The final exit audit
  (`docs/audits/2026-12-16-phase1-final-exit-audit.md`) is commit `568e8fc` on
  `phase1/final-exit-audit`, not merged; this package is on `phase1/closure-preparation` (from
  `main`) and refers to that audit by commit.
- **Scope:** the Play/Pause reliability issue (fixed, §2–§3) and the owner decisions that remain
  (§4–§12). Nothing here declares Phase 1 complete or MHD v1 stable, changes the MHD format, the
  A10/D1 policy, the export contracts or the percussion mapping.
- **Evidence words:** *verified* = shown by code, a test or a measurement recorded here;
  *assumption* = stated but not shown; *recommendation* = this package's advice, not a decision.

## 1. Executive summary

- **The "Pause during startup" defect does not exist.** A traced reproduction (§2) shows the
  transport behaving correctly: alphaTab reported Playing, audio positions arrived, and then
  **alphaTab itself stopped at the end of the score** — before the test pressed Pause. The failing
  tests drove 2- to 4-second scores and, under parallel load, pressed Pause after the score had
  ended. The fix is in the tests (deterministic, no timing assumption); no product code changed.
  The startup window itself is covered by deterministic Node tests, two of them new.
- **Repeated evidence:** 0 failures in 90 + 165 + 75 + 40 repeated browser runs after the fix
  (§3), against 1 failure in 15 before it.
- **Reader evidence refreshed on today's files:** Apple AudioToolbox reads all 14 MIDI fixtures
  exactly as intended; MuseScore 4.7.8 opens all 14 MIDI and all 14 GP7 fixtures (§6, §7).
- **New finding for E1:** of the 14 legally usable import fixtures (`mx01`–`mx14`), **only `mx09`
  is opened in any browser test**; the others have Node evidence only (§5).
- **Phase 1 blockers remaining:** the real-browser runs and the listening check (external), and six
  owner decisions (§12). Recommendations below would let Phase 1 close with one small test task (the
  dark-theme attribution run) and the external campaign.

## 2. Transport race: root cause and fix

**Symptom (final exit audit §6).** `studio-local.spec.ts:30` (Firefox) failed with `paused`
expected and `stopped` received after Pause; the same family: `studio-view-mode.spec.ts:159`
(WebKit), and a 53 ms reading after Stop.

**Investigation (verified).** Temporary instrumentation (removed; not in any commit) logged every
alphaTab player-state event (with acceptance by the controller), the controller's Play, Pause and
Stop, and its MIDI loads. A probe repeating the test's steps under parallel load (Playwright, ten
workers) captured two failing runs in Firefox. Both show:

```
--- user Play
play audio=idle clock=stopped …           first Play: the Playback MIDI is prepared (ADR-0008)
midiLoad / midiLoaded                       the preparation's MIDI load
startPlayer                                 the player is asked to play
state 1 stopped=false                       alphaTab: Playing  → clock waiting, then playing
state 0 stopped=true                        alphaTab: stopped by itself (the end of the score)
--- user Pause
pause audio=idle clock=stopped              the attempt had already ended; Pause changes nothing
```

In one run the test had even seen `playing` before Pause. The fixture `mx09-multiple-parts` is one
4/4 bar at 120 bpm: **2.0 s** (4.0 s at the 50 % speed of the WebKit test; `band.gp`, used by the two
recovery specs, 4.0 s). At the end of the score alphaTab 1.9.0 stops the player and reports
`stopped`; the clock follows it to `stopped` at the start (MUSIC_ENGINE.md §5). Under load the gap
between the test's Play and Pause clicks exceeded the score's length.

**Classification:** a **test synchronization problem** — a hidden precondition (the score is still
playing when the test presses Pause) that a short fixture plus machine load violates. **Not** a
transport state bug and not an event-ordering bug: every event was in order and every transition
correct. The audit's hypothesis (Pause in the startup window gives `stopped`) was wrong for these
failures; the startup window is a separate path, checked below.

**The startup window (verified in Node, deterministic gates).** `controller.test.ts` already covers
Pause before and during the first Play's preparation (the player is never started; the next Play
reuses the preparation), Stop while preparing, an old preparation's answer after a newer one began,
and the end of the score ending the attempt. Added:
- *Pause in the startup window: the late preparation neither starts the player nor changes the
  clock; the next Play starts once* — the clock keeps the state it had before Play, so a cancelled
  start shows no transport change.
- *The score ends before a Pause*: the clock stays `stopped`, Pause changes nothing, the next Play
  starts a new attempt — the traced browser sequence, reproduced with the fake alphaTab API.

Product behaviour, stated for the owner: a Pause pressed **after** the score has ended leaves the
transport `stopped` at the start (the score ended). A Pause pressed **during** the startup window
cancels the start; the clock keeps its previous state (usually `stopped` at the current position).
Both are consistent with the controller contract; no change proposed.

**Fix (tests only).** `apps/web/e2e/support/endless-playback.ts` `loopWholeScore(page, bars)` turns
on the Studio's A–B loop over the whole score before Play, so playback cannot end by itself while
a test is about to press Pause or Stop — no waiting, no timeout, no timing assumption. Applied to the
four tests that play a 2–4 s score and then pause: `studio-local.spec.ts:31`,
`studio-view-mode.spec.ts:159`, `studio-local-failed-open.spec.ts`,
`studio-local-load-rollback.spec.ts`. Every assertion is kept. In the two recovery specs the loop
is now **enabled** before Play (it used to be set, not enabled, after Pause), so their session
snapshots and the rollback now also cover restoring an enabled loop — stronger, not weaker. Every
other Pause test plays the 24 s fixture.

**Related WebKit flake (S1 spike, `spikes/s1-turbopack/e2e/score.spec.ts`).** Not transport: after
a theme switch the test read the SVG colours as soon as alphaTab's render counter changed, before
the re-rendered parts were inserted (an empty read, 1 in 10 runs in WebKit). It now polls until the
condition it asserts holds (dark ink present, light ink gone) — the same condition, read when it can
be true.

## 3. Test evidence

| Run (Playwright `CI=1`, test build, no retries) | Before | After |
|---|---|---|
| `studio-local.spec.ts`, 5 repeats, 3 engines, default workers (audit) | Firefox `:30` 1 failure in 15 | — |
| `studio-local.spec.ts`, 10 repeats, 3 engines, default workers | — | **90 / 90** |
| `studio-view-mode.spec.ts`, 5 repeats, 3 engines | — | **165 / 165** |
| `studio-local-failed-open.spec.ts` + `studio-local-load-rollback.spec.ts`, 5 repeats | — | **75 / 75** |
| S1 spike `score.spec.ts`, WebKit alone, 10 repeats | 1 failure in 10 | — |
| S1 spike `score.spec.ts`, 20 repeats, Chromium + WebKit | — | **40 / 40** |
| Node `controller.test.ts` | 79 | **81** (2 new) |

**Saturation run, recorded honestly:** `studio-local.spec.ts` with **ten workers** and 8 repeats gave
7 failures — 6 in Firefox **before the changed steps** (the score never reached `ready` within 30 s,
or the settle wait timed out: the machine was saturated) and 1 in Chromium in the unchanged test
`:75` (a paused position of 500 ms instead of 598 ms: alphaTab moves the player back to the start
of the beat after Pause, MUSIC_ENGINE.md §5.1, and under that load the reading came late). These
are load failures outside the transport fix; at the worker count CI and the full suite use, every
run passed. `:75`'s paused-position assertion is a candidate for the same treatment if CI ever
shows it (not observed).

Full validation: §13.

## 4. A10 / D1 — implicit `repeatStart`

| | |
|---|---|
| Requirement | ROADMAP §Phase 1 (S5 bullet): "implement and verify the implicit Playback Score `repeatStart` for D1 (report a failure to the owner, no silent change of semantics)"; exit criterion E3 "Timeline parity tests (S5) pass" |
| Decisions | A10 (MHD invariant 7 kept: `\|: 1 2 :\| 3 4 :\|` plays `0 1 2 1 2 3 4 3 4 5`; the Playback Score *may* insert an implicit start); **A29** (deferred: the inserted start makes the Playback MIDI follow MHD, but alphaTab builds its cursor lookup from the Render Score before `midiLoad`, so cursor and audio diverge; no synthetic sign, no alphaTab internals); A37 (the MHD order is authoritative; the S5 criterion is not claimed for these scenarios) |
| Implementation (verified) | no implicit start in either Score; such documents play in alphaTab's order (`0 1 2 1 2 3 4 1 2 1 2 3 4 5`) with a playback warning; the timeline, NoteEvents and the MIDI export follow MHD |
| Files and tests | `packages/music-engine/src/playback/to-playback-score.ts`, `repeat-order.ts`; `s5-parity.test.ts` (scenario `repeat-end-after-repeat` documented as an exception), `timeline-parity.test.ts` |
| What is affected | only documents with a repeat end that has no own repeat start after an earlier repeat end (outside one ending group). How often such files occur in practice: **unknown** (assumption: rare; GP/MusicXML usually write explicit starts) |

**Options.**
1. **Close E3 with the documented exception (A29 stays).** Phase 1 accepts that these documents play
   alphaTab's order in the browser, with a warning, while MusicHub's timeline, MIDI export and
   NoteEvents follow MHD. A10 moves to a later phase (it needs MusicHub's own cursor/timeline
   control, e.g. with the Phase 3 RenderScheduler). *Compatibility:* none changes; MHD semantics stay.
   *Maintenance:* the exception stays in the parity suite.
2. **Implement A10 now.** Needs a way to keep cursor and audio in sync without a synthetic repeat sign
   or alphaTab internals — no such way is known (A29). A research task with an uncertain outcome.
3. **D1-b: adopt alphaTab's order as MHD semantics.** Changes invariant 7 (a format semantic) before
   the stability declaration; the timeline, the MIDI export and NoteEvents change for these
   documents; e.g. 23 played bars for 5 written in `|: 0 1 :| 2 :| 3 :| 4` (A37).
4. **D1-c: require an explicit `repeatStart`.** A new validation rule; importers would have to add a
   repeat start (changing the notation) or refuse such files.

**Recommendation:** option 1 — amend the S5 bullet and E3 to "S5 parity passes with the A29
exception", and move A10 to Phase 3. It keeps the Render/Playback Score separation and the authored
document intact and costs nothing now. **Blocks Phase 1** until decided (E3 as written).

## 5. E1 — fixture inventory

**What E1 refers to (verified wording; scope not broadened).** E1 says "Fixtures import, render and
play correctly in Chrome, Firefox and Safari" and names no files. The fixtures the roadmap defines
are the Phase 0 sets (ROADMAP §Phase 0 deliverables): the hand-written MHD v1 fixtures and the
"legally usable import fixtures (own or public-domain GP3–8 and MusicXML files)". Under OQ2/OQ3 no
GP3–GP8 import fixture exists; the import set is the 14 original MusicXML files
(`packages/music-engine/fixtures/import/musicxml/`, licences in `SOURCES.md`). "Import" applies to
these; the MHD fixtures are opened by the reader. The owner should confirm this reading (decision
E1).

| Fixture | Tests | Covers | Browser test today | Essential? |
|---|---|---|---|---|
| `mx01-notes-rests` | note and rest values, dotted, whole-measure rest | import, render, playback timing | none | yes |
| `mx02-meter-key` | 4/4→3/4→6/8, keys G→F→Am, accidentals | signatures, key changes | none | yes |
| `mx03-ties-tuplets` | ties across/within bars, triplets | ties, tuplet timing | none | yes |
| `mx04-voices-staves` | grand staff, two voices | staves, voices, piano | none | yes |
| `mx05-tempo-dynamics` | tempo 90→120 mid-bar, p/mf/ff | tempo map, dynamics in playback | none | yes |
| `mx06-articulations` | staccato, accents, tenuto, fermata | articulations (render), playback effects | none | yes |
| `mx07-repeats-navigation` | repeat with endings, segno, D.S. al Coda | playback order, cursor | none | yes |
| `mx08-guitar-tab` | TAB staff, string/fret, chord | tablature render, guitar playback | none | yes |
| `mx09-multiple-parts` | flute and cello | multi-track | **yes** (many specs) | yes |
| `mx10-grace-notes` | grace notes before/on the beat | grace timing | none | yes |
| `mx11-percussion` | GM drums | percussion render and sound | none | yes |
| `mx12-transposing` | B♭ clarinet | transposition (written vs sounding) | none | yes |
| `mx13-lyrics-slur` | lyrics, slur | lyrics render | none | optional (no playback meaning) |
| `mx14-compressed` | `.mxl` container of mx01 | container import | none | yes (import path) |
| MHD `band-repeats`, `guitar-basic`, `piano-grand-staff`, `notation-semantics` | the MHD v1 fixtures | reader, render, play | band-repeats, guitar-basic, piano (open); notation-semantics none | yes |

Also used in browser tests: `e2e/fixtures/attribution-12-bars.musicxml`, `guitar-and-piano.musicxml`,
`custom-drum.musicxml`, GP7 export fixtures `band.gp` and `synthetic-fingering.gp` (re-import).

**External validation needed for every essential row:** open, render, play in Google Chrome, a Firefox
release and Safari, and listen. **Minimum procedure:** for each browser, record its version and OS;
for each fixture: drop it on `/studio/local` (a production build, `pnpm build && pnpm --filter
@musichub/web start`), confirm the status line "… is ready to play", the track names, the notation
visible, Play → audible sound matching the expected content in `fixtures/import/expected/<name>.json`
(note order, tempo, repeats), Pause/Play/Stop; note any warning. Evidence: a table per browser in a
dated audit section. **Recommendation:** also add the 13 MusicXML fixtures and `notation-semantics`
to the Playwright suite (one parametrised spec: import, render, play, no errors) so the automated
browser evidence covers the same list — a small, cohesive test task.

**Blocks Phase 1:** the decision on the list does; the real-browser runs do.

## 6. OQ2 — GP7 export verification without Guitar Pro

| | |
|---|---|
| Requirement | E2a "GP7 export opens in third-party apps"; PROJECT_SPEC §2.1: the export targets GP7/GP8; OQ2: no Guitar Pro purchased; ROADMAP "open verification risk" |
| Implementation | `exportGp7` (Render Score → alphaTab's GP7 writer; A44–A48); `/studio/local` *Download Guitar Pro file* |
| Evidence (verified) | 14 committed fixtures byte-checked (`fixtures/export/gp7/`, `fixtures.test.ts`), GPIF structure tests, alphaTab re-import round trip (internal, not independent); MuseScore 4.7.8: the 2026-12-09 manual check covered 13 files (one fixture was added later; `synthetic-percussion.gp` changed after two defects it found were fixed); **re-run 2026-12-16 on all 14 current files: every file opens, exit code 0, no log errors, expected parts** (open-level only, not the note-by-note comparison of 12-09); gap audit: no open MusicHub defect (COVERAGE.md) |
| Not verified | anything in Guitar Pro 7 or 8 |

**Why MuseScore is not Guitar Pro (verified in the README):** MuseScore maps Guitar Pro's
instrument types to its own, drops staff views, ghost notes and drum techniques, pads pickups — its
results say nothing about Guitar Pro's reading, and Guitar Pro may reject or repair what MuseScore
accepts.

**Options.**
1. **The README checklist in Guitar Pro 7 or 8** by the owner or a trusted person with a licence
   (or a vendor trial, if one is available — not checked here). Closes E2a as written.
2. **Accept MuseScore + the internal round trip for Phase 1, and move the Guitar Pro check to Phase 7**
   (before v1.0, like A17's import evidence). E2a is reworded ("opens in an independent GP7 reader");
   the product must not claim Guitar Pro compatibility until the check is done.
3. **Other readers** (e.g. TuxGuitar, which reads older Guitar Pro formats; whether its release reads
   GP7 `.gp` files is not established here) — adds a second independent reader, still not Guitar Pro.

**Recommendation:** option 1 if any Guitar Pro access exists within reach; otherwise option 2 with
the explicit "no compatibility claim" condition. **Blocks Phase 1** until decided.

## 7. E2b — MIDI readers

| Reader | What it verifies (verified) | Result |
|---|---|---|
| **Apple AudioToolbox** (`MusicSequenceFileLoad`, macOS 26.7.3; `check/audiotoolbox-dump.swift` + `check/compare.py`) | the operating system's SMF parser reads resolution, tempo map, time and key signatures, track names, copyright, every controller and program change, every note (start, channel, key, velocity, length) and End of Track — compared exactly with the intended events in `<name>.expected.json`; negative controls fail as expected | 2026-12-09: 14/14 ok; **re-run 2026-12-16 on the current files: 14/14 ok** |
| **MuseScore 4.7.8** (`mscore -o x.mscx x.mid`) | a notation application imports every file: parts, programs, tempos, time signatures, bars | 2026-12-09: 14/14; **re-run 2026-12-16: 14/14 open, exit 0, expected parts (18 for `many-tracks-17`)** |

Together: one exact structural reader and one real application. **Not shown:** any DAW import, any
Windows or Linux reader, any listening. **Recommendation:** the owner confirms that the two readers
satisfy "opens in third-party apps" for Phase 1 (they do as written); a DAW import (e.g. GarageBand
or Logic on macOS, not installed here) is a cheap optional strengthening. **Blocks Phase 1** only as
the owner's confirmation.

## 8. Dark-theme attribution

| | |
|---|---|
| Requirement | ROADMAP §Phase 1: "A Playwright test asserts that the alphaTab attribution is visible and not clipped on a fixture with > 10 bars, **in light and dark themes**" |
| Implementation | `apps/web/e2e/attribution.spec.ts` + `support/attribution.ts`: light theme only; its header: "the dark theme waits for `applyTheme`" |
| Why it waited | notation colours are applied once, at creation (owner decisions Q1–Q4, PR #48: no runtime `applyTheme`); the plan assumed a dark *notation* theme |
| What changed since (verified) | owner decision **T4**: the notation paper is light in both app themes; `notation-colours.spec.ts` checks that with the app in dark theme the notation uses the light tokens and the paper stays light |
| What is missing | a run of the attribution check with the **app** in dark theme (`data-theme="dark"` before the score opens) |

**Options.** (a) the dark-theme requirement means the app's dark theme with the light paper (T4):
add that run to `attribution.spec.ts` (parametrise the theme; the measurement is unchanged) — a
small test task, no product change; (b) it means a dark notation theme: build runtime re-theming
(`applyTheme`), which contradicts T4 and is a feature. **Recommendation:** (a). **Blocks Phase 1**
until the run exists (or the owner decides otherwise); the requirement is not removed.

## 9. A6 — rimshot on GM 40

| | |
|---|---|
| Decision reference | ADR-0002 A6 (open since Amendment 1); MUSIC_ENGINE.md §4.4 *Open owner decision: rimshot on GM 40* |
| Current behaviour (verified) | MHD allows `drumTechnique: 'rimshot'` on GM 38 and 40; GM 38 → alphaTab articulation 91 (`Snare (rim shot)`); **GM 40 + rimshot keeps GM 40** in the Render Score, the Playback MIDI, NoteEvents and the GP7 file, and the technique is reported once (`unsupported`/warning); re-import gives a plain 40 (`src/integration/percussion-paths.test.ts`) |
| Options | (a) keep: the right instrument sounds and is written, the mark is lost and reported; (b) map to 91: the mark appears but the sound and written instrument become the acoustic snare (38) — a change of the music; (c) a custom articulation on key 40 with a rim-shot symbol: drawn and sounding 40 in the app, but alphaTab's GP7 writer still writes its fixed kit, so the file loses it; needs a spike |
| Format compatibility | none of the options changes the MHD format; (b) changes exported and played content |

**Recommendation:** (a), recorded as the decision (it is today's behaviour). **Does not block Phase 1**
(no exit criterion).

## 10. MHD v1 stability (separate decision)

**Readiness (verified, final exit audit §8):** S-1 duplicate members refused, S-5 unsafe extension
integers refused, S-6 depth 512 (reader and validator), S-2 50 000 000 bytes, S-3 A56 choices
unchanged, M5/M6/M9 respected, `schemaVersion` 1, CI green on `d494b16`, no declaration.
**Known limitations that would be frozen:** non-integer literals read as the nearest double; strict
schemas; no chord diagrams or styling (M16). **Before a declaration:** the owner's decision recorded
in ADR-0002; `/studio/local` stays unlinked and undeployed until then (it is reachable by URL on any
running build; `noindex`; no deployment workflow). **Recommendation:** decide it separately from
Phase 1; ROADMAP lists "MHD v1 final" as a Phase 1 deliverable, so the owner should either declare it
or state that Phase 1 closes with MHD v1 ready but undeclared (decision P1-MHD).

## 11. Phase 1 completion criteria

Phase 1 can be declared complete by the owner when:

1. **E1:** the confirmed fixture list (§5) opens, renders and plays correctly in Google Chrome, a
   Firefox release and Safari, recorded with versions (external).
2. **Listening (A18):** sustain pedal, mute/solo and the fixtures' playback heard and recorded
   (external; can be the same session as 1).
3. **E2a:** Guitar Pro check done, or the OQ2 decision recorded (§6).
4. **E2b:** the owner's confirmation of the two readers (§7).
5. **E3:** the A10 decision recorded (§4); if "implement", the parity tests pass without the exception.
6. **Attribution:** the dark-theme run (§8 option a) passing in three engines, or another owner
   decision.
7. **MHD v1:** declared, or the owner's statement that Phase 1 closes without the declaration (§10).
8. **CI** green on `main` for the closing commit; the full local suite green.
9. The owner's explicit declaration, recorded in ROADMAP.md.

Not required for Phase 1 (recorded decisions): S3/A9 (Phase 3), hand-split playback (Phase 2),
GP3–GP8 import evidence (Phase 7), persistence (Phases 3–4), A6 (no criterion).

## 12. Consolidated owner decision table

| ID | Decision | Options | Recommendation | Blocks Phase 1 |
|---|---|---|---|---|
| D-A10 | A10/D1 implicit `repeatStart` | close E3 with the A29 exception / implement / D1-b / D1-c | close with the exception; A10 to Phase 3 | yes |
| D-E1 | the E1 fixture list | §5 reading (14 MusicXML + 4 MHD) / another list | confirm §5; add the missing fixtures to Playwright | yes |
| D-OQ2 | GP7 verification | Guitar Pro checklist / MuseScore + round trip for Phase 1, Guitar Pro in Phase 7 / other readers | Guitar Pro if reachable, else the Phase 7 move with no compatibility claim | yes |
| D-E2b | two MIDI readers suffice | confirm / require a DAW | confirm (DAW optional) | yes |
| D-ATTR | dark-theme attribution | app dark theme with light paper (T4) / dark notation (`applyTheme`) | app dark theme; add the run | yes |
| D-A6 | rimshot on GM 40 | keep / map to 91 / custom articulation | keep (today's behaviour) | no |
| D-MHD | MHD v1 stability (S-4) | declare / keep undeclared | separate decision; before any exposure of `/studio/local` | per D-P1 |
| D-P1 | Phase 1 completion | declare after §11 / not yet | after §11 | — |
| (new) | Pause after the score ended reads `stopped`; Pause during startup keeps the previous state | keep / change the clock's reporting | keep (no defect found) | no |

## 13. Validation of this branch

| Check | Result |
|---|---|
| `pnpm format:check`, `git diff --check` | clean |
| `pnpm depcruise` | no violations (460 modules, 1 482 dependencies) |
| `pnpm turbo run lint typecheck test build --force --concurrency=4` | **36/36 tasks, 0 cached** |
| music-model / music-engine | 925 passed / 2 653 passed, 7 skipped (2 new controller tests) |
| web / ui / design-tokens / api-client | 125 / 61 / 50 / 2 passed |
| spikes S2 / S6 | 677 passed, 4 skipped / 32 passed |
| production build: `check:test-hooks absent` | absent (107 files scanned) |
| `CI=1 pnpm test:e2e` (test build; Chromium, Firefox, WebKit; retries 1 as in CI) | web: **351 passed, 3 skipped, 0 failed, 0 flaky**; S1 spike: 2 passed |
| test build: `check:test-hooks present` | present (114 files scanned) |
| PHP `composer lint` | Pint passed, Larastan 0 errors |

**Failures investigated (environment, not regressions).** Three earlier full turbo runs at the default
concurrency did not complete while the machine's load average was 98–152 on 12 cores: twice the
`@musichub/ui` Vitest browser runner lost its browser ("Browser connection was closed"; 35 of 61
tests ran), once `s3-edit-loop.test.ts` *perf-300 is a valid MHD document* exceeded Vitest's 5 s
default (6.2 s; **199 ms alone**). `packages/ui` is unchanged on this branch and passed 61/61 twice
alone; the music-engine change is two added tests. With `--concurrency=4` every task passed. No
timeout was changed. The pipeline's own parallelism (36 tasks, two browser runners) is the load
source on this machine; CI runs the jobs separately.

## 14. Owner decisions taken (2026-12-17; the analysis above is unchanged)

Recorded in ADR-0002 Amendment 24 (A58); implemented on `phase1/closure-decisions`, not merged.

| Item | Decision | Status now |
|---|---|---|
| A10 / D1 (E3) | accept the A29 exception; A10 to Phase 3 | **resolved for Phase 1** (E3 closed with the exception) |
| E1 fixture list | 14 MusicXML + 4 MHD | **decided**; `studio-local-import-fixtures.spec.ts` opens, renders and plays all 14 MusicXML fixtures and 3 of the 4 MHD fixtures in Playwright Chromium, Firefox and WebKit; `notation-semantics.mhd.json` fails to render — **new defects D-2 and D-3, open** (decision package §15) |
| OQ2 (E2a) | without Guitar Pro access: MuseScore + internal round trip as supporting evidence; no Guitar Pro claim; direct check to Phase 7 | **decided**; no Guitar Pro access recorded, so the fallback applies; PROJECT_SPEC §2.1 and the GP7 README say so |
| E2b | two MIDI readers suffice; DAW optional | **resolved** |
| Dark-theme attribution | app dark theme, light paper (T4) | **resolved**: `attribution.spec.ts` dark run passes in three engines |
| A6 rimshot on GM 40 | keep; the lost mark documented | **resolved** (MUSIC_ENGINE.md §4.4, COVERAGE.md) |
| Transport test flakes (N2) | — | **resolved** (tests only; `572e16d`) |
| MHD v1 stability | not declared; separate decision | open (owner) |
| Phase 1 | not complete until every gate is satisfied | open |

*Update (2026-12-17, §16; the table above is kept as it was recorded):* D-2 and D-3 are **fixed** on
this branch — every E1 fixture, `notation-semantics.mhd.json` included, now opens, is drawn and
plays in Playwright Chromium, Firefox and WebKit, and the `test.fail` marker is removed. The external
E1 runs are unchanged by this and still required.

**Still required before Phase 1 can be declared complete:** the E1 runs in Google Chrome, a Firefox
release and Safari on the 18 fixtures; the listening check with real audio (A18 sustain pedal,
mute/solo, playback); the legal review of `/legal/notices` (required before any build is shown to
users — the owner decides whether it gates the Phase 1 declaration); the MHD v1 decision or the
owner's statement that Phase 1 closes without it; CI green on the closing commit; the owner's
declaration.

## 15. New defects found by the E1 browser coverage (2026-12-17)

*Status: both defects are fixed — §16 (2026-12-17). This section is kept as it was written; its
"candidate fix" and "owner decision D-SLUR" were superseded by the owner's task, which excluded
removing valid slurs and authorised a minimal alphaTab patch.*

**D-2 — a valid MHD fixture is not drawn in the browser (blocking E1).** Opening
`packages/music-model/fixtures/v1/notation-semantics.mhd.json` in `/studio/local` draws nothing in
Playwright Chromium, Firefox and WebKit: alphaTab's render worker logs `TypeError: Cannot set
properties of undefined (setting 'slurDestination')` (`Note.chain`) and no SVG appears.

- *Root cause (verified in alphaTab 1.9.0's code, `dist/alphaTab.core.mjs`):* the browser renders in
  a worker, which rebuilds the Score from serialized data; there `Note.chain` links a slur by looking
  up its start among the notes it has already visited, in staff → bar → voice → beat → note order.
  A slur whose end comes earlier in that order than its start — an end on an earlier staff, or in an
  earlier voice of the same bar — finds no start and throws. The fixture holds such cross-staff and
  cross-voice slurs (valid MHD, A21). Node renders the same Score in-process with direct links, so
  every Node render test passes. The same alphaTab limitation was already known for the GP7 writer
  (A46, whose guard test documents the crash) and the GP7 export removes all slurs; it had not been
  connected to the browser render path.
- *Scope:* any document with a slur ending on an earlier staff or in an earlier voice of its bar. MHD
  allows them (A21); imports from GP or MusicXML can produce them.
- *Candidate fix (prototyped, then reverted — kept as `docs/audits/2026-12-16-phase1-closure/d2-slur-order-fix.patch`, not applied):* in the Render Score adapter
  (`packages/music-engine/src/render/tracks.ts` `linkSlurs`), leave out a slur whose end alphaTab
  would link before its start and report it (`unsupported`/warning, `track.slurs`), as the adapter
  already does for slurs alphaTab cannot hold (one start and one end per note). The MHD document
  keeps the slur; only the drawing loses it. Effect measured: the browser draws the fixture; five
  engine tests change — two Render Score goldens (`synthetic-slurs`, `mhd-notation-semantics`), two
  intent tests that assert cross-staff and cross-voice slurs are linked, and the A46 guard test, which
  builds its crash through `toAlphaTab` and would have to build it directly.
- *Why not committed:* it changes the approved Render Score behaviour for A21's cross-staff and
  cross-voice slurs (the intent tests pin "linked"). **Owner decision D-SLUR:** (a) leave such slurs
  out of the drawing and report them (recommended; no format change; the only option within
  alphaTab's public API); (b) keep them and accept that such documents cannot be drawn in the
  browser (not acceptable for E1); (c) render without the worker (a performance and architecture
  change, not evaluated); patching alphaTab is excluded (ADR-0002).

**D-3 — the Studio reports "ready" when the render worker fails (open).** For the same file the
status line says "notation-semantics.mhd.json is ready to play: 2 tracks." with no error, although
nothing is drawn: the PlaybackController resolves the load when the player is ready, and an error
inside alphaTab's render worker is reported only through alphaTab's error event, which the load does
not observe. Fixing it means surfacing render-worker errors as a load failure (with the rollback of
§3 of the Studio contract); it is independent of D-2 and should land in the same task.

**Test status:** `apps/web/e2e/studio-local-import-fixtures.spec.ts` marks the `notation-semantics`
case with `test.fail` (expected to fail; Playwright reports an unexpected pass once D-2 is fixed). Its
SVG wait is shorter than the test timeout so that the failure is an assertion, not a timeout.

**Effect on Phase 1:** E1 cannot be met for the confirmed fixture list until D-2 is fixed (the
fixture does not render in any browser), and D-3 is a correctness defect of the Studio. Both are
blocking; the recommended fix is one cohesive task (D-2 option (a), D-3 error surfacing, the five
test updates, a browser regression without `test.fail`).

## 16. D-2 and D-3 fixed: browser render reliability (2026-12-17)

Owner task *Browser Render Pipeline Reliability — Fix D-2 and D-3* (2026-12-17), on
`phase1/closure-decisions`, not merged and not pushed. Nothing here changes MHD, its schema or
serialisation, the Render Score adapter, the A21/A46 decisions or any other owner decision; MHD v1
is **not** declared stable and Phase 1 is **not** declared complete.

### 16.1 D-2 — root cause (verified)

Confirmed in Node through alphaTab's public `JsonConverter` (the same `Score.finish` →
`Note.chain` path the worker runs after its binary decode): `toAlphaTab(notation-semantics)` →
`scoreToJsObject` → `jsObjectToScore` throws `Cannot set properties of undefined (setting
'slurDestination')`. alphaTab 1.9.0 links every note reference (hammer-on, tie, slur, slide) from its
**end** note, looking the start up among the notes visited so far (track → staff → bar → voice →
beat → note), and registers a note only when it starts a link. A slur ending on an earlier staff or
in an earlier voice of its bar is visited end-first and throws. The browser worker always rebuilds
the Score; Node rendering never does — hence "every Node test passes, no browser draws it". The A21
slurs document had the same property (its cross-staff slur), unnoticed for the same reason.

### 16.2 D-2 — fix (ADR-0009)

Evaluated in the owner's order:

1. *Supported configuration:* none. `core.useWorkers: false` avoids the worker rebuild but moves all
   rendering to the main thread (ADR-0004, S3 budget) and leaves `JsonConverter` (GP7 `_cloneScore`)
   broken — an architecture change, not a fix.
2. *Narrow integration change:* none that keeps the slurs. The link is made inside alphaTab from ids
   alphaTab writes; the order is structural. The only MusicHub-side change is to drop such slurs
   (the reverted prototype), which the owner excluded.
3. *Minimal alphaTab patch* — chosen. `patches/@coderline__alphatab@1.9.0.patch` through pnpm's
   `patchedDependencies` (hash-pinned in the lockfile), changing only `Note.chain` and
   `Score.finish` in `dist/alphaTab.core.mjs` and `dist/alphaTab.js`: a link whose start is not yet
   visited is queued and made when the start registers; after all tracks, a link still waiting
   throws (`alphaTab: N note link(s) refer to notes that do not exist (ids …)`). Links in traversal
   order are made exactly as before; a dangling destination id is still ignored.

**Why A21/A46 are preserved:** the Render Score is unchanged — every A21 slur, cross-voice and
cross-staff included, is still built and linked by `linkSlurs`; no golden, intent test or guard
changed its expectation. The fix lives where the defect is (alphaTab's reconstruction). A46 (the GP7
export removes slurs) is unchanged; its guard now runs against **both** builds: the published
alphaTab 1.9.0 (rebuilt in the test by reversing the patch, SHA-256-checked against the file pnpm
downloaded) must still crash — the reason for A46 — and MusicHub's patched build must not.

**MPL-2.0:** the modification is published with the app: the asset copy serves the patch as
`/alphatab/1.9.0/MUSICHUB-MODIFICATIONS.patch`, the modified `alphaTab.core.mjs` is served
unminified, and `/legal/notices` says alphaTab is modified, what changed, and shows the patch in
full ("Used unmodified" removed). AGENT_RULES §4 rules 5 and 7 and PROJECT_SPEC §7 now name ADR-0009
as the one approved modification. The `/legal/notices` legal review must include it.

**Maintenance:** ADR-0009 *Maintenance* and `patches/README.md` — pnpm refuses a patch that no
longer applies; regenerate it with `pnpm patch` for a new version or drop it when upstream links
independently of order (to be reported upstream by the owner).

**Bundle check (verified):** the Turbopack chunk that holds alphaTab's worker entry
(`"alphaTab.initialize"`) contains the patched code, and `public/alphatab/1.9.0/alphaTab.core.mjs`
(the audio worklet's copy) is the patched file.

### 16.3 D-3 — root cause and readiness lifecycle

*Root cause:* `PlaybackController.load` resolved when the player was ready; the renderer's drawing
was fire-and-forget, and alphaTab's render errors (its worker's `alphaTab.error`) reached only
`api.error`, which the load did not observe. So a load could be "ready" with nothing drawn.

*Fix — two separate readinesses, both required:*

- **Contract** (`ScoreRenderer`, no alphaTab type): a renderer that draws asynchronously returns a
  promise that resolves once drawn and rejects when drawing fails; the controller is `ready` (and
  `load` resolves `ok`) only when the Score is drawn **and** the player is ready, in either order.
  A rejection fails the load with `render-failed` and the renderer's message.
- **Browser renderer** (`createBrowserPlayback`): resolves when alphaTab's `postRenderFinished`
  names this Score (through the public `boundsLookup`) **and** every on-screen part of the layout
  shows its drawing (alphaTab draws visible parts just after the layout); rejects on
  `api.renderer.error`, which carries the worker's own error across the real worker boundary. Each
  Score sent to the worker waits for its answer in order, so an error is attributed to the oldest
  unanswered Score: an overtaken load's error never fails a newer load. Errors outside a load are
  reported as the new render stage `failed` (never dropped); the Studio shows them.
- **Studio:** a `render-failed` load goes through the existing transactional path — the committed
  score is restored ("… The previous score was restored."), or, with none, the failed state with the
  player's content hidden and out of the accessibility tree (no stale notation). A **Try again**
  button after the danger Alert (described by it; the Alert's text is unchanged) loads the same
  document as a new attempt (latest request wins); another file opens normally.
- *Limitations:* a render alphaTab skips (container width 0) keeps the load `loading` until a newer
  load or dispose (no timeout, as before); a lazily drawn part of an earlier Score that fails while
  a newer load waits is attributed to the newer one (loud `render-failed`, not silent).
  *Status (final review, §17): the first is resolved by the render gate; the second remains,
  narrowed and documented.*

### 16.4 Tests added or changed

| Test | What it shows |
|---|---|
| `music-engine/src/render/score-transfer.test.ts` (new, 40) | same-voice slur; cross-voice and cross-staff slurs whose start is visited later; mixed and chained order; the A21 slurs document; every Render Score input (synthetic, 4 MHD, 14 MusicXML) survives reconstruction with every slur and tie link; a missing start refuses the Score with a named error; a dangling destination is ignored as before; the published build still throws (D-2 pinned) |
| `music-engine/src/browser/create-browser-playback.test.ts` (+11) | ready needs drawing and player, in either order; laid out ≠ drawn (on-screen parts); an earlier Score's finish does not ready a load; worker error → `render-failed` with the worker's message and stage `failed`; recovery; latest load wins; an overtaken load's error does not fail the newer one; a lazily drawn part's error fails a waiting load; a post-ready error is reported only; a main-thread throw fails the load |
| `music-engine/src/export/gp7.test.ts` (A46 guard) | published 1.9.0 still crashes; patched build does not; the export still writes no slur |
| `music-engine/src/browser/copy-alphatab-assets.test.ts` (+2) | the patch is served byte for byte; the served core is the patched file; a missing patch fails before writing |
| `apps/web/e2e/studio-local-render-reliability.spec.ts` (new, 5 × 3 engines) | `notation-semantics` opens, "ready" is reported with notation already in the page, its slurs are drawn (at least one path per slur more than without them), Play/Pause/Stop; a real worker failure (score bytes corrupted on the way to the worker) shows the failure, hides notation, never reports ready, and *Try again* recovers; another file opens after a failure; a committed score is restored intact and plays; an overtaken failing load changes nothing |
| `apps/web/e2e/studio-local-import-fixtures.spec.ts` | `test.fail` removed: all 18 E1 fixtures pass |
| `apps/web/e2e/legal-notices.spec.ts` | the modification is stated, the patch shown and served, the served core patched |

Removing the patch makes 7 reconstruction tests fail (checked by reversing it in the installed copy).

### 16.5 Validation

| Check | Result |
|---|---|
| `pnpm format:check`, `git diff --check` | clean (`.gitattributes` marks `patches/*.patch` `-whitespace`: a unified diff's context lines of tab-indented code start with a space) |
| `pnpm install --frozen-lockfile` | passes with the patch (lockfile pins its hash) |
| `pnpm depcruise` | no violations (464 modules, 1 507 dependencies) |
| `pnpm turbo run lint typecheck test build --force --concurrency=4` | **36/36 tasks, 0 cached** |
| music-model / music-engine | 925 passed / 2 706 passed, 7 skipped |
| web / ui / design-tokens / api-client | 125 / 61 / 50 / 2 passed |
| spikes S2 / S6 | 677 passed, 4 skipped / 32 passed |
| production build: `check:test-hooks absent` | absent (107 files scanned) |
| test build: `check:test-hooks present` | present (109 files scanned) |
| `CI=1 pnpm test:e2e` (Chromium, Firefox, WebKit; retries 1 as in CI) | web: **423 passed, 3 skipped, 0 failed, 0 flaky, 0 retries**; S1 spike: 2 passed |
| PHP `composer lint` | Pint passed, Larastan 0 errors |

**Failures on the way (all fixed; none is machine saturation except where stated):**

- First full turbo run: 35/36 — `score-transfer.test.ts` *published alphaTab … cross-voice* exceeded
  Vitest's 5 s while importing the 2.6 MB published module inside the test (load average ≈ 24;
  1.2 s alone). A test-design defect of the new test, not of the product: the import moved to a
  `beforeAll` hook with its own limit in both files that use it; no existing timeout changed.
- First full e2e run: 405 passed, **18 failed** (6 tests × 3 engines, deterministic): the new
  *Try again* button was inside the danger Alert, so the Alert's exact text, asserted by six
  existing rollback and replacement tests, gained "Try again". A product defect of this change: the
  button moved after the Alert (described by it), the Alert text is as before, the six tests are
  unchanged; the affected specs then passed 81/81 and the full rerun above passed.
- Load averages of 74–85 during the e2e runs and 15–28 during turbo (12 cores); no failure was
  attributed to load.

## 17. Final adversarial review of the branch (2026-12-17)

Owner task *Final Adversarial Review — Phase 1 Closure Branch*. Branch `phase1/closure-decisions`,
base `main` = `origin/main` = `d494b16`, seven commits ahead at the start, clean, no upstream; nothing
pushed. §1–§16 are kept as written. (Naming note: "D-2" in the 2026-12-15 readiness audit is an
unrelated documentation item; here D-2/D-3 are the browser defects of §15.)

### 17.1 D-2 patch — verified

- **Scope:** the patch changes only `Note.chain` (deferred links) and `Score.finish` (unresolved
  links throw) in `alphaTab.core.mjs` and `alphaTab.js`. Links whose start is already visited are
  made exactly as before, so every input that worked in 1.9.0 behaves identically; only inputs that
  threw before take the new path.
- **No link read too early:** during `finish` nothing reads a slur link (only drawing does). A
  deferred **tie** with a bend would still throw on `tieOrigin.hasBend` (as before the patch); MHD
  cannot produce a backward tie, hammer-on or slide (their start is always the previous note of the
  same voice), so only slurs take the deferred path in MusicHub.
- **Missing references:** name-based note-id bags are filled only by the two deserialisers
  (`JsonConverter`, the worker's binary decoder), both ending in `Score.finish`, so the unresolved
  check always runs; the error names up to five ids.
- **Reproducibility:** a fresh worktree with `pnpm install --frozen-lockfile` reproduces the patched
  `alphaTab.core.mjs` (SHA-256 `229f504d…`); upstream is pinned by the lockfile's sha512 integrity
  and `UPSTREAM_CORE_SHA256` (`7d5e9412…`, byte-identical to the file pnpm downloaded); the D-2 tests
  pass from the clean install (115/115).
- **What runs in production (measured on a production build):** both alphaTab workers are Turbopack
  worker bootstraps loading the page's alphaTab chunk — the only chunk with alphaTab's core, and it
  holds the patch; the audio worklet loads the served `alphaTab.mjs` → `alphaTab.core.mjs`,
  byte-identical to the installed patched file. Turbopack also emits alphaTab's 1.5 KB
  `alphaTab.worker.mjs`/`alphaTab.worklet.mjs` entry stubs under `/_next/static/media/` (no core; they
  import a `./alphaTab.core.mjs` that is not there); none was requested. No unpatched core is shipped.
- **Fixed — A46 guard could pass on a setup artefact:** its published-build half asserted only
  `TypeError`, which a mismatch between the two builds could also raise. It now also requires the
  message to name `slurDestination` and adds a control (the published build exports the forward-only
  document). Expectations otherwise unchanged; A46 unchanged.

### 17.2 D-3 — error ownership (fixed) and zero width (fixed)

Traced in alphaTab 1.9.0's dist: worker errors carry no request identity; the only identity-bearing
answer is the finished render (`boundsLookup` names the Score). Ownership therefore rests on the
worker channel's in-order delivery **and** on exactly one answer per send. Two alphaTab behaviours
broke the second condition:

- *Font deferral:* before the music fonts load, `AlphaTabApiBase.render` does not send; on
  `canRenderChanged` it re-sends the **current** Score once per deferred call. The Studio creates the
  API on the first open, so the first load usually takes this path; two quick loads sent B twice and
  A never.
- *Zero width:* the worker skips a render at width 0 with no event and no error. A skipped Score
  stayed first in the unanswered list, so a **newer** load's genuine error was taken for the skipped
  one — swallowed, the newer load stuck in `loading` (verified as a defect by analysis; unreachable
  in the Studio's own layout).

**Fix (render gate, public alphaTab API only):** a Score is sent only when alphaTab renders it at once
— `uiFacade.canRender` and `container.width > 0`; otherwise the latest wanted render waits (render
stage `waiting`, `waitingFor` `fonts`/`size`) and alphaTab's `canRenderChanged` and container `resize`
(ResizeObserver) events release it; no timer. Every send now has exactly one in-order answer. The
controller is also no longer `ready` while a load is pending (before, `play()`/`seek()` could act on
the previous document during the new wait window; the contract already said `false` while loading).

**Interleavings now covered by deterministic tests** (`create-browser-playback.test.ts`):
A rendering, B opens, A drawn late → B unaffected; A fails late → B unaffected; A, B, C with C drawn
first and A/B answering after → only C loads, the late errors reported; A and B fail in order then C
drawn → C loads; A and B fail then C fails → C fails with its own message; A fails then B succeeds;
fonts not loaded with two loads → one send of B, B's error fails B; zero width → nothing sent, stage
`waiting: size`, a width sends once; a newer load while the first waits for a width → only the newer
Score is sent; the newer load's genuine error after an earlier width wait is not swallowed; Play and
seek refused while a load waits; dispose while waiting sends nothing and detaches every listener.
Rollback while another open is in progress is the Studio coordinator's latest-request-wins path,
covered by `studio-local-replacement.spec.ts` and `studio-local-render-reliability.spec.ts`
(overtaken failing load).

**Browser:** `studio-local-render-reliability.spec.ts` adds a real zero-width case (score area
`display: none`): no render is sent and nothing reports ready while hidden; when shown, exactly one
send and "ready" with notation already drawn. A mutation check confirmed the test fails without the
width condition (1 send instead of 0).

**Remaining limitation (non-blocking, documented in MUSIC_ENGINE.md §5):** a lazily drawn part of
the **previous** Score has no request this module sees; if its drawing fails while a newer load
waits for its first answer, the error is taken as the newer load's: that load fails loudly with
`render-failed`, the Studio restores the committed score and *Try again* works. Never silent, never
applied to the committed score; it needs a drawing error in the previous score (none known). Closing
it would need request identity on alphaTab's worker errors (an upstream change) or observing
alphaTab-internal placeholder state. alphaTab's own resize renders and `render()` report no worker
errors at all in 1.9.0 (uncaught in the worker) — an alphaTab limitation, unchanged.

### 17.3 Studio recovery and accessibility

- *Try again* is outside the danger Alert (the Alert's exact texts are unchanged), described by it
  (`aria-describedby`), and reloads the in-memory document of the failed attempt (no file is read
  again); any new open or composition clears it.
- **Fixed:** activating *Try again* removed the focused button and dropped keyboard focus to the
  page; focus now moves to the *Score file* input first. Covered by a keyboard e2e test.
- Loading, ready and failed are distinct in the polite status line; failures are announced by the
  Alert (`role="alert"`); without a committed score the notation area is hidden and out of the
  accessibility tree. No screen reader was used; no WCAG claim.

### 17.4 ADR-0009, rules and notices

- **Fixed:** ADR-0009 stated "the MPL-2.0 obligations are met" — a legal conclusion; it now says the
  publication is *intended* to meet them, that "published" means served with the application, and
  that the owner's legal review (or counsel) decides. It records how upstream is identified and
  where the patched code runs.
- **Fixed:** `/legal/notices` named only `alphaTab.core.mjs`; it now names both patched files, says
  which one this application uses, that the diff is against the published 1.9.0 package, and that
  the modified files are provided under MPL-2.0 (no compliance claim).
- AGENT_RULES §4 rules 5 and 7 and PROJECT_SPEC §7 name ADR-0009 as the only approved modification
  and require an ADR for any other; no other text claims alphaTab is used unmodified.
- **For the owner / counsel:** whether serving the patch and the unminified modified file with the
  application meets MPL-2.0 §3.2 for the minified bundle; whether a separate public source location
  is wanted; the notice wording.

### 17.5 Validation (after the fixes)

| Check | Result |
|---|---|
| clean worktree `pnpm install --frozen-lockfile` | passes; patched core SHA-256 `229f504d…` reproduced; D-2 tests 115/115 there |
| `pnpm format:check`, `git diff --check` | clean |
| `pnpm depcruise` | no violations (464 modules, 1 507 dependencies) |
| `pnpm turbo run lint typecheck test build --force --concurrency=4` | **36/36 tasks, 0 cached** |
| music-model / music-engine | 925 passed / 2 716 passed, 7 skipped |
| web / ui / design-tokens / api-client | 125 / 61 / 50 / 2 passed |
| spikes S2 / S6 | 677 passed, 4 skipped / 32 passed |
| production build `check:test-hooks absent` / test build `present` | absent (107 files) / present (109 files) |
| `CI=1 pnpm test:e2e` (Chromium, Firefox, WebKit; retries 1) | web **429 passed, 3 skipped, 0 failed, 0 flaky, 0 retries**; S1 spike 2 passed |
| focused: E1 fixtures / attribution (incl. dark) / render reliability / notices / rollback / replacement | 54 / 12 / 21 / 3 / 9 / 27 passed |
| PHP `composer lint` | Pint passed, Larastan 0 errors |

Load averages reached 181 during the e2e run (12 cores); no failure occurred. Playwright's engines
are not Google Chrome, a Firefox release or Safari.

### 17.6 Still open (unchanged by this review)

External E1 runs in Google Chrome, a Firefox release and Safari; the listening check; the legal
review of `/legal/notices` including the alphaTab modification; the MHD v1 stability decision; CI on
the closing commit; the owner's Phase 1 declaration; optionally, revisiting A46 and reporting the
alphaTab defect upstream. MHD v1 is **not** declared stable; Phase 1 is **not** declared complete.

*Update (2026-12-17, after the merge; §1–§17 are kept as recorded):* this branch is merged into
`main` (PR #78, merge commit `94fd7bc`, tree identical to `821e1b2`), so "not merged" in §14, §16
and §17 describes the state at the time of writing. The remaining gates, their procedures and
the decision packets are in `docs/audits/2026-12-17-phase1-release-candidate-validation.md`, which
supersedes §11, §14's "still required" list and §17.6 as the current status.
