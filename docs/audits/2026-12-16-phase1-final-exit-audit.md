# Phase 1 final exit audit (2026-12-16)

## 1. Executive verdict

**Phase 1 is NOT complete.** Every Phase 1 *implementation* deliverable on ROADMAP.md §Phase 1 now
exists in `main` with green automated suites, with **one exception that waits for an owner
decision** (the D1 implicit `repeatStart`, A10, deferred by A29). What stands between the current
state and an honest completion declaration is:

1. **External validation that has never been performed** — Google Chrome, a Firefox release and
   Safari runs of the fixtures; a listening check with real audio output (sustain pedal A18,
   mute/solo, playback in general); Guitar Pro 7/8 for the GP7 export (or the OQ2 decision).
2. **One automated check the roadmap requires that does not exist** — the alphaTab attribution test
   in the dark theme (it waits for `applyTheme`, which the owner chose not to build in PR #48; a
   decision on what the dark-theme check means is needed).
3. **Owner decisions** — A10/D1; which fixtures E1 means; OQ2 (GP7 verification); whether two MIDI
   readers satisfy E2b; the dark-theme attribution check; the MHD v1 stability declaration (S-4,
   kept a separate decision); rimshot on GM 40 (A6, non-blocking).

No implementation defect was found that blocks Phase 1. The evidence supports this statement:
**apart from the A10/D1 decision, the external checks and the dark-theme attribution decision,
Phase 1's scope is implemented and automatically verified.** It is not declared complete here.

Counts (itemized in §5.1): **OPEN — BLOCKING 3**, **OPEN — NON-BLOCKING 2**, **DEFERRED TO A
LATER PHASE 7**, **REQUIRES OWNER DECISION 8**, **RESOLVED 11**, **NOT APPLICABLE 1**.

## 2. Verified repository state

