# Phase 1 — release gate reconciliation and owner decision package (2026-12-19)

**Phase 1 is not complete. MHD v1 is not declared stable.** This document makes the remaining work
finite: one current status per gate, the findings that are still open, the owner's decisions, and
the actions that need no decision. It is the current status of the Phase 1 gates from 2026-12-19
on; it supersedes the gate statuses of the RC validation package
(`docs/audits/2026-12-17-phase1-release-candidate-validation.md` §2 and §7). That package keeps the
procedures, the evidence and the history (§5, §10, §11), and its checklists and decision packets
stay the documents to work from.

- **Baseline:** `main` = `origin/main` = `4c4ef0d` (PR #83, the audio preflight, merged), clean;
  this document is on `phase1/release-gate-reconciliation`. No code changed.
- **Updated 2026-12-20 after PR #85** (merge `f8b974c`; CI green): F-2 and the missing favicon
  are resolved (§2), so D-5 needs no decision (§3). The MHD exposure wording of D-1 now states
  exactly what A24 and A57 S-4 record (§3). No gate changes status; G7 is green on `f8b974c` too.
- **Updated 2026-12-28 after PR #87** (merge `f7183d6`, the current baseline): Guitar Pro 3–5 import
  is fixed (§2, F-GP5), with two documented tempo limitations. An aggregate owner test report of
  2026-12-24 is recorded (RC §11.4, log); it names no browser, build, step or listening result, so no gate
  changes status. The inputs still needed from the owner are in §7.
- **New evidence since 2026-12-17:** the Google Chrome harness run (RC §10) and the audio preflight
  (RC §11). **No** listening session, legal review, identified manual browser run, Guitar Pro check or
  owner decision has been recorded since ADR-0002 A58 (2026-12-17).
- **Status words:**
  - **PASS:** the gate's own criterion is met with the evidence it asks for.
  - **PENDING:** not performed yet, and nothing stops it.
  - **BLOCKED:** cannot be performed until something outside the project changes.
  - **DEFERRED:** moved to a later phase by a recorded owner decision.
  - **OWNER DECISION REQUIRED:** the owner decides.
  - Weaker evidence never promotes a gate: Playwright's engines are not the official browsers, an
    automated run in Google Chrome is not a person's run, and a running audio engine is not sound.

## 1. Authoritative gate table

"Blocks Phase 1" follows ROADMAP §Phase 1 *Exit* as amended by ADR-0002 A58. "Public release" means
showing any build to users.

| ID | Gate | Status | Evidence | Remaining action | Who | Blocks Phase 1? |
|---|---|---|---|---|---|---|
| G7 | CI on the final merged baseline | **PENDING for the current baseline `f7183d6`** (PR #87): push run 52180396462 was still in progress when last checked (2026-12-27 22:29 UTC): JS and PHP `success`, E2E running (§6). The green runs below belong to earlier commits and do not count for it. **PASS for `4c4ef0d`** (run 50411463220: JS, PHP and E2E green, §6). Earlier baselines green too: `6c92e4d` (run 50132793394), `812b7e5` (run 50110563555). `f8b974c` (PR #85; run 50541384126: JS, PHP, E2E green, 2026-12-20). Must be re-confirmed on the closing commit | GitHub Actions push runs on `main` (JS, PHP, E2E jobs) | Confirm green on the commit that closes Phase 1, and re-check after any later merge | coding agent (read-only check) | **yes** |
| G1 | E1 in Google Chrome | **PENDING**. The automatable steps pass in the installed Chrome 159.0.8154.59 under Playwright automation, on a production build: 55/55 on `812b7e5`, plus the existing suite apart from the favicon 404 (RC §10), since fixed: 0 favicon 404 messages in the same Chrome after PR #85 (RC §12). This is automated evidence only, and was not repeated on `f7183d6`. Not done: a person's run, and R1's "sound is heard" | RC §10 | A person runs `real-browser-checklist.md` in Chrome. Can be the same session as G4 | owner or external tester | **yes** (E1a) |
| G2 | E1 in a Firefox release | **BLOCKED**: no Firefox is installed on the validation machine (RC §10.1). Playwright's Firefox is not a release and does not count | RC §10.1 | Install a current Firefox release, then run the checklist (and G4) by hand | owner or external tester | **yes** (E1b), unless the owner changes E1 (§3, D-4) |
| G3 | E1 in Safari | **PENDING** for a manual run. Safari 27.2 is installed; only *automation* is blocked, because its "Allow remote automation" setting is off (RC §10.1) | RC §10.1 | The owner runs the checklist (and G4) by hand in Safari. No setting change is needed for a manual run | owner | **yes** (E1c) |
| G4 | Human listening with real audio: playback, sustain pedal (A18), mute/solo, master volume, recovery, repeated playback | **PENDING**. Technical preflight done in Chrome: one AudioContext, at most one connected worklet node, no playback Alert (RC §11). **Nobody has listened** | RC §11; `audio-output-checklist.md` (all listening rows PENDING) | The owner runs `audio-output-checklist.md` A1–A5 and A7 in each available browser and signs A2 and A4 | **owner** | **yes** (A18; E1 "play correctly") |
| G5 | Qualified legal review of the modified alphaTab 1.9.0 distribution (MPL-2.0) and of `/legal/notices` | **PENDING**; no review performed. Whether it gates the Phase 1 declaration: **OWNER DECISION REQUIRED** (D-3) | `alphatab-legal-review-package.md` (facts, questions L-1 to L-10; L-4: the minified chunk has no licence header) | A qualified reviewer answers L-1 to L-10; any change it needs is a separate task | qualified legal reviewer (engaged by the owner) | **public release: yes**; Phase 1: per D-3 |
| G6 | MHD v1 stability decision | **OWNER DECISION REQUIRED** (D-1, D-2). Implementation verified; no declaration (A24, A57 S-4) | `mhd-v1-stability-decision.md` | Decide D-1: declare v1 stable at a named commit, or keep it provisional. If provisional, D-2 (Phase 1 closes without it) | owner | **yes, as a decision** (either answer satisfies it) |
| G8 | Explicit Phase 1 completion decision | **OWNER DECISION REQUIRED**, last (§4) | — | The owner declares, recorded in ROADMAP §Phase 1 and AGENTS.md | owner | it is the completion |
| G9 | Guitar Pro 7/8 compatibility of the GP7 export | **DEFERRED** to Phase 7 (A58). No compatibility claim is made. MuseScore and internal round trips are supporting evidence only | ADR-0002 A58; GP7 fixture README | Phase 7 | owner (Guitar Pro access) | no |
| G10 | Documented findings and limitations | No finding blocks Phase 1 (§2). F-2 and F-FAV resolved by PR #85, F-GP5 by PR #87 | §2 | none required | — | no |

## 2. Findings

| ID | Finding | Status | Evidence | Note |
|---|---|---|---|---|
| F-2 | *Historical:* after a load, the status line sometimes read "Stopped <file>." instead of "<file> is ready to play: N tracks." (RC §11.3) | **resolved by PR #85** (commits `0b299d8`, `508877b`; merge `f8b974c`) | RC §12: root cause traced; `studio-status.ts` tracker; 13 unit tests in `studio-status.test.ts`; `e2e/studio-local-status.spec.ts`, whose replacement test failed 3 of 5 Playwright Firefox runs with the old code and 35 of 35 passed with the fix; CI green on `f8b974c` | Automated evidence (Playwright engines); covered again by a person's runs under G1–G3 |
| F-FAV | *Historical:* no favicon; Google Chrome logged a 404 console error on every page (RC §10.2) | **resolved by PR #85** | RC §12: `src/app/favicon.ico`, one icon declaration; `e2e/app-icon.spec.ts`; production build serves it with 200; 0 favicon 404 messages in the installed Chrome 159 harness run | The icon is provisional, like the accent (DESIGN_SYSTEM.md §4.1) |
| F-GP5 | *Historical:* no Guitar Pro 3, 4 or 5 file with a header tempo could be opened (found by the owner, 2026-12-24) | **resolved by PR #87** (commits `8a9e3b3`, `108aeba`; merge `f7183d6`) | RC §13; `gp3to5.test.ts`, `studio-local-gp3to5.spec.ts` | Automated evidence on files from our own writer; no Guitar Pro compatibility claim (G9, Phase 7). The owner's manual `.gp5` retest is not confirmed (§7) |
| F-GP5-L | GP3–GP5 tempo limitations: a return to a tempo the same bar already has (80 → 90 → 80) is lost without a note, and the piece goes on at the wrong tempo; a header tempo of 0 becomes 120 bpm without a note | **known, documented**; the first needs an alphaTab change or a reader of our own (owner decision, not taken) | RC §13; `gp3to5.test.ts`; MUSIC_ENGINE.md §4.1a | Not a Phase 1 exit criterion |
| S-1 | WebKit Play-time page scroll (the `94fd7bc` CI failure) | **fixed and verified** (PR #79; CI green on later baselines; Chrome harness 30/30) | RC §5, §10.2 | — |
| S-2 | Firefox page scroll during a load | **fixed**; verified in Playwright's Firefox and in the Chrome harness only (PR #81). Not yet in a Firefox release (G2) | MUSIC_ENGINE.md §5 *Page scrolling* | Covered by G2 |
| S-3 | The Studio's layout above the score moves ≈ 30 px when a score becomes ready | **known, non-blocking** (no longer causes scrolling) | MUSIC_ENGINE.md §5 | A design question, not decided |
| R-1 | An error from a lazily drawn part of the *previous* score during a newer load fails the newer load (loudly; the committed score is restored) | **known, non-blocking** | closure package §17.2; MUSIC_ENGINE.md §5 *Render readiness* | Needs an upstream alphaTab change |
| R-2 | alphaTab's own resize and `render()` errors are never reported (uncaught in its worker) | **known, non-blocking** (alphaTab limitation) | same | — |
| R-3 | The first load waits for alphaTab's music fonts (render gate); latency effect not measured | **known, non-blocking** | closure package §17 | — |
| L-4 | The minified production chunk that contains the patched alphaTab carries no alphaTab licence header (stripped by the minifier) | **awaiting legal review** (G5) | `alphatab-legal-review-package.md` §4 | No change before the review answers it |
| M-1 | MHD interoperability limits (non-integer literals read as the nearest double; strict schemas; JSON Schema without the cross-field invariants; no server rules yet; no gzip) | **known, non-blocking**; frozen if v1 is declared | `mhd-v1-stability-decision.md` §4 | Part of D-1 |
| E-1 | The final exit audit's open items | B1 → G1–G3; B2 → G4; B3 dark-theme attribution resolved (A58 run). O1 A10/D1, O2 E1 list, O3 OQ2, O4 E2b, O5 attribution, O6 A6: all decided (A58). O7 → G6; O8 → G8. N1 → G5; N2 transport flakes: fixed | final exit audit §5.1, §12 | Nothing else open |
| D-L | Deferred by recorded decisions | **deferred**: A10/D1 implicit `repeatStart` and S3/A9 latency → Phase 3; hand-split playback → Phase 2; persistence and server MHD rules → Phases 3–4; GP3–GP8 import evidence and Guitar Pro → Phase 7; MIDI import → post-v1 | ADR-0002 A16–A18, A58; ROADMAP | — |

## 3. Owner decisions

### D-1 — MHD v1: declare stable now, or keep provisional?

Facts and the full contract: `mhd-v1-stability-decision.md`. The implementation of every approved
decision (M1–M16, S-1–S-6) is verified. No new evidence reopens any of them.

| | Declare MHD v1 stable now | Keep MHD v1 explicitly provisional while completing Phase 1 |
|---|---|---|
| Format | frozen as implemented at the named commit; any structural or semantic change, tightening or relaxing an acceptance rule included, needs a `schemaVersion` bump and a `migrate()` step (A24) | may still change without a version bump (A24 pre-stability) |
| Saving | production saving may be built (A24). Nothing is built yet: local drafts are Phase 3, cloud Phase 4 | production saving stays unavailable |
| Exposure | `/studio/local` may then be linked or deployed (A57 S-4), subject to G5 | `/studio/local` must stay unlinked and undeployed (A57 S-4). Under A24 the first user-accessible external `.mhd.json` would mark the stability boundary. *Not decided:* whether another page offering an MHD download may be exposed while v1 is provisional (§3, note under D-1) |
| Frozen limitations | M-1 (above) become permanent v1 behaviour | none frozen |
| Phase 1 | satisfies the "MHD v1 final" deliverable | needs D-2 |
| Record | a new ADR-0002 amendment: date, commit (CI green), scope (client format; server rules stay Phase 4), what becomes breaking; ROADMAP and AGENTS updated | a recorded "not yet", with D-2 |

*Three separate concerns (wording corrected 2026-12-20 to the recorded decisions):*
- **Format stability** is D-1 itself (A24).
- **Local export** — *Download MusicHub file* and *Save as copy* in `/studio/local` — is approved
  and implemented (M1, M10, M11; PR #75). Provisional status does not remove it. Downloads are
  files in the user's browser, not saving (MUSIC_ENGINE.md §3.4b).
- **Public exposure** is constrained by what is recorded:
  - A57 S-4: `/studio/local` must not be linked or deployed before the declaration.
  - A24: production saving stays unavailable, and the first user-accessible external `.mhd.json`
    marks the stability boundary.

  Earlier documents also said that "any page offering an MHD download" must stay unexposed. No owner
  decision says that for pages other than `/studio/local`; it is an interpretation of A24.
  **Open for the owner:** whether any other page may offer an MHD download before the declaration.
  No such page exists today.

### D-2 — only if D-1 is "provisional": does Phase 1 close without the declaration?

ROADMAP lists "MHD v1 final" as a Phase 1 deliverable. **Yes** means: Phase 1 closes with MHD v1
implemented and verified but provisional, and the declaration moves to a later point, before any
exposure or saving. **No** means: Phase 1 waits for D-1 "declare".

### D-3 — legal review: what the reviewer assesses, and whether it gates Phase 1

The reviewer is a qualified person the owner engages. They assess, from
`alphatab-legal-review-package.md`:
- **Which source:** the distributed modified alphaTab 1.9.0, a pnpm patch of `Note.chain` and
  `Score.finish` in `alphaTab.core.mjs` and `alphaTab.js`, ADR-0009. The question is whether the
  served unminified `alphaTab.core.mjs` plus the patch is an adequate Source Code Form (MPL-2.0
  §1.10, §3.1) (L-1).
- **Executable form:** whether serving that source and the patch from the same origin, stated on
  `/legal/notices`, meets §3.2(a) for the minified production chunk (L-2, L-3).
- **Notices:** whether the chunk may lack alphaTab's copyright and MPL notice, which the minifier
  removes (L-4), and whether the modified file needs its own modification notice (L-5).
- **Boundaries and forms:** the Larger Work boundary (L-6); the public repository and the patched
  but unshipped `alphaTab.js` (L-7); the header's attribution paragraph (L-8); future distribution
  forms (L-9); the Bravura and SONiVOX notices (L-10).

This package gives no legal conclusion. **Decision:** must the review be done before the Phase 1
declaration, or only before any build is shown to users? It is required before a public release
either way.

### D-4 — Firefox (only if installing a Firefox release is not possible)

E1 names Firefox. The recommended path is to install a current Firefox release and run G2 by hand.
Only if that cannot be done, the owner may amend E1 (for example "Google Chrome and Safari for
Phase 1; Firefox in Phase 7"). This package does not propose dropping it.

### D-5 — resolved: no decision needed

*Was:* whether to fix F-2 and F-FAV before closing. Both are fixed and merged (PR #85, `f8b974c`,
CI green; §2), so nothing is left to decide.

## 4. Criteria to declare Phase 1 complete

All of the following, recorded. Items marked *may stay deferred* need nothing more.

1. **G1, G3:** `real-browser-checklist.md` run by a person in Google Chrome and Safari, with
   versions and results recorded. Any failure becomes a fix task and is re-run.
2. **G2:** the same in a Firefox release, or an owner amendment of E1 (D-4).
3. **G4:** `audio-output-checklist.md` A1–A5 and A7 heard and recorded in each browser run, with A2
   and A4 signed by the owner. Any FAIL becomes a fix task.
4. **G5:** done, if the owner decides it gates Phase 1 (D-3). Otherwise it stays mandatory before
   any public release.
5. **G6:** D-1 "declare", or D-1 "provisional" with D-2 "yes".
6. **G7:** CI green on `main` for the closing commit, plus the full local suite.
7. **G8:** the owner's explicit declaration, recorded in ROADMAP §Phase 1 and AGENTS.md.

*May stay deferred:* G9 (Phase 7), the D-L items, S-3, R-1 to R-3, M-1 (frozen only on a
declaration).

## 5. Actions that need no owner decision

These can be done by a coding agent. None is required to start the owner's work.

- Confirm G7 on `f7183d6` once its run has finished (§6), and again on the closing commit.
- *Done (PR #85):* the optional fixes of F-2 and F-FAV.
- After the owner's sessions: record the G1–G4 results in the RC package's evidence log, open fix
  tasks for any FAIL, and write the short closing audit (G7 re-check plus the recorded
  declarations).

Everything else in §1 needs the owner, an external tester or a qualified legal reviewer.

## 6. CI result for this baseline

| Commit | Run | Result |
|---|---|---|
| `4c4ef0d` | 50411463220 | **green**: JS, PHP (Pint, Larastan, Pest on PostgreSQL, Redis, SeaweedFS S3) and E2E (Playwright smoke), all `success` (checked 2026-12-19 through the public GitHub API) |
| `bd1d367` (PR #86) | 50551082287 | **green** (run conclusion `success`, checked 2026-12-28) |
| `f7183d6` (PR #87), current baseline | 52180396462 | **in progress**, last checked 2026-12-27 22:29 UTC: PHP `success` (completed 22:21:56), JS `success` (completed 22:23:14), E2E running since 22:23:21. No overall result is claimed. The pull request run on `108aeba`, whose tree is identical, was green (51819936918), but it is not the run on the merged commit |

## 7. Inputs still needed from the owner (2026-12-28)

The aggregate report of 2026-12-24 (RC §11.4, log) stays as it was given. Any part of that session can count
only if the owner states the details below; otherwise the step is run again on the current baseline.

1. **Browser runs (G1–G3):** per browser, its name and exact version, the macOS version, the commit
   and `BUILD_ID`, and Pass, Fail or N/A for R1–R12. Google Chrome and Safari can be run now. Firefox
   needs a release installed first, or decision D-4.
2. **Listening (G4):** per browser, the output device and PASS, FAIL or BLOCKED for A1–A5 and A7,
   with the owner's sign-off of A2 (pedal) and A4 (mute, solo, volume).
3. **`.gp5` retest:** whether the file that failed on 2026-12-24 opens, is drawn and plays on a build
   with PR #87, and in which browser. This confirms the F-GP5 fix; it is not a gate criterion.
4. **Legal review (G5):** a qualified reviewer's dated answers to L-1 to L-10.
5. **Decisions:** D-1, D-2 if D-1 is "provisional", D-3, D-4 only if no Firefox release can be
   installed, the open question on other pages offering an MHD download (§3, D-1), and last G8.
