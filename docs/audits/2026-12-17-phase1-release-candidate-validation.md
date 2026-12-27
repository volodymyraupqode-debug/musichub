# Phase 1 release-candidate validation package (2026-12-17)

*Current gate status (2026-12-19): `docs/audits/2026-12-19-phase1-owner-decision-package.md` §1,
which supersedes the status column of §2 and the summary of §7 below. This package keeps the
procedures, evidence and history.*

**This is the authoritative status of the Phase 1 completion gates** from 2026-12-17 on. It
supersedes the status lists of the final exit audit (§11–§12) and the closure decision package
(§11, §14, §17.6), which stay as history. It declares nothing: **Phase 1 is not complete, and MHD
v1 is not declared stable.** No real-browser, listening, legal or Guitar Pro verification has been
performed for this package.

| Part | File |
|---|---|
| This document: gates, status, evidence, limitations, summary | `docs/audits/2026-12-17-phase1-release-candidate-validation.md` |
| Real-browser checklist (G1–G3) | `docs/audits/2026-12-17-phase1-rc/real-browser-checklist.md` |
| Audio-output (listening) checklist (G4) | `docs/audits/2026-12-17-phase1-rc/audio-output-checklist.md` |
| alphaTab legal-review package (G5) | `docs/audits/2026-12-17-phase1-rc/alphatab-legal-review-package.md` |
| MHD v1 stability decision packet (G6) | `docs/audits/2026-12-17-phase1-rc/mhd-v1-stability-decision.md` |

## 1. Release candidate and verified repository state

- **Release candidate (RC) code:** `main` = `origin/main` = **`94fd7bc`**, the merge of PR #78
  (`phase1/closure-decisions`: the closure decisions of ADR-0002 A58, the D-2 fix by ADR-0009, the
  D-3 render readiness, and the final adversarial review). The working tree was clean at the start
  of this package.
- **This package** is on `phase1/rc-validation-package`, branched from `94fd7bc`. It is
  documentation only: no code, test, dependency, patch, schema or fixture changed. A build of any
  commit whose diff from `94fd7bc` is documentation-only is the same RC.
- **CI for `94fd7bc`** (GitHub Actions run 50050459130, push to `main`): the JS job (format, lint,
  types, boundaries, tests, build, codegen) and the PHP job (Pint, Larastan, Pest on PostgreSQL,
  Redis, SeaweedFS S3) are **green**; the **E2E job failed** (one WebKit test, on both attempts;
  §5). CI on `main` is therefore **red** for the RC commit.
- **Inputs read in full:** the final exit audit (2026-12-16, with its 2026-12-17 updates), the
  closure decision package (§1–§17), the MHD v1 stability readiness audit, ADR-0002 (A24, A25,
  A56–A58), ADR-0009, ROADMAP.md §Phase 1, PROJECT_SPEC.md §2.1 and §7, AGENT_RULES.md §4,
  AGENTS.md, `packages/music-engine/COVERAGE.md`, MUSIC_ENGINE.md §3.4b and §5, and
  `apps/web/src/app/legal/notices/page.tsx`.

## 2. Authoritative gate table

"Blocks" = blocks the owner's Phase 1 declaration as the roadmap and ADR-0002 A58 stand today.

| Gate | Subject | Status | Blocks | Who |
|---|---|---|---|---|
| **G1** | E1 in **Google Chrome** | **partly verified** (2026-12-17, §10): the checklist's automatable steps pass in the installed Google Chrome 159.0.8154.59 under Playwright automation; the audible part of R1 (sound heard), the manual download and transport steps and a person's own run are not done | **yes** (E1a) | owner or a tester on the owner's machine |
| **G2** | E1 in a **Firefox release** | **BLOCKED / not run** (2026-12-17, §10): no Firefox is installed on the validation machine | **yes** (E1b) | owner or a tester |
| **G3** | E1 in **Safari** | **PENDING (manual run)** — automation BLOCKED (2026-12-17, §10): Safari 27.2 is installed; its WebDriver needs *Allow remote automation*, which is off and was not changed. A person can run the checklist by hand without any setting change (2026-12-19 reconciliation) | **yes** (E1c) | owner (macOS with Safari) |
| **G4** | Listening with real audio: playback, sustain pedal (A18), mute/solo, recovery | **listening PENDING**; technical preflight done in Google Chrome (2026-12-19, §11); the owner's protocol is `audio-output-checklist.md` (updated 2026-12-19) | **yes** (A18; E1 "play correctly") | **owner** (A18 is the owner's check) |
| **G5** | Legal review of `/legal/notices`, including the modified alphaTab (MPL-2.0) | not performed | **required before any build is shown to users**; whether it also gates the Phase 1 declaration is an open owner decision (**D-LEGAL**) | owner or qualified counsel |
| **G6** | MHD v1 stability decision | open | **yes, as a decision**: declare, or state that Phase 1 closes without the declaration (D-MHD, D-P1-MHD) | owner |
| **G7** | CI green on `main` for the closing commit; full local suite green | green on `812b7e5` and `6c92e4d`; for later baselines see the owner decision package §1 and §6 (2026-12-19). The `94fd7bc` failure was a product defect fixed in PR #79 (§5). Re-check on whatever commit closes Phase 1 | **yes** | automated |
| **G8** | Explicit Phase 1 completion declaration, recorded in ROADMAP.md | open | **yes** (final step) | owner |
| G9 | Guitar Pro 7/8 opening of the GP7 export | **deferred to Phase 7** (A58); no Guitar Pro compatibility claim | no | — |
| G10 | Documented non-blocking limitations (§4) | documented | no | — |

### G1–G3 — real browsers (E1a–c)

- **Why it matters:** E1 says "Fixtures import, render and play correctly in Chrome, Firefox and
  Safari". Playwright's Chromium, its patched Firefox and WebKit run every scenario in CI but are
  not those browsers (ADR-0004). Release browsers differ in audio output, worklets, font loading,
  ResizeObserver timing and worker scheduling, which are exactly the paths D-2 and D-3 touched.
- **Steps:** `real-browser-checklist.md` R1–R12 in each browser: the 18 E1 fixtures; GP7,
  alphaTex and MHD files; whether notation is really drawn; switching files during loading; failed
  imports and recovery; retry after a render failure; the zero-width score area; the transport;
  tracks and mixer controls; layout, zoom, loop, speed, metronome, count-in; the dark theme,
  attribution and notices.
- **Environment:** a production build of the RC (`check:test-hooks absent`) served on
  `localhost`; current Google Chrome, a Firefox release, and Safari on macOS; real audio output; the
  developer console for the steps marked *(console)*.
- **Expected:** every required step passes in each browser; console errors only where the
  checklist expects them.
- **Evidence:** per browser, the setup record (date, tester, OS, exact browser version, commit,
  `BUILD_ID`, audio device), Pass/Fail/N/A per step with notes, and the screenshots the checklist
  names. Stored as a dated evidence section in this document or a dated file in
  `docs/audits/2026-12-17-phase1-rc/`.
- **Blocks:** yes, each browser separately.

### G4 — listening with real audio output