- `main` = `origin/main` = `d494b16` (merge of PR #77, MHD v1 format decisions S-1–S-6), working
  tree clean; audit branch `phase1/final-exit-audit` from it.
- Local branches ahead of `main` by commit identity: `docs/phase1-final-readiness-audit` (both
  commits patch-equivalent to merged ones, PR #76) and `phase1/strategy-b-oracle` (an earlier
  version of the D1 harmonic fix merged as `045cc9e`, PR #34; differs only in 7 lines of
  documentation wording). No unmerged code. Neither was touched.
- **CI (GitHub Actions, public API):** PR #77's head `f0423cc` (run 49800265837): JS, PHP and E2E
  green — the JS job includes the production test-hook check. The push run for `d494b16` on
  `main` (run 49806301172): **JS, PHP and E2E green** (the E2E job finished during this audit).
- This audit changes **no product code, test, schema, fixture or golden** (§11 of the diff review).

## 3. Phase 1 feature inventory (implementation, checked in code)

### 3.1 Music model and document lifecycle (`packages/music-model`)

| Feature | Status | Evidence |
|---|---|---|
| MHD v1 schema, strict objects, JSON Schema export | implemented | `src/schema/document.ts`, `json-schema/mhd-v1.schema.json` (snapshot test) |
| Validation: invariants 1–22 (38 + 2 issue codes) | implemented | `src/validate/validate-document.ts`, `issues.ts`; `validate-document.test.ts`, `format-hardening.test.ts`, `json-limits.test.ts` |
| Ids: UUIDv7 document ids, element ids, preservation on open | implemented | `src/ids/`, `file/parse.ts`; `parse.test.ts`, web `mhd-file.test.ts`, browser reopen tests |
| Migrations: `migrate()` the only loading path; registry empty (v1) | implemented | `src/migrations/`; `migrate.test.ts` (synthetic steps) |
| Templates: 16 templates, `createDocumentFromTemplate` | implemented | `src/templates/`; `templates.test.ts`, `round-trip.test.ts` |
| Timeline, tempo map, playback order, NoteEvents with hand, DerivedMeta | implemented | `src/timeline/`, `contracts/`, `derive/` (S5 parity, A36–A43) |
| MHD reader and canonical writer, extensions, errors | implemented | `src/file/{parse,serialize,utf8,format,structure}.ts`; `file/*.test.ts` (goldens byte-exact) |
| Limits: 50 000 000 bytes, depth 512 (as PHP counts it), safe extension integers, no duplicate members | implemented (PR #77) | `structure.ts`, `validate-document.ts`; `structure.test.ts`, `duplicate-members.test.ts`, `json-limits.test.ts` |
| Save as copy | implemented | `file/copy.ts`; `copy.test.ts`, browsers |
| Intentionally restricted: unknown keys refused; `musichub.` extensions reserved; no chord diagrams or styling (M16) | as designed | ADR-0002 A56 |

### 3.2 Music engine (`packages/music-engine`)

| Feature | Status | Evidence |
|---|---|---|
| alphaTab isolation (only this package imports it; no alphaTab type in public declarations) | holds | ESLint ban (`@musichub/config/eslint/base`), depcruise 0 violations, `public-declarations.test.ts` |
| Import (`importScore`: GP3–8, MusicXML/.mxl, Capella, alphaTex) | implemented | `src/import/`; fixture and golden tests; COVERAGE.md |
| Render Score / Playback Score separation, `midiLoad` hook, playback-only sustain pedal (P5) | implemented | `src/render/`, `src/playback/`; hook, pedal (linear, PR #65) and equivalence tests |
| PlaybackController, audio-anchored clock, lazy Playback MIDI (ADR-0008) | implemented | `controller.ts`, `clock.ts`, `lazy-slot.ts`; `controller.test.ts` (rollback case included), offline-synth tests |
| Grace notes, tuplets, repeats, endings, pickups, end of score | implemented, documented differences | `grace-timing`, `score-end`, `timeline-parity`, `s5-parity` tests; MUSIC_ENGINE.md §3.5 |
| Exports: GP7 (`exportGp7`), MIDI (`exportMidi`), alphaTex (`exportAlphaTex`) | implemented | `src/export/`; 13 GP7 and 14 MIDI fixtures byte-checked; alphaTex verified by alphaTab's reader |
| Known losses and warnings | documented | COVERAGE.md (GP7 gap audit: no open MusicHub defect), MUSIC_ENGINE.md §4 |
| Browser integration (`createBrowserPlayback`), assets at `/alphatab/1.9.0/` | implemented | `src/browser/`; Playwright |

### 3.3 Studio (`apps/web`, route `/studio/local`)

| Feature | Status | Evidence (Playwright Chromium, Firefox, WebKit unless noted) |
|---|---|---|
| Open by picker and drop; content-based routing (MHD vs importer) | implemented | `studio-local*.spec.ts`, `studio-local-mhd.spec.ts` |
| Replacement concurrency and rollback (latest request wins, one committed fallback) | implemented (PR #76) | `lib/studio/replacement.ts`, `session.ts`; `studio-local-replacement.spec.ts` (9 scenarios), `studio-local-load-rollback.spec.ts`, `studio-local-failed-open.spec.ts` |
| New composition (templates) | implemented | `studio-new-composition.spec.ts`, `studio-local-template-mhd.spec.ts` |
| Tracks: selection, visibility, order (buttons and drag); mixer mute/solo/volume | implemented | `studio-view-mode.spec.ts` |
| Layout page/horizontal, zoom, position, seek, bar navigation | implemented | `studio-view-mode.spec.ts`, `studio-local-scroll.spec.ts` |
| Transport, speed, master volume, A–B loop, metronome, count-in | implemented | `studio-view-mode.spec.ts`, `studio-local-audio.spec.ts` |
| Downloads: GP7, alphaTex, MusicHub file, Save as copy (one at a time) | implemented | `studio-local-export.spec.ts`, `studio-local-alphatex.spec.ts`, `studio-local-mhd.spec.ts` |
| Downloads: MIDI | **not in Studio** (`exportMidi` exists; not an exit criterion) | — |
| Accessibility and error states | implemented | `studio-local-a11y.spec.ts`, `ui-alert.spec.ts` |
| Test-only hooks excluded from production builds | implemented (PR #76) | `next.config.ts`, `scripts/check-test-hooks.mjs`; CI JS job step |

### 3.4 UI and design system

| Feature | Status | Evidence |
|---|---|---|
| Design tokens, light and dark themes | implemented | `packages/design-tokens` (PR #46), web integration (PR #47); `theme.spec.ts` |
| Shared components | foundation only: **Button and Alert** | `packages/ui/src/components`; Storybook |
| Notation colours | at creation only; **no runtime `applyTheme`** (owner decision, PR #48); the notation paper is light in both themes (T4) | `notation-colours.spec.ts` |
| Placeholder or incomplete UI | the home page and `/studio/local` are the only app pages besides `/legal/notices`; `/studio/local` is unlinked and `noindex` | `apps/web/src/app` |

### 3.5 Backend and infrastructure (Phase 0 scope; persistence is Phase 3–4)

| Feature | Status | Evidence |
|---|---|---|
| Laravel 13 app, `GET /api/v1/health`, problem-details errors | implemented | `apps/api/routes/api.php`; `HealthTest`, `ProblemDetailsTest` |
| PostgreSQL 18 (extensions migration), Redis, SeaweedFS S3, Mailpit (Docker Compose) | implemented | `infra/docker-compose.yml`; `DatabaseExtensionsTest`, `S3StorageTest` (CI PHP job) |
| Authentication, compositions, documents, uploads, MHD storage | **not implemented** — Phase 4 (accounts, library, cloud sync) and Phase 3 (local drafts) by ROADMAP.md; not Phase 1 | API.md describes the planned API only |

## 4. Acceptance checklist

Derived from ROADMAP.md §Phase 1 (deliverables and *Exit*) and the recorded owner decisions. "Req."
= required before Phase 1 can be declared complete, as the roadmap is written today.

### 4.1 Product functionality

| Criterion | Status | Evidence | Remaining | Req. |
|---|---|---|---|---|
| `music-model` deliverables (incl. templates, JSON Schema) | complete (automated) | §3.1 | — | yes |
| MHD v1 **final** (deliverable "MHD v1 final") | implemented; **declaration deferred** (S-4) | §8 | owner decision | yes, as written |
| `music-engine` deliverables (import, Render/Playback Score, controller, clock, exports MHD/GP7/MIDI/alphaTex) | complete (automated) | §3.2 | — | yes |
| S5 semantics work | complete **except D1** implicit `repeatStart` | ADR-0002 A29, A37 | owner decision A10 | yes, as written |
| Studio view mode (drop, visibility, layout, zoom, transport, loop, speed, metronome, count-in, mixer) | complete (automated) | §3.3 | — | yes |
| Coverage matrix, round-trip goldens | complete | COVERAGE.md; goldens | — | yes |
| S7 sustain pedal | implemented; **listening check outstanding** | COVERAGE.md *Listening* | external | yes (A18) |
| S4 import work | complete; GP3–GP8 independent evidence deferred to Phase 7 (A17) | §3.2 | — | yes |
| `/legal/notices` page | implemented (PR #44) | `apps/web/src/app/legal/notices/page.tsx`; `legal-notices.spec.ts` | — | yes |
| Attribution test, **light and dark** themes, > 10 bars | **light only** | `attribution.spec.ts` ("dark theme waits for `applyTheme`") | dark run, or owner decision | yes, as written |
| Design tokens, `packages/ui` primitives, Storybook | foundation implemented | §3.4 | — | yes |

### 4.2 Engineering quality and architecture

| Criterion | Status | Evidence | Req. |
|---|---|---|---|
| alphaTab only in `music-engine`; pure `music-model` | holds | ESLint, depcruise (0 violations), public-declarations test | yes |
| S3 architecture constraint (A16) | met; A9 deferred to Phase 3 | ADR-0002 A16; S3 audit | yes |
| Test hooks out of production | holds | §3.3 | yes |
| Test reliability | three timing-sensitive transport tests fail intermittently under parallel load (N2, §6) | — | no, but CI must be reliably green for the closing commit |

### 4.3 Automated validation

| Criterion | Status | Evidence | Req. |
|---|---|---|---|
| Unit, integration, browser suites green locally | unit and integration yes; browser **350 passed, 1 failed** (N2, intermittent) | §6 | yes |
| CI green on `main` | yes: `d494b16` push run, all three jobs | §2 | yes |

### 4.4 External compatibility and listening (ROADMAP *Exit*)

| # | Criterion | Status | Req. |
|---|---|---|---|
| E1a–c | Fixtures import, render and play correctly in Chrome, Firefox, Safari | **implemented but not externally verified**; fixture list undefined | yes |
| E2a | GP7 export opens in third-party apps | partially verified (MuseScore 4.7.8); Guitar Pro unchecked; OQ2 open | yes |
| E2b | MIDI export opens in third-party apps | verified as written (AudioToolbox, MuseScore 4.7.8); owner confirmation outstanding | yes |
| E3 | Timeline parity tests (S5) pass | partially complete; A10/D1 owner decision | yes |

### 4.5 Documentation and legal readiness

| Criterion | Status | Req. |
|---|---|---|
| Specs consistent with code | consistent for MHD and Studio (§9.3 lists the stale statuses corrected by this audit) | yes |
| Legal review of notices and licences | **not performed** (MPL-2.0 alphaTab, OFL Bravura, Apache-2.0 SONiVOX listed) | no for Phase 1 exit; **yes before any build is shown to users** |

### 4.6 Owner decisions

Listed in §5.1 (O1–O8) and §10 task 1.

## 5. Historical blocker status

| Item | Status | Evidence (implementation · test · record) |
|---|---|---|
| D-1 Studio replacement race | **RESOLVED** | `lib/studio/replacement.ts`, `local-viewer.tsx` · `studio-local-replacement.spec.ts` (audit reproduction made deterministic with a load gate; 180/180 at five repeats, 2026-12-15) · PR #76 |
| Test-hook leakage into production | **RESOLVED** | `next.config.ts` (flag always defined), `load-failure-seam.ts`, `perf-bridge.ts` · `scripts/check-test-hooks.mjs absent` in the CI JS job (green on PR #77) · PR #76 |
| Template MHD download/reopen/round trip | **RESOLVED** | Studio downloads · `studio-local-template-mhd.spec.ts` (byte-identical re-download, extension canonical, copy id) · PR #76 |
| MHD duplicate members | **RESOLVED** (S-1) | `file/structure.ts` before `JSON.parse` · `structure.test.ts`, `duplicate-members.test.ts`, Studio cases · ADR-0002 A57, PR #77 |
| MHD unsafe extension integers | **RESOLVED** (S-5) | `validate-document.ts` `checkExtensions` (invariant 21) · `json-limits.test.ts`, Studio cases · A57 |
| MHD maximum nesting depth | **RESOLVED** (S-6) | reader `too-deep` before parsing; validator `nesting-too-deep` before the schema (iterative) · `json-limits.test.ts` (511 accepted, 512 refused, both paths) · A57 |
| MHD exact 50 000 000-byte limit | **RESOLVED** (S-2) | `MHD_MAX_FILE_BYTES` · boundary tests (writer, reader, Studio) · API.md, DATABASE.md, A57 |
| Canonical serialization (client) | **RESOLVED** (S-3 confirmed A56) | `serialize.ts` · goldens byte-exact · A57 |
| Cross-language rules for a future server (BOM, `{}` in PHP associative mode, re-encoding flags) | **DEFERRED** to the server design (Phase 4) | stability readiness audit §6 |
| `.mhd.json`/Studio exposure contradictions | **RESOLVED** (MUSIC_ENGINE.md §4.3, PR #77); further stale merge statuses found and corrected here (§9.3) | — |
| A10 / D1 implicit `repeatStart` | **REQUIRES OWNER DECISION** (blocks E3 as written) | ADR-0002 A29, A37 |
| S3 / A9 edit-to-paint latency | **DEFERRED** to Phase 3 (A16) | S3 audit |
| Rimshot on GM 40 (A6) | **REQUIRES OWNER DECISION** (no exit criterion) | ADR-0002 A6/A49 |
| MHD v1 stability declaration | **REQUIRES OWNER DECISION** (S-4: separate decision) | §8 |
| Hand-split playback and one-hand practice (S7 second half) | **DEFERRED** to Phase 2 (A18) | ROADMAP Phase 2 |
| Independent GP3–GP8 import evidence | **DEFERRED** to Phase 7 (A17) | — |
| MIDI file import | **DEFERRED** post-v1 (Q4) | — |
| Studio MIDI download | **NOT APPLICABLE** to the exit criteria (`exportMidi` exists) | — |

### 5.1 Tally

| Class | Items |
|---|---|
| OPEN — BLOCKING (3) | B1 real-browser runs (E1a–c: Google Chrome, Firefox release, Safari); B2 listening check with real audio (A18, mute/solo, E1 "play correctly"); B3 the attribution test in the dark theme (deliverable as written; resolved by a run or by decision O5) |
| OPEN — NON-BLOCKING (2) | N1 legal review of the notices (required before any build is shown to users, not for the exit); N2 timing-sensitive transport tests fail intermittently under parallel load: `studio-local.spec.ts:30` (Firefox; failed after retry in this audit's full run, 1 in 15 in a repeat run, 0 in 20 alone), `studio-view-mode.spec.ts:159` (WebKit, 2026-12-15), the S1 spike's WebKit theme test (flaky here) — §6 |
| DEFERRED TO A LATER PHASE (7) | S3/A9 (Phase 3); local drafts (Phase 3); accounts and cloud persistence (Phase 4); server-side MHD rules (Phase 4); hand-split playback and one-hand practice (Phase 2); independent GP3–GP8 evidence (Phase 7); MIDI file import (post-v1) |
| REQUIRES OWNER DECISION (8) | O1 A10/D1 implicit `repeatStart`; O2 the E1 fixture list; O3 OQ2 (GP7 verification without Guitar Pro); O4 whether two MIDI readers satisfy E2b; O5 the dark-theme attribution requirement; O6 rimshot on GM 40 (A6); O7 MHD v1 stability (S-4); O8 the Phase 1 declaration itself (including whether "MHD v1 final" must precede it) |
| RESOLVED (11) | `main` CI green for `d494b16` (JS, PHP, E2E); D-1 race; test-hook leakage; template MHD browser coverage; duplicate members (S-1); unsafe integers (S-5); depth (S-6); 50 000 000 bytes (S-2); client canonical form (S-3); `.mhd.json`/exposure contradiction; stale merge statuses (corrected by this audit, §9.3) |
| NOT APPLICABLE (1) | a Studio MIDI download (no exit criterion asks for it; `exportMidi` exists) |

## 6. Automated validation evidence

Run on this machine at the baseline `d494b16` (macOS, Node 26, PHP 8.4.16), before any change of
this audit:

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | ok |
| `pnpm format:check` | clean |
| `pnpm depcruise` | no violations (459 modules, 1 477 dependencies) |
| `pnpm turbo run lint typecheck test build --force` | 36/36 tasks, **0 cached** (all ran) |
| music-model / music-engine | 925 passed / 2 651 passed, 7 skipped (gated benchmarks) |
| web / ui / design-tokens / api-client | 125 / 61 / 50 / 2 passed |
| spikes S2 / S6 | 677 passed, 4 skipped / 32 passed |
| production build: `check:test-hooks absent` | absent (107 files scanned) |
| `CI=1 pnpm test:e2e` (test build, retries 1 as in CI; Chromium, Firefox, WebKit) | web: **350 passed, 1 failed, 3 skipped**; S1 spike: 1 passed, **1 flaky**; turbo 9/10 tasks (8 cached build steps, unchanged inputs) |
| test build: `check:test-hooks present` | present (114 files scanned) |
| PHP `composer lint` (Pint, Larastan) | passed, 0 errors; `composer test` not run (needs the Docker services; covered by the CI PHP job, green on PR #77) |

**The failure, investigated.** `studio-local.spec.ts:30` (*imports, renders and plays a local
MusicXML file*) failed in Firefox on both attempts: first the position after Stop read 53.3 ms
against a < 50 ms tolerance; on the retry, Pause pressed while the first Play was still starting
(clock `waiting`; the Playback MIDI is built at the first Play, ADR-0008) gave `stopped` instead of
`paused`. Reproduction: 20/20 passed when the test ran alone in Firefox; **1 failure in 15** Firefox
runs when the whole spec ran five times in all three engines in parallel. The test accepts
`waiting|playing` before pressing Pause and then requires `paused`, so it races the start window,
which grows under load; the 53 ms is one audio output buffer still reported as played after Stop
(the comment in the test expects ≈ 10.7 ms), larger under load. PR #77 changed only the reader and
validator, which run before the score is ready, not at Play or Pause — the failure is not
attributable to it, but it is not proven pre-existing either. Same family: the WebKit pause flake
of `studio-view-mode.spec.ts:159` (2026-12-15) and, in this run, the S1 spike's WebKit theme test.
User-visible nuance: Pause pressed during the start window shows "Stopped" rather than "Paused"
(position 0 either way).

Unit and integration suites are green; the browser suite is **not fully green on this machine**
(one test, intermittent under load). CI is green for PR #77's head and for `d494b16` on `main`
(JS, PHP, E2E).

## 7. External validation matrix

| Item | Existing evidence | Unverified | Blocks Phase 1? | Minimum practical validation |
|---|---|---|---|---|
| Google Chrome | Playwright Chromium (not Chrome), local and CI | everything in a real Chrome | yes (E1a) | open the agreed fixtures in current Chrome on macOS or Windows: import, render, play, downloads; record version and result |
| Firefox release | Playwright Firefox 159 (patched build), local and CI with a PulseAudio null sink | a released Firefox | yes (E1b) | the same checklist in a Firefox release |
| Safari | Playwright WebKit (not Safari, ADR-0004) | Safari | yes (E1c) | the same checklist in Safari on macOS (needs the owner's machine; not possible here without changing Safari's developer settings) |
| Listening with real audio output | offline synthesizer renders and clock tests; CI audio is a null sink; **nobody has listened** | sustain pedal (A18), mute/solo, speed, loop, count-in, metronome, playback correctness | yes (A18; E1 "play correctly") | a recorded listening session on the fixture list with headphones or speakers |
| Guitar Pro 7 | none | opening the 13 GP7 fixtures | yes (E2a), unless OQ2 decides otherwise | the fixture README checklist in Guitar Pro 7 (paid software; not available here) |
| Guitar Pro 8 | none | as above | as above | as above in Guitar Pro 8 |
| Other score readers | MuseScore 4.7.8 opened all 13 GP7 and all 14 MIDI fixtures (2026-12-09) | — | no (supporting evidence only; not Guitar Pro) | — |
| MIDI readers / DAW | Apple AudioToolbox read all 14 exactly; MuseScore 4.7.8 opened all 14 | any DAW; Windows/Linux readers | only if the owner requires a DAW (E2b confirmation) | one DAW import with the README checklist |
| alphaTex readers | alphaTab 1.9.0's own reader (internal round trip) | any other alphaTex reader | no (no exit criterion) | — |
| MHD | MusicHub's own reader; no third-party MHD reader exists by design | — | no | — |
| Legal notices and attribution | page and light-theme attribution test | dark-theme attribution; a legal review | dark theme yes (deliverable as written); legal review before users see a build | dark-theme decision/run; a licence review of the notices page |

No external validation was performed by this audit.

## 8. MHD v1 stability readiness (separate owner decision)

### 8.1 The approved decisions are implemented (verified in code and tests)

| Decision | Verified |
|---|---|
| S-1 duplicate members refused at every depth, escaped spellings included | `structure.ts` (decodes names), `structure.test.ts` (14 cases), `duplicate-members.test.ts` (text and bytes) |
| S-5 unsafe extension integers refused | invariant 21; `json-limits.test.ts` (2^53, 2^53 + 1, −2^53, 1e21, 1.5e300; writer too) |
| S-6 depth 512, reader and validator consistent | reader: > 511 open containers → `too-deep` before parsing; validator: > 511 → `nesting-too-deep` before the schema; tests at 511/512 on both paths |
| S-2 exactly 50 000 000 bytes | boundary tests (exactly accepted, +1 refused) in writer, reader, Studio |
| S-3 A56 choices unchanged | canonical goldens unchanged since PR #74 (`git log` on `fixtures/`, `json-schema/`, `constants.ts`); `serialize.test.ts` exact strings |
| M5, M6, M9 respected | `format-hardening.test.ts` (M5 repeated clef/triplet feel allowed, M6 all display options off allowed, M9 velocity preserved); `round-trip.test.ts` M5/M6/M9 |
| No `schemaVersion` bump | `MHD_SCHEMA_VERSION = 1` (`src/constants.ts`) |
| No declaration | ADR-0002 A57 S-4; no stability wording in the code or docs |

### 8.2 What a declaration would mean

- MHD v1 becomes a **saved-document format**: production saving may open (A24), and every later
  structural or semantic change needs a `schemaVersion` bump and a `migrate()` step.
- Binding obligations: the canonical form (A56/A57), the reader's acceptance rules (S-1, S-5, S-6,
  50 000 000 bytes, strict UTF-8, BOM tolerance), invariants 1–22, extension preservation, the id
  rules (M10), the M-decisions.
- Remaining known limitations that would be frozen: non-integer number literals read as the nearest
  double; strict schemas (unknown keys refused); no chord diagrams or styling (M16).

### 8.3 Before the owner approves stability

1. CI green on `main` for the commit being declared (green for `d494b16`).
2. The owner's decision recorded in ADR-0002 (date, scope, what becomes breaking).
3. Exposure: **`/studio/local` is not linked** from any page (`git grep` finds no link outside its
   own files), sets `robots: { index: false, follow: false }`, and **no deployment workflow exists**
   (`.github/workflows/ci.yml` builds and tests only). It is reachable by URL on any running build.
   Under A24 the first *user-accessible* `.mhd.json` marks the boundary: the declaration must come
   before this route (or any page with the MHD download) is linked or deployed.
4. Server rules (BOM, empty objects, re-encoding, depth) are not part of the client declaration;
   they belong to the Phase 4 server design (stability readiness audit §6).

MHD v1 is **not** declared stable by this audit.

## 9. Known limitations and deferred work

### 9.1 Limitations (documented)

- Restored scores are stopped, not resumed; download completion is not observable from the page.
- Real render/player failures are simulated in the browser through the test seam; the real-failure
  reload is proven in Node with a fake alphaTab API.
- No Studio MIDI download; no runtime notation re-theming; only Button and Alert in `packages/ui`.
- GP7 export losses classified in COVERAGE.md (alphaTab 1.9.0 and GP7 format limits).

### 9.2 Deferred (recorded decisions)

S3/A9 (Phase 3), local drafts (Phase 3), accounts and cloud persistence (Phase 4), hand-split
playback and one-hand practice (Phase 2), independent GP3–GP8 evidence (Phase 7), MIDI file import
(post-v1), server-side MHD rules (Phase 4).

### 9.3 Stale documentation corrected by this audit (pointers only)

Merge statuses that said "not merged" for merged work: MUSIC_ENGINE.md (§3.4a templates PR #72,
§4.6 alphaTex PR #71, lazy Playback MIDI PR #67, Studio view mode PR #70, render progress and the
browser load benchmark PR #68), DESIGN_SYSTEM.md §6 (GP7 download PR #55, Studio view mode PR #70),
ADR-0002 A57 (PR #77), AGENTS.md status line (PR #67, #68, #77). Dated changelog entries were left as
they are (they record the state at their date). ROADMAP.md's 2026-12-11 *Exit status* table and
paragraph are history; the pointer above them now leads here.

## 10. Prioritized closure plan

| P | Task | Scope | Why | Dependencies | Acceptance | Validation | Kind |
|---|---|---|---|---|---|---|---|
| 1 | **Owner decision batch** | (a) A10/D1: implement the implicit `repeatStart` in Phase 1 or move it out; (b) the E1 fixture list; (c) OQ2: how GP7 is verified without Guitar Pro (or buy/borrow access); (d) whether two MIDI readers satisfy E2b; (e) the dark-theme attribution check: build `applyTheme`, or accept that the notation paper is light in both themes (T4) and run the existing check with the app in dark theme; (f) rimshot A6 (optional) | every remaining Phase 1 gate depends on one of these | none | each answered and recorded in ADR-0002 / ROADMAP | — | owner decision |
| 2 | **External validation campaign** | the E1 fixture list in Google Chrome, a Firefox release, Safari; a listening session (A18 pedal, mute/solo, speed, loop, metronome, count-in); Guitar Pro 7/8 checklist or the OQ2 alternative; DAW if required | E1, E2a, A18 are unverified | P1 (b)–(d) | a dated record per application (version, platform, fixtures, result) in the fixture READMEs and an audit section; any defect becomes its own fix task | manual, owner's machines | external testing |
| 3 | **Phase 1 code closure (only if P1 requires it)** | D1 implicit `repeatStart` with S5 parity tests and offline-synth evidence (if A10 says implement); the dark-theme attribution run (if P1 (e) chooses the run) | E3; attribution deliverable | P1 (a), (e) | `s5-parity.test.ts` without the A10 exception; the attribution spec passes in dark theme in three engines | Node, Playwright, CI | code |
| 2b | **Transport test reliability** (can run beside P2) | make `studio-local.spec.ts:30`, `studio-view-mode.spec.ts:159` and the S1 spike's theme test wait for the observable state they need (e.g. `playing` before Pause, the clock to settle after Stop) instead of racing the start window; ask the owner whether Pause during the start window should read "Paused" | the closing commit needs reliably green CI | none | each test passes 20/20 in its engine and in a five-times repeat of the whole spec in all three engines, without longer timeouts | Playwright repeat runs, CI | code (tests) |
| 4 | **Closing audit and declarations** | re-run the full suite, confirm CI on `main`, collect P2 evidence; the owner declares Phase 1 complete; separately, the owner decides MHD v1 stability (S-4) before `/studio/local` is exposed | completion must be explicit | P1–P3 | a short audit and the owner's recorded declarations | full suite, CI | owner decision |

Not proposed: refactors, new features, Phase 2 work.

## 11. Exact conditions to declare Phase 1 complete

1. **E1:** the agreed fixture list imports, renders and plays correctly in Google Chrome, a Firefox
   release and Safari, recorded with versions — including a listening check with real audio.
2. **A18:** the owner's listening check of the sustain pedal (and mute/solo) recorded.
3. **E2a:** the GP7 fixtures open in Guitar Pro 7/8 per the checklist, or an owner decision under
   OQ2 that names the accepted alternative evidence.
4. **E2b:** the owner confirms the two-reader evidence, or a DAW check is recorded.
5. **E3:** the A10/D1 decision taken and, if "implement", the parity tests pass without the
   exception.
6. **Attribution:** the dark-theme attribution requirement met or explicitly redefined by the owner.
7. **MHD v1 final:** the owner's stability decision (S-4) — or an explicit owner decision that Phase
   1 closes without it (the roadmap lists "MHD v1 final" as a Phase 1 deliverable).
8. **CI** green on `main` for the closing commit; the full local suite green.
9. The owner's explicit declaration, recorded in ROADMAP.md.

## 12. Resolution (2026-12-17, added after the audit; the findings above are unchanged)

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

**Still required before Phase 1 can be declared complete:** the E1 runs in Google Chrome, a Firefox
release and Safari on the 18 fixtures; the listening check with real audio (A18 sustain pedal,
mute/solo, playback); the legal review of `/legal/notices` (required before any build is shown to
users — the owner decides whether it gates the Phase 1 declaration); the MHD v1 decision or the
owner's statement that Phase 1 closes without it; CI green on the closing commit; the owner's
declaration.

*Update (2026-12-17, closure decision package §16; the table above is kept as recorded):* **D-2 and
D-3 are fixed** on `phase1/closure-decisions` (not merged). D-2: MusicHub's one approved alphaTab
modification (ADR-0009, a published pnpm patch of `Note.chain`/`Score.finish`) links note
references independently of traversal order, so `notation-semantics.mhd.json` is drawn in
Playwright Chromium, Firefox and WebKit with its slurs; the A21 Render Score and the A46 decision are
unchanged. D-3: a load is ready only when the Score is drawn and the player is ready; render-worker
errors fail the load (`render-failed`), the Studio restores or hides, and offers *Try again*. E1's
automated part now passes for all 18 fixtures; the Google Chrome, Firefox release and Safari runs,
the listening check, the legal review (which must now cover the alphaTab modification), the MHD v1
decision, CI on the closing commit and the owner's declaration remain. Phase 1 is **not** complete;
MHD v1 is **not** declared stable.

*Update (2026-12-17, final adversarial review, closure decision package §17):* render readiness
hardened (a render gate so every worker answer has an owner; zero-width containers keep a load
`loading` until measurable; the controller is not ready while a load is pending), the A46 guard
tightened, *Try again* keeps keyboard focus, and the ADR-0009 and `/legal/notices` wording no longer
states a legal conclusion. One non-blocking limitation remains documented (an error of a lazily drawn
part of the previous score during a newer load fails that load loudly). Phase 1 is **not** complete;
MHD v1 is **not** declared stable.

*Update (2026-12-17, after the merge; the text above is kept as recorded):* `phase1/closure-decisions`
is merged into `main` (PR #78, merge commit `94fd7bc`, tree identical to the reviewed `821e1b2`). The
current, authoritative status of the remaining gates is the Phase 1 release-candidate validation
package, `docs/audits/2026-12-17-phase1-release-candidate-validation.md`. Phase 1 is **not**
complete; MHD v1 is **not** declared stable.