- **Why it matters:** nobody has heard MusicHub's playback. Every audio test is either offline
  synthesis in Node or a silent sink. A18 requires the owner to verify the playback-only sustain
  pedal audibly, and mute/solo with it; E1 requires playback to be correct.
- **Steps:** `audio-output-checklist.md` A1 (audible sound and timing), A2 (sustain pedal and note
  release, six criteria on `piano-grand-staff.mhd.json`), A3 (E1 playback correctness), A4
  (mute, solo and volume on two and four tracks), A5 (playback after failed, interrupted and
  restored loads), in each of the three browsers. A6 is optional.
- **Environment:** the G1–G3 setup, plus headphones or speakers (not Bluetooth for timing) and a
  quiet room.
- **Expected:** all of A1–A5 pass in each browser.
- **Evidence:** the per-browser results with bar and beat for any failure, the audio device, and
  the owner's sign-off of A2 and A4. A room recording is optional.
- **Blocks:** yes.

### G5 — legal review of the modified alphaTab distribution

- **Why it matters:** MusicHub now ships a modified MPL-2.0 file (ADR-0009). AGENT_RULES §4 rules 5
  and 7, PROJECT_SPEC §7 and ROADMAP §Phase 1 require the notices page and its review before any
  build is shown to users. No such review has taken place. This package also found that the
  minified production chunk carries no alphaTab licence header (legal package §4, question L-4).
- **Steps:** the reviewer reads `alphatab-legal-review-package.md` (pinned artifact, modification,
  served source, generated artifacts, existing notices) and answers L-1 to L-10. Any change an
  answer requires becomes its own owner-approved task.
- **Environment:** the repository at the RC commit and a running production build for
  `/legal/notices` and the served files.
- **Expected:** a dated record of the answers. No outcome is presumed.
- **Evidence:** reviewer, capacity, date, commit, answers, required changes; noted in ADR-0009's
  status line.
- **Blocks:** before any build is shown to users, yes. For the Phase 1 declaration, the owner
  decides (**D-LEGAL**). The final exit audit §12 and the closure package §14 left this open.

### G6 — MHD v1 stability decision

- **Why it matters:** ROADMAP lists "MHD v1 final" as a Phase 1 deliverable; A24 and S-4 keep the
  declaration a separate owner decision. S-4 says it must come before `/studio/local` is linked or
  deployed. *(Wording corrected 2026-12-20: this line said "any page offering an MHD download",
  which no owner decision states beyond `/studio/local`; see the owner decision package §3,
  D-1.)*
- **Steps:** the owner reads `mhd-v1-stability-decision.md` and answers D-MHD (declare v1 stable
  at a named commit, or not yet) and, if not yet, D-P1-MHD (Phase 1 closes with MHD v1 ready but
  undeclared).
- **Environment:** none; CI must be fully green on the named commit if the answer is "declare".
- **Expected:** a recorded answer to D-MHD, plus D-P1-MHD if it is "not yet".
- **Evidence:** a new ADR-0002 amendment (date, commit, scope, what becomes breaking) or a recorded
  "not yet" with the Phase 1 statement; ROADMAP.md and AGENTS.md updated.
- **Blocks:** yes, as a decision (either answer satisfies it).

### G7 — CI and the full local suite at the closing commit

- **Why it matters:** the closing commit must be the one that was verified.
- **Steps:** CI green (JS, PHP, E2E) on `main` for the closing commit; locally
  `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm depcruise`,
  `pnpm turbo run lint typecheck test build --force --concurrency=4`, `CI=1 pnpm test:e2e`,
  `check:test-hooks absent` on a production build, and `composer lint` and `composer test` in
  `apps/api` with the Docker services up.
- **Expected:** all green; any failure investigated and classified (product or resource).
- **Evidence:** the CI run id and the local counts in the closing record.
- **Blocks:** yes.

### G8 — the Phase 1 declaration

- **Why it matters:** Phase 1 ends only by the owner's explicit declaration (closure decision
  package §11 item 9; A58).
- **Steps:** after G1–G7 (and G5 if D-LEGAL gates it), the owner declares Phase 1 complete; the
  declaration is recorded in ROADMAP.md §Phase 1 and AGENTS.md.
- **Evidence:** the dated declaration text.
- **Blocks:** it is the completion itself.

### G9 — Guitar Pro (not a Phase 1 gate)

E2a was decided by A58: without Guitar Pro access, MuseScore 4.7.8 plus the internal alphaTab round
trip are supporting Phase 1 evidence. Direct Guitar Pro 7/8 verification moves to Phase 7, and
MusicHub makes **no Guitar Pro compatibility claim** until it is recorded (PROJECT_SPEC §2.1, GP7
fixture README). MuseScore results and internal round trips are **not** Guitar Pro verification.
If the owner gets Guitar Pro access, the checklist in
`packages/music-engine/fixtures/export/gp7/README.md` applies (optional, not a Phase 1 gate).

## 3. Status by evidence class

### 3.1 Implemented and automated (Node, Playwright engines, CI)

- The Phase 1 implementation inventory of the final exit audit §3: `music-model` (MHD v1 schema,
  validation invariants 1–22, ids, migrations, templates, timeline, NoteEvents, DerivedMeta, reader
  and canonical writer, limits, *Save as copy*); `music-engine` (import, Render/Playback Score,
  controller, audio-anchored clock, lazy Playback MIDI, GP7/MIDI/alphaTex exports, browser
  integration); the Studio view mode, MHD open and downloads, replacement concurrency and rollback,
  accessibility pass; design tokens, Button, Alert, Storybook; `/legal/notices`.
- E1's automated part: all 18 fixtures open, are drawn and play in Playwright Chromium, Firefox
  and WebKit (`studio-local-import-fixtures.spec.ts`).
- D-2 fixed by the ADR-0009 patch (`score-transfer.test.ts`, the A46 guard against both builds,
  asset-copy tests, `studio-local-render-reliability.spec.ts`).
- D-3 render readiness, exact worker-error ownership by the render gate, the zero-width wait,
  and *Try again* with focus (`create-browser-playback.test.ts`, browser spec).
- E3 with the A29 exception (`s5-parity.test.ts`, `timeline-parity.test.ts`; A58).
- Light and dark attribution (`attribution.spec.ts`; T4 light paper).
- The MHD safeguards S-1, S-2, S-5, S-6 and the canonical form.
- Test hooks absent from production builds (CI JS job).

### 3.2 Verified manually with recorded evidence

These checks were made by an agent on the development machine, not by the owner, and are recorded
with their dates.

- **MIDI export (E2b, A58 "sufficient"):** Apple AudioToolbox reads all 14 fixtures exactly, and
  MuseScore 4.7.8 opens all 14 (2026-12-09; re-run 2026-12-16).
- **GP7 export, supporting evidence only:** MuseScore 4.7.8 opens all 14 current GP7 fixtures
  (2026-12-16, open level; note-by-note on 13 files 2026-12-09). This is not Guitar Pro.
- **Patch reproducibility:** a clean frozen install reproduces the patched core (2026-12-17,
  §17.1).
- **Production-build artifact inspection** (2026-12-17, the final review and again for this
  package): one chunk with alphaTab's core, patched; no unpatched core in the build; the served
  core and patch are byte-identical to the installed ones; the minified chunk has no licence
  header.

### 3.3 Not yet verified

- Google Chrome, a Firefox release and Safari (G1–G3).
- Any listening: sustain pedal, mute/solo, general playback, metronome, count-in, loop joins (G4).
- The legal review (G5).
- Physical audio-output timing of the audio-anchored clock fallback (ADR-0004 Addendum 2; only Node
  and headless engines were measured).
- A screen reader; any WCAG conformance (no claim made).
- Any DAW import of the MIDI export (optional per A58); Windows or Linux MIDI readers.
- Any alphaTex reader other than alphaTab's own; any third-party MHD reader (none exists by
  design).
- Guitar Pro 7/8 (deferred, G9).

### 3.4 Deferred to a later phase (recorded decisions)

- A10, the implicit `repeatStart` (Phase 3, A58).
- S3/A9, edit-to-paint latency (Phase 3, A16).
- Local drafts (Phase 3); accounts, cloud persistence and server-side MHD rules (Phase 4).
- Hand-split playback and one-hand practice (Phase 2, A18).
- Independent GP3–GP8 import evidence and the direct Guitar Pro check (Phase 7, A17, A58).
- MIDI file import (post-v1, Q4).
- Runtime notation re-theming (`applyTheme`) and a dark notation paper (later work, T4).

### 3.5 Requires an explicit owner decision

| ID | Decision | Packet |
|---|---|---|
| D-MHD | Declare MHD v1 stable (A24, S-4) — yes or not yet | `mhd-v1-stability-decision.md` §6 |
| D-P1-MHD | If not yet: Phase 1 closes with MHD v1 ready but undeclared | same |
| D-LEGAL | Does the legal review (G5) gate the Phase 1 declaration, or only the first exposure of a build? | §2 G5 |
| D-P1 | The Phase 1 declaration itself (G8) | §2 G8 |
| optional | Revisit A46 (slurs in the GP7 export) now that the writer no longer crashes; report the D-2 defect upstream to alphaTab (owner work) | ADR-0009 *Consequences* |
| optional | Pause after the score ended reads "stopped"; Pause during startup keeps the previous state. The closure package recommended keeping this (no defect); A58 does not record it | closure decision package §2, §12 |

## 4. Documented non-blocking limitations

None of these blocks Phase 1 under the recorded decisions. Each is documented where cited.

1. **Lazily drawn part of the previous score:** if such a part fails to draw while a newer load
   waits for its first answer, the error is attributed to the newer load. The load fails loudly
   (`render-failed`), the Studio restores the committed score, and *Try again* works. This needs
   request identity on alphaTab's worker errors, an upstream change (MUSIC_ENGINE.md §5 *Render
   readiness*; closure decision package §17.2).
2. **alphaTab 1.9.0's own resize and `render()` errors are not reported** (uncaught in its
   worker), so a failure in a view change cannot be shown (same sources).
3. **The first load also waits for alphaTab's music fonts** before sending the score (the render
   gate). The effect on first-load latency was not measured.
4. **A restored score is stopped** at its restored position and does not resume. Download
   completion is not observable from the page (MUSIC_ENGINE.md §3.4b).
5. **Real player-load failures are produced only through a test seam.** Real render failures are
   produced by corrupting the worker message (MUSIC_ENGINE.md §3.4b *Limitations*).
6. **A29 exception:** documents with a repeat end after an earlier repeat end and no own start play
   in alphaTab's order with a warning (A58, Phase 3).
7. **No Studio MIDI download** (`exportMidi` exists; no exit criterion asks for it).
8. **Rim shot on GM 40:** GM 40 is kept; the mark is lost and reported (A6/A58).
9. **GP7 export:** losses classified in COVERAGE.md (alphaTab and GP7 format limits); slurs left
   out (A46); no Guitar Pro claim.
10. **The minified alphaTab chunk carries no licence header** (found by this package). The served
    unminified file and `/legal/notices` carry the notices. Whether that is acceptable is legal
    question L-4. No change is made here.
11. **`/studio/local` and `/legal/notices` are unlinked**, and no deployment exists. Under S-4
    `/studio/local` may not be linked or deployed before the MHD decision, and no build may be shown
    to users before the legal review. *(Wording corrected 2026-12-20: it said "no page with an MHD
    download", which no owner decision states beyond `/studio/local`; owner decision package §3,
    D-1.)*

## 5. Automated evidence for the RC code

The RC code (`94fd7bc`) is byte-identical to the final state of the closure branch (`821e1b2`,
merged without changes). The full local validation recorded in the closure decision package §17.5
therefore applies to it:

| Check | Result (2026-12-17, closure package §17.5) |
|---|---|
| clean worktree `pnpm install --frozen-lockfile` | passes; patched core reproduced; D-2 tests 115/115 |
| `pnpm format:check`, `git diff --check`, `pnpm depcruise` | clean; no violations (464 modules, 1 507 dependencies) |
| `pnpm turbo run lint typecheck test build --force --concurrency=4` | 36/36, 0 cached; music-model 925, music-engine 2 716 (7 skipped), web 125, ui 61, design-tokens 50, api-client 2, spike S2 677 (4 skipped), S6 32 |
| `CI=1 pnpm test:e2e` (Playwright Chromium, Firefox, WebKit) | web 429 passed, 3 skipped, 0 failed, 0 flaky; S1 spike 2 passed |
| test hooks | absent from the production build, present in the test build |
| PHP `composer lint` | Pint passed, Larastan 0 errors |

**CI for `94fd7bc` (run 50050459130):** JS green, PHP green, **E2E failed**: 428 passed, 3
skipped, **1 failed** on both attempts (retries 1). The failed test was WebKit
`apps/web/e2e/studio-local-scroll.spec.ts:122`, *playback follows the cursor; pausing with the
cursor in view does not move the page*. At line 134, 20 frames after Play, the page had scrolled
466 px where the test expects 0: the page followed the cursor before the cursor left the first
system. The identical tree passed on PR #78's own CI run (`821e1b2`, run 50040612115), so the
failure is intermittent. It has not been seen before: the earlier `main` failure (`3a107ca`) was the
S1 spike's theme test, fixed since.

**Local reproduction attempt (2026-12-17, test build, Playwright WebKit, no retries):**
- `:122` alone, `--repeat-each=10` (6 workers): **10/10 passed**.
- The whole scroll spec, three engines, `--repeat-each=5 --workers=10`: 57 passed, 3 failed, and
  `:122` passed 15/15. The 3 failures were a **different** test (*loading a score does not scroll
  the page*, WebKit): the score stayed "loading" past the 30 s timeout at a load average of 101 on
  12 cores. That is consistent with the machine saturation recorded in earlier audits, but it is
  not proven to be only that.

**Classification:** an intermittent WebKit failure in CI, **not reproduced**; cause unknown. It is
not known whether this is a test-timing problem (the frame count after Play under CI load) or a
product scroll behaviour (an early follow scroll after the first Play, which builds the Playback
MIDI, ADR-0008). Neither the test nor the scroll handler (`packages/music-engine/src/browser/scroll-handler.ts`)
changed in PR #78; both last changed by 2026-12-11 (Studio view mode, PR #70). PR #78
changed render readiness, which runs before Play. This package changes no code. **G7 is not met
until CI is green on the closing commit.** The next steps are owner actions: re-run the job, or
download the run's Playwright artifact (uploaded by the job) for the trace, then open a fix task if
the failure is real.

**Root cause found (2026-12-17, investigation on `phase1/studio-scroll-stale-layout`, commit
`86a8646` (its message corrected; first recorded as `2605edf`); merged, PR #79 (`2366d0e`)):** a **product defect** in the engine's load-stable scroll handler, not a
CI-only flake. The Studio shows a hint above the score until the score is ready. alphaTab renders
the score, and the handler judges whether the first system is in the window, before the hint goes,
when the score is about 30 px lower. At 1280 × 600 the first system's top is at 540–564 px in the
Playwright engines, only 36–60 px into the window, so slightly different font metrics (CI's Linux
runner) put it below the window at the render. Play then scrolled the page by ≈ 450 px although
the system was in view. Evidence:
- A viewport sweep reproduces it deterministically: at 1280 × 560 the system is in the window at
  ready, yet Play scrolls by 445 px (WebKit) and 449 px (Chromium), 3 of 3 runs.
- A browser test that sizes the window from the measured layout fails without the fix in all three
  engines (445, 449 and 466 px; CI showed 466 px).

The fix: a system found out of the window before Play is checked again at Play. It has regression
tests in Node and in the browser. The full CI-mode e2e suite passes locally on that branch (web 432
passed, 3 skipped, 0 failed, 0 retries). Remaining, **pre-existing and not changed by the fix**: in Firefox only, alphaTab's post-load
`scrollToCursor` can scroll the page during a load (measured: 3 of 6 loads when the first system is
below the window, 1–2 of 6 at borderline window heights where it is in the window once ready;
Chromium and WebKit 0). The borderline case is a defect against the handler's own rule. Its user
impact (a jump of ≈ 450–500 px while opening a file in a short Firefox window) and the two options
are in MUSIC_ENGINE.md §5 (merged with the fix). It needs an owner decision and does not block the fix. *Update (2026-12-17): the owner chose "loading never scrolls the page"; fixed on
`phase1/studio-load-never-scrolls` (merged, PR #81, `812b7e5`) — `forceScrollTo` scrolls only after playback; Playwright
Firefox 40/40 runs of the new regression tests and 40/40 loads at 560–600 px without a scroll; not a real
Firefox release check. Recorded in MUSIC_ENGINE.md §5.* **G7 stays not met** until CI is green on the
closing commit (the fix is merged, PR #79; CI for `2366d0e` was running when this was recorded); the CI artifact was not accessible (download needs GitHub
authentication).

**Checked again for this package (2026-12-17):** a fresh production build of `apps/web`
(`pnpm turbo run build --filter=@musichub/web --force`, 7/7 tasks) with `check:test-hooks absent`
passing (107 files). The artifact facts of the legal package §4 come from it.

## 6. Consistency audit (2026-12-17)

Documents checked against each other: both audits, the closure package, the MHD readiness audit,
ADR-0002, ADR-0009, ROADMAP.md, PROJECT_SPEC.md, AGENT_RULES.md, `packages/music-engine/COVERAGE.md`,
MUSIC_ENGINE.md, AGENTS.md, `patches/README.md`, and `/legal/notices`. No technical decision was
changed. Dated history and changelog entries were left as written; corrections are added notes or
current-status sentences.

| Where | Found | Correction |
|---|---|---|
| ADR-0009 status | "Implemented on `phase1/closure-decisions`, not merged" | merged, PR #78 (`94fd7bc`); legal review pointer to the RC package |
| AGENTS.md status line | closure decisions and D-2/D-3 "not merged"; "Guitar Pro … checks and the A10/D1 decision outstanding" (contradicts A58: A10 → Phase 3, Guitar Pro → Phase 7) | merged (PR #78); the remaining gates as in §2; pointer to this document |
| Final exit audit §12; closure package §14, §16, §17 | "implemented on `phase1/closure-decisions`, not merged" | an added note: merged in PR #78; current status here (text kept) |
| MHD readiness audit §10 | "implemented on branch `phase1/mhd-v1-format-decisions`, not merged" | an added note: merged in PR #77 |
| MUSIC_ENGINE.md §3.4b *Limitations* | "API.md does not define the byte count" (stale since S-2) | states the S-2 decision (client and server 50 000 000 bytes) |
| ROADMAP.md §Phase 1 status paragraph | "the dark-theme run waits for `applyTheme`" (stale since A58) | an added note: the dark-theme run exists (A58); the legal review is still open |
| ROADMAP.md §Phase 1 | the final exit audit named as the current consolidated status | this document named as the current status; earlier audits kept as history |
| `packages/music-engine/COVERAGE.md` PlaybackController *Not verified* | "any browser (Chromium, WebKit, Safari, Firefox)" (stale since PR #42 and later) | an added note: Playwright engines now cover the real `AlphaTabApi`; Google Chrome, a Firefox release, Safari and listening remain unverified |

Checked and consistent: PROJECT_SPEC §2.1 (no Guitar Pro claim, Phase 7) and §7 (ADR-0009 the only
modification); AGENT_RULES §4 rules 5 and 7; the GP7 fixture README (no Guitar Pro claim);
ADR-0002 A58 (its D-2/D-3 update note); `/legal/notices` against ADR-0009 (both files named, patch
shown, source URL given, no compliance claim); `patches/README.md`.

## 7. Remaining Phase 1 completion gates (summary)

*Superseded as current status (2026-12-19): see `docs/audits/2026-12-19-phase1-owner-decision-package.md` §1 and §4. The text below is the 2026-12-17 summary; the "currently red" CI state was resolved by PR #79 and CI was green on later baselines.*

1. **G1–G3:** run `real-browser-checklist.md` in Google Chrome, a Firefox release and Safari.
   *Owner or a tester, on real browsers.*
2. **G4:** run `audio-output-checklist.md` A1–A5 in each browser; the owner signs A2 (pedal) and A4
   (mute/solo). *Owner personally.*
3. **G5:** the legal review of `/legal/notices` and the modified alphaTab (L-1 to L-10). *The owner
   or qualified counsel, external to the code work.* Plus decision **D-LEGAL**.
4. **G6:** decision **D-MHD**, and **D-P1-MHD** if needed. *Owner.*
5. **G7:** CI and the full local suite green at the closing commit. *Automated.* **Currently red**
   at `94fd7bc` (one intermittent WebKit e2e failure, §5): re-run or investigate first. *Owner
   action, since it touches the remote.*
6. **G8:** the Phase 1 declaration. *Owner.*

Any defect found in G1–G5 becomes its own fix task and re-opens G7 for the fix commit.

## 8. Evidence records

Results of G1–G6 go into a dated section appended to this document (§9 onwards), or into dated files
in `docs/audits/2026-12-17-phase1-rc/` referenced from here. The checklists' existing text stays as
the procedure that was used.

## 9. Evidence log

| Date | Gate | Record |
|---|---|---|
| 2026-12-17 | G7 | CI run 50050459130 for `94fd7bc`: JS green, PHP green, **E2E failed** (WebKit `studio-local-scroll.spec.ts:122`, 1 of 432; not reproduced locally in 25 runs; §5). G7 not met |
| 2026-12-17 | G7 | Root cause of that failure found: a stale-layout decision in the scroll handler (product defect), fixed with regression tests on `phase1/studio-scroll-stale-layout` (`86a8646`, first recorded as `2605edf`; merged, PR #79, `2366d0e`; §5). G7 still not met |
| 2026-12-17 | G7 | CI green on `main` for `2366d0e` (PR #79), `f2a2769` (PR #80) and `812b7e5` (PR #81, loading never scrolls the page): runs 50081164115, 50091227624, 50110563555, all jobs green |
| 2026-12-17 | G1–G3 | Real-browser validation (§10): Google Chrome 159.0.8154.59 automated checklist 55/55 (production build); Firefox and Safari blocked |

## 10. Real-browser validation (2026-12-17)

Owner task *Phase 1 Release Candidate — Real Browser Validation*. Baseline `main` = `origin/main` =
`812b7e5` (PR #81 merged), clean; branch `phase1/rc-real-browser-validation` (merged, PR #82, `6c92e4d`). No application code
changed. Machine: macOS 26.7.3 (25G342), `x86_64`, `hw.model` MacBookPro16,1. Playwright
results of its own engines (Chromium, Firefox, WebKit; §5) are **not** counted here.

### 10.1 Browser availability

| Browser | Installed | Version | Runnable for this validation | Status |
|---|---|---|---|---|
| Google Chrome | yes, `/Applications/Google Chrome.app` (`com.google.Chrome`) | **159.0.8154.59** | yes, driven by Playwright through its `chrome` channel: the installed Chrome binary with a fresh temporary profile (not the owner's), under automation | **run (automated)** |
| Mozilla Firefox | **no** (no release, Developer Edition or Nightly in `/Applications` or `~/Applications`; Spotlight finds none) | — | no | **BLOCKED / not run** |
| Apple Safari | yes, `/Applications/Safari.app` | **27.2** (WebKit 21625.2.8.18.4 per `safaridriver --version`) | **no**: `safaridriver` starts, but a session fails with "You must enable 'Allow remote automation' in the Developer section of Safari Settings to control Safari via WebDriver." The setting was not changed (it is the owner's). The agent's screen control cannot operate browsers (read-only), so no manual run either | **BLOCKED / not run** |

### 10.2 Google Chrome 159.0.8154.59 — results

**Method.** Two automated runs, each recorded with exact counts and no retries:

**A. The existing e2e suite in Google Chrome** (147 tests, the test build with hooks, headless, 6
workers; a temporary config adding the project `{ channel: 'chrome' }` to `playwright.config.ts`, not
committed): **94 passed, 52 failed, 1 skipped**. Every one of the 52 failures is the same: the tests'
"no console errors" check received `Failed to load resource: the server responded with a status of 404
(Not Found)`. Its source is `http://localhost:…/favicon.ico` (traced: Google Chrome requests the
favicon; Playwright's Chromium does not; the app has none). Diagnostic, not the result: the same run
with a temporary `public/favicon.ico` (removed right after) gave **146 passed, 1 skipped, 0 failed**.
The skipped test is the gated S3 benchmark. So, apart from the missing favicon, every existing
scenario — downloads (GP7, alphaTex, MusicHub file, *Save as copy*), view mode, transport, loop,
metronome and count-in, replacement and rollback, render reliability, accessibility, themes,
attribution, notices — passes in the installed Google Chrome.

**B. The checklist harness** (`apps/web/e2e/real-browser/studio-checklist.rc.ts` with
`apps/web/playwright.real-browser.config.ts`, committed; a **production build**, test hooks checked
absent; **headed** Chrome window, 1 worker): final run **55 passed, 0 failed, 0 skipped**.

| Checklist step | Executed in Chrome | Result | Repetitions |
|---|---|---|---|
| R1 — 18 E1 fixtures: ready text, tracks, notation drawn, Play (clock runs), Pause, Play, Stop (back to the start bar); no page scroll while opening | automated | **pass** | final run 18/18; before it, 3 × 18 = 54/54 |
| R2 — `notation-semantics.mhd.json` drawn when "ready" is reported (> 10 drawn elements at the moment of ready) | automated | **pass** | 1 (plus 1 in the first development run) |
| R3 — GP7 files written by MusicHub (`band.gp`, `synthetic-fingering.gp`) open, drawn, play | automated | **pass** | 1; downloads in run A |
| R4 — rapid switching (three rounds of three files): last request wins, no page scroll | automated | **pass** | 1 (3 rounds) |
| R5 — broken GP/MusicXML/text files keep the open score with mute and hidden track; without a score, the failed state; a valid file opens after | automated | **pass** | 1 (+3 in a development run) |
| R6 — render failure in the worker (the checklist's fault snippet): failure shown, *Try again* from the keyboard keeps focus on *Score file*; with a committed score, "The previous score was restored." | automated | **pass** | 1 |
| R7 — zero-width score area: nothing sent and nothing ready until it has a width; then ready | automated | **pass** | 1 |
| R8 — seek (*Go to bar*), Pause, Stop, following | automated in the scroll scenarios below; the end-of-score stop and the seek slider in run A | **pass** | 30 |
| R9, R10 — tracks, mixer, layout, zoom, loop, speed, metronome, count-in | run A (`studio-view-mode.spec.ts`) | **pass** (controls only, nothing listened to) | 1 |
| R11 — attribution visible, unclipped, uncovered in the dark and light app themes on the light paper; `/legal/notices` sections; patch and modified source served (HTTP 200) | automated (screenshots attached to the Playwright report) | **pass** | 1 |
| R12 — console errors | every test | only the expected ones (below) | all |
| Audio heard (R1 "sound is heard"; the audio-output checklist) | **not done** | — | — |

**Page scrolling (PRs #79, #81), observed by position, not by callbacks.** In each run every scroll
event of the document was recorded from the first script. In 3 placements × 10 runs each, 30 runs,
all passed:
- first system in view at 1280 × 720;
- borderline: below the window under the loading layout, in it once ready;
- below the window even when ready;
both window heights from the measured layout.

| Check | Observed |
|---|---|
| Opening, ready, then two replacements (`attribution-12-bars` → `guitar-and-piano` → `attribution-12-bars`) | **0 scroll events**, `scrollY` 0 in 30/30 runs |
| Play with the first system in the window | page unchanged 20 frames after Play (20/20) |
| Play with the first system below the window | page scrolled so the system is in view (10/10) |
| Following during playback | the page moved on to a later system, cursor in view (30/30) |
| Pause with the cursor in view | `scrollY` unchanged for 20 frames (30/30) |
| Manual scroll (wheel) while paused | stayed where the user put it for 20 frames (30/30) |
| *Go to bar 2* while paused | position moved, page did not; the next Play brought the cursor's system into view (30/30) |

R1, R4 and R5 also recorded no scroll event while opening and replacing.

**Console errors observed in the final run:**
- **51 × the `/favicon.ico` 404** in 50 tests. Recorded, not failed: matched by its source URL only.
- **3 × alphaTab's own `[AlphaTab][ScoreLoader] Score import failed … Unexpected end of data`** in R5, one for each deliberately broken Guitar Pro read.
- The render errors of the deliberately corrupted worker messages in R6.
- **No other console error or uncaught page error.**

**Stop position, recorded:** after Stop the clock read 0, 10.67 ms (one audio output buffer, as
`studio-local.spec.ts` documents) or 62.5 ms (`mx10`: with the A–B loop on, Stop can land on the loop
start, the leading grace's lead-in on the audio clock, MUSIC_ENGINE.md §3.5). The Studio showed the
start bar in every case.

**Development runs, recorded honestly:** the first full harness run gave 48 passed, 7 failed. All
seven were harness assertions stricter than the documented contract:
- six R1 cases demanded a clock reading of exactly 0 ms after Stop (one buffer and the lead-in, above);
- R5 rejected alphaTab's own import-failure log for deliberately broken files.

They were corrected to the checklist's criteria (start bar; only that alphaTab message allowed and
counted), then rerun: R1 and R5 × 3 = 56/57, the remaining failure being the `mx10` loop-start
reading above; R1 × 3 = 54/54 after the start-bar criterion. The final run then gave 55/55. No
application behaviour was changed.

**Limitations of this Chrome evidence:**
- Automated, under Playwright's control (CDP), with a fresh profile and no extensions; run A was headless.
- No person watched the steps.
- Nothing was listened to; audio output on real hardware remains G4.
- Downloads were checked as files written, not opened in other applications.
- One machine (macOS, `x86_64`); Windows and Linux Chrome not run.

*(Resolved 2026-12-19 by PR #85, §12; the finding is kept as recorded.)* **Finding (non-blocking, not fixed here):** the app has no favicon, so Google Chrome logs a 404
console error on every page load. Cosmetic, no functional effect; a separate task can add an icon,
which is a design asset.

### 10.3 Firefox and Safari

- **Firefox release:** BLOCKED / not run; no Firefox is installed. To unblock: install a current
  Firefox release on the machine and run `real-browser-checklist.md` by hand. Playwright cannot drive
  a Firefox release, so the harness does not apply.
- **Safari 27.2:** BLOCKED / not run. To unblock, either:
  - the owner runs `real-browser-checklist.md` by hand; or
  - the owner enables *Safari → Settings → Advanced → Show features for web developers*, then
    *Developer → Allow remote automation*, after which an automated WebDriver run could be prepared.
    The harness uses Playwright, which cannot drive Safari, so it would need a WebDriver client;
    that is not built here.

### 10.4 Gates after this validation

G1 partly verified (automated Chrome only; audio and a person's run open). G2 and G3 blocked. G4
listening, G5 legal review, G6 MHD v1 decision and G8 the Phase 1 declaration remain open and
unaffected. G7 is green on the current `main` and must be re-checked on the closing commit. G9
(Guitar Pro) stays deferred to Phase 7, with no compatibility claim. **Phase 1 is not complete; MHD v1
is not declared stable.**
| 2026-12-19 | G4 | Audio preflight in Google Chrome 159 (§11): 5/5 preflight tests; one AudioContext, at most one connected worklet node, no playback Alert; checklist made executable (startup, engine vs device rule, master volume and repeated playback steps, evidence table). **Listening PENDING** |

## 11. Audio-output preflight (2026-12-19)

Owner task *Phase 1 Release Candidate — Audio Output Validation Preflight*. Baseline `main` =
`origin/main` = `6c92e4d` (PR #82 merged), clean; branch `phase1/rc-audio-preflight` (merged, PR #83, `4c4ef0d`). No application
code changed. **Nobody listened: every listening result stays PENDING**, and nothing here is
evidence of sound, sound quality, continuity or musical correctness.

### 11.1 What was measured

**Method:** `apps/web/e2e/real-browser/audio-preflight.rc.ts` (the isolated real-browser harness,
`playwright.real-browser.config.ts`; never run by CI). It ran in the installed Google Chrome
159.0.8154.59, headed, on a production build (test hooks absent), started with `--mute-audio`: the
audio engine runs fully and nothing comes out of the speakers. A wrapper installed before the page's
scripts records every `AudioContext`, every `resume()` call and every `AudioWorkletNode`. alphaTab's
API exposes none of them (MUSIC_ENGINE.md §5 *Audio start*), so this is test instrumentation only.

**Results:** P1–P4 × 3 runs = 12/12 passed; P5 × 3 = 3/3; one final run of all five = 5/5.

| # | Scenario | Observed (identical in every run) |
|---|---|---|
| P1 | First Play (`mx01`) | No `AudioContext` before a score is opened. Exactly one, created when the first file is chosen (user activation present), 44.1 kHz, `running` from creation. No `resume()` call was needed in Chrome. Base latency 5.8 ms. Output latency read 192 ms under `--mute-audio`, not representative of a real device. On Play: one worklet node connected, the audio clock advancing, no playback Alert. Pause holds the clock. After Stop the clock reads 11.6 ms (one 512-sample buffer at 44.1 kHz) and no node is connected. One audio output is listed (labels not requested). Chrome reports no autoplay policy through `navigator.getAutoplayPolicy` |
| P2 | Pedal fixture (`piano-grand-staff`) | Duration shown 0:09; plays to its end and stops by itself; no Alert; no import notes |
| P3 | Mixer and master volume while playing (`band-repeats`, `mx09`) | Mute, Solo, track volume and master volume 0 → 100: the clock keeps running, no Alert; no import notes, so no shared-channel conflict for either file |
| P4 | 20 Play/Stop cycles, 10 replacements, a failed import, Play | Still exactly **one** `AudioContext`, `running`. alphaTab creates a new worklet node for every Play (31 in all) and disconnects the old one on Pause or Stop (`AlphaSynthAudioWorkletOutput._stop`, read in 1.9.0's source): **1 connected while playing, 0 after every Stop**, so live audio nodes do not grow. No Alert |
| P5 | A failed import while a score plays (`mx09` looping) | Playback **does not stop**: the clock keeps advancing, the status stays "Playing …", one node stays connected |

**What alphaTab does at audio start** (MUSIC_ENGINE.md §5 *Audio start*; checked against the code):
- The `AudioContext` is created when the API is created, which happens at the first open. Firefox and
  Safari create it `suspended`, and Play resumes it.
- The Studio's only evidence of sound is alphaTab's audio positions. With no positions within 5 s,
  it shows "No sound yet"; with none for 2 s during playback, "The sound stopped".
- A blocked context and a missing output device cannot be told apart, and physical audibility is not
  detectable. The owner protocol's engine-versus-device rule (`audio-output-checklist.md` §0.3) is
  built on exactly these signals.

### 11.2 Scenario audit and automated coverage

| Checklist step | Fixture | Automated evidence of the underlying behaviour | Only a listener can confirm |
|---|---|---|---|
| A1 basic playback | `mx01`, `mx11` | Node `controller-offline.test.ts` (plays to the end, pause, resume, speed); Playwright `studio-local.spec.ts` (audio clock and cursor move); `studio-local-audio.spec.ts` (no-sound warning, recovery, SoundFont failure, no Web Audio); preflight P1 | sound present, in time with the cursor, no crackle; Pause and Stop silence at once |
| A2 sustain pedal | `piano-grand-staff.mhd.json` | `pedal.test.ts`, `pedal-equivalence.test.ts`, `pedal-large.test.ts` (note-off placement in the Playback MIDI: rules 1–4, both staves, repeats); preflight P2 | P1–P6: overlap under the pedal, release at pedal-up, nothing hanging. **No automated test listens to the result** |
| A3 E1 correctness | the 18 E1 fixtures | `s5-parity.test.ts` (notes equal to alphaTab's MIDI), import goldens, Playwright and Google Chrome runs | instrument, order, repeats, tempo, graces, ties as heard |
| A4 mute, solo, track volume | `mx09`, `band-repeats` | `controller-offline.test.ts` (*mute, solo and volume act in the synthesizer*, energy compared); `controller.test.ts` (shared channels, last track wins); `studio-view-mode.spec.ts` (button states); preflight P3 | the right track silenced, soloed or quieter |
| A4.4 master volume | `mx09` | `controller.test.ts` (the value reaches alphaTab; out-of-range refused); preflight P3. **No automated test checks its effect on the output** | quieter and louder together, silence at 0 |
| A5 failed and interrupted loads | `mx09`, `broken.gp`, `band-repeats`, `guitar-basic`, `notation-semantics` | `studio-local-failed-open.spec.ts`, `studio-local-replacement.spec.ts`, `studio-local-load-rollback.spec.ts`, `studio-local-render-reliability.spec.ts`; preflight P5 | no gap, no stuck or doubled sound, the restored score heard |
| A7 repeated playback and clean-up | `mx11`, `band-repeats`, `mx09`, `piano-grand-staff` | `controller.test.ts` and `create-browser-playback.test.ts` (listeners and dispose); preflight P4 (one context, at most one connected node) | no doubling, no growing delay or crackle |

### 11.3 Findings

- **F-1, checklist ambiguities corrected:**
  - A4.1's loop instructions now name the actual controls (bar-number fields and the "Loop off/on"
    box).
  - §0's no-sound case now names the exact Alert ("No sound yet", 5 s) and status text.
  - A5.1 records that playback continues.
  - A4.4 (master volume) and A7 (repeated playback) were added as required steps at the owner's
    request.
  - No acceptance criterion was removed or relaxed.
- *(Resolved by PR #85, §12; kept as recorded.)* **F-2, minor, not fixed:** after a load the status line sometimes reads "Stopped <file>." instead of
  "<file> is ready to play: N tracks." It happened at the same load in 2 of 3 runs of P4's
  replacement sequence, after the previous score had been played. Accurate about the transport, but
  the track count is missing. The likely cause, not confirmed: `local-viewer.tsx` re-reads the clock
  state at load (`lastPlayback`) and a later clock transition sets the settled state. It does not
  affect sound. A separate task can fix it.
- **F-3, recorded:** in headless mode Playwright starts Chrome with `--mute-audio`, so earlier headless
  runs produced no audible output. The headed harness run of 2026-12-17 was not muted and may have
  played sound through the machine's speakers. Nobody listened, and nothing was claimed from it.

### 11.4 What the owner does next

Run `audio-output-checklist.md` §0.1 (start), §0.3 (engine vs device rule), A1–A5 and A7 in each
available browser, and fill its evidence table:
- **Google Chrome:** installed.
- **Safari:** installed; a person can run it by hand.
- **Firefox:** install a release first, or record it as BLOCKED.

G4 stays **PENDING** until then. G5, G6 and G8 are unchanged and open, G7 is to be re-checked on the
closing commit, and Guitar Pro stays deferred to Phase 7. **Phase 1 is not complete; MHD v1 is not
declared stable.**
| 2026-12-19 | all | Release gate reconciliation and owner decision package: `docs/audits/2026-12-19-phase1-owner-decision-package.md` (current gate status, open findings, owner decisions D-1 to D-5, completion criteria). No gate promoted; no new listening, legal, browser or Guitar Pro evidence |
| 2026-12-19 | G10 | F-2 (status line "Stopped <file>." after a load) and the missing favicon fixed with regression tests on `phase1/studio-favicon-status` (not merged; §12). No gate status changed |
| 2026-12-20 | G7, G10 | PR #85 merged (`f8b974c`), CI green (run 50541384126): F-2 and the missing favicon resolved; D-5 closed; MHD exposure wording aligned with A24 and A57 S-4 (owner decision package, updated). No gate changes status |
| 2026-12-24 | G10 | **Defect F-GP5 found in the owner's manual run** of `/studio/local`: no Guitar Pro 3, 4 or 5 file with a header tempo could be opened (`positions-not-increasing`). Fixed with regression tests on `phase1/gp3-5-tempo-import` (merged 2026-12-28, PR #87, `f7183d6`; §13). No gate status changed |
| 2026-12-24 | — | **Owner report, aggregate only:** the owner stated that they had tested the local Studio page themselves, that everything they tested worked and that the session was complete. No browser, version, commit, build, fixture, checklist step or listening result was given. The report came before PR #87 was merged, and on the same day the owner had reported the `.gp5` failure above. It is not evidence for any row of G1–G4 and changes no status |
| 2026-12-28 | G7 | PR #87 merged as `f7183d6`. CI on the PR's head `108aeba` green (run 51819936918: JS, PHP, E2E). The push run on `f7183d6` itself: owner decision package §6 |

## 12. Fixes of F-2 and the missing favicon (2026-12-19)

Owner task *Studio Release Polish — Favicon and Post-Load Status Consistency*. Baseline `main` =
`origin/main` = `64499d9` (PR #84 merged); branch `phase1/studio-favicon-status`; merged as PR #85
(commits `0b299d8`, `508877b`; merge `f8b974c`, CI run 50541384126 green, 2026-12-20).
§10.2's and §11.3's records of both findings are kept as they were written; this section records
the fixes. No release gate changes status because of them.

**F-2: fixed.**
- *Reproduced first:* with Play, then Stop, then the next file opened at once, Playwright Firefox
  showed "Stopped <new file>." in 3 of 18 loads. Chromium and WebKit showed it in none. Waiting for
  the Stop to reach the clock before opening: 0 of 36.
- *Root cause, traced:* the status line took any settled clock change after `ready` as the open
  score's. A Stop pressed just before a replacement, or the load's own stop of the player, can reach
  the clock after the view was reset for the new file. Firefox showed this. In that window a poll
  could run before React had committed the new status, so the previous score's Stop was recorded and
  then shown on the new score.
- *Fix (state level, no timer, no browser check):* `trackerPoll`, `trackerCommitted`,
  `trackerReplaced` and `trackerPlayRequested` in `apps/web/src/lib/studio-status.ts`, used by
  `local-viewer.tsx`. A score shows a playback state only once Play has been pressed on it. A view
  reset for another score (`resetView`) and every commit (load, replacement, restored score) start
  over, and a commit also clears a state queued for the previous score. Latest-request-wins and the
  transactional replacement are unchanged.
- *Final rule (pre-PR audit, 2026-12-19):* after Play, a state is shown only once that Play's
  attempt has started, when the clock reads `waiting` (from Play to the first audio position) or
  `playing`. Each load gets a fresh clock and refuses the old score's events (`controller.ts`). So
  the remaining risk was a load-induced transition of the *new* score's clock (Firefox: a post-load
  `paused`, then the player's `stopped`) arriving just after a quick Play, briefly announced as
  "Stopped". It is no longer announced; no timer is involved.
- *Regression coverage:*
  - 13 unit tests in `studio-status.test.ts` (count corrected 2026-12-20). Ten cover the initial
    load, a replacement right after Stop, the F-2 window, the end of the score after Play, Play with
    a stale clock reading, repeated opens, a restored score, a not-ready poll, and two existing
    contracts: a Play that never sounds and is then stopped stays "ready to play", and Play
    announces "Playing" with no "Stopped" before it. Three cover the final rule: the load's stop
    arriving just after Play is not announced (fails with the previous rule); Play whose first
    position comes before the next poll; and Pause in the startup window.
  - `apps/web/e2e/studio-local-status.spec.ts` asserts the visible status. It covers the initial
    load with Play, Pause and Stop; repeated replacements right after Stop; a replacement while
    playing; a failed import keeping the open score's status; a failed replacement restoring the
    previous score as "ready to play"; and a stale completion, where two files are opened at once.
  - *Results:* with the previous `local-viewer.tsx` the replacement test failed 3 of 5 Firefox
    runs. With the fix it passed 25 of 25 Firefox runs (150 loads).
  - *A regression caught before commit:* a first version also forgot the clock's last reading on
    every Play. The full e2e suite caught it in all three engines:
    `studio-local-audio.spec.ts:80` (a Play without sound, then Stop, showed "Stopped") and
    `studio-local-a11y.spec.ts:204` (an extra "Stopped" announced before "Playing"). Now only a
    stale `playing` is forgotten, and both contracts are unit-tested.
  - After that correction, the audio, accessibility, status and icon specs passed 216 of 216 (three
    engines × 3).
  - After the final rule (pre-PR audit): the status, audio, accessibility, icon and view-mode specs
    passed 315 of 315 (three engines × 3); the Firefox replacement test passed 10 more of 10 (35 of
    35 in all); the full CI-mode suite gave 468 passed, 3 skipped, 0 failed, 0 flaky, 0 retries; GitHub
    CI is green on the merge `f8b974c`. All of this is automated evidence in Playwright's engines,
    not a person's run in a release browser.

**Missing favicon: fixed.**
- `apps/web/src/app/favicon.ico` follows the Next.js App Router `favicon` file convention: one
  `<link rel="icon" href="/favicon.ico?favicon.<hash>.ico" sizes="48x48" type="image/x-icon">`
  (as the production build emits it) and no other icon declaration.
- The icon is 2.4 KB, with 16, 32 and 48 px PNG images. It is generated by
  `apps/web/scripts/generate-favicon.mjs` from `@musichub/design-tokens` (`accent.default` and the
  canvas colour), with no new dependency.
- It is provisional, like the accent (DESIGN_SYSTEM.md §4.1).
- `apps/web/e2e/app-icon.spec.ts` checks that `/favicon.ico` returns 200 with an icon media type and
  the three sizes, and that `/`, `/studio/local` and `/legal/notices` declare exactly one icon.
- *Production build:* `/favicon.ico` returns 200 with `image/x-icon`, byte-identical to the
  committed file, and each of the three pages declares that one icon (test hooks absent).
- *Installed Google Chrome 159.0.8154.59:* the real-browser harness (R1's 18 fixtures, R2, R11; 20
  tests, production build) passed with **0** favicon 404 console messages, against 51 on 2026-12-17
  (§10.2).

## 13. Guitar Pro 3–5 import defect (2026-12-24)

Found by the owner while testing `/studio/local` by hand on `bd1d367`: a `.gp5` file did not open.

- **Cause:** alphaTab 1.9.0's reader for these formats (`Gp3To5Importer`) always puts the header tempo
  on bar 1 twice, once with the bar and once after all bars. The importer copied both, and MHD
  refuses two tempo changes at one position (`positions-not-increasing`). Files written for the
  tests in GP 3.00, 4.06, 5.00 and 5.10 all failed the same way, so the defect was in the formats,
  not in one file.
- **Why it was not found before:** no GP3–GP5 file existed in the repository. The E1 fixtures are
  MusicXML and MHD, and the committed `.gp` files are GP7 files MusicHub wrote. Independent GP3–GP8
  evidence is Phase 7 work (ADR-0002 A17), so the gap was known, but not this failure.
- **Fix:** `packages/music-engine/src/import/master-bars.ts` puts a bar's tempo changes in position
  order and keeps one per position. A repeated tempo is dropped; of different tempos the last read is
  kept and reported. MHD, the validator and alphaTab are unchanged.
- **Known limitation:** a return to a tempo the same bar already has (80 → 90 → 80) is lost without
  an import note, and the piece then goes on at the wrong tempo. alphaTab drops the change while
  reading and leaves no trace of it in the score, so the importer can neither restore nor report it.
  A fix needs a change to alphaTab or a reader of our own: an owner decision, not taken.
- **Coverage:** `src/import/gp3to5.test.ts` and `apps/web/e2e/studio-local-gp3to5.spec.ts`, with
  three original fixtures (`fixtures/import/guitar-pro/`). Our own test writer produced them, so
  they are not Guitar Pro evidence.
- **The owner's file** (5 tracks, 42 bars; third-party content, not in the repository) opens, is
  drawn and plays in Playwright Chromium, Firefox and WebKit. A person's run in the release
  browsers is still open.

- **Header tempo of 0 or below:** the file imports at 120 bpm (alphaTab's default) without an import note. Any
  other tempo outside 20–400 bpm refuses the file.

A manual session run before this fix was made on a build without it. No gate criterion changes.

**Merged (2026-12-28):** PR #87, merge commit `f7183d6`, commits `8a9e3b3` (fix) and `108aeba` (more
tests, limitations). The merged tree is identical to `108aeba`.

| Evidence | Commit | Result |
|---|---|---|
| `gp3to5.test.ts` | `108aeba` | 54 passed |
| `pnpm turbo run lint typecheck test --force` | `108aeba` | 34/34 tasks; music-engine 2781 passed, 7 skipped |
| `CI=1 pnpm test:e2e`, local | `8a9e3b3` | 476 passed, 3 skipped, 1 flaky: WebKit `studio-local-replacement.spec.ts:273` passed on retry and then 20/20 alone; cause not proven |
| production build, hooks absent, local | `8a9e3b3` | passed |
| GitHub CI, pull request run 51819936918 | `108aeba` | JS, PHP and E2E green |

`108aeba` changed no product code after `8a9e3b3`.

**Still open:** the owner has not confirmed opening the `.gp5` file by hand on a build with the fix.
No file written by Guitar Pro is in the repository, and no Guitar Pro compatibility is claimed (G9,
Phase 7).
