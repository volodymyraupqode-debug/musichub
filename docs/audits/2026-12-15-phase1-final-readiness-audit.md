# Phase 1 final readiness audit — MHD v1 and exit criteria (2026-12-15)

- **Baseline:** `main` = `origin/main` = `3a107cabede7311458b1ffb6b92cf5052f08cdc0` (merge of PR #75,
  Studio MHD integration), working tree clean. The merge is identical to the reviewed branch tip
  `7380127` (`git diff 7380127 3a107ca` empty).
- **Scope:** an audit, not an implementation. No product code, test, schema or fixture was changed.
  Two throw-away probes were run (§2.6, §3.4) and deleted; nothing was committed.
- **Sources:** ROADMAP.md §Phase 1 (deliverables and *Exit*), the Phase 1 exit audit
  (`2026-12-11-phase1-exit-audit.md`, §1–§13), the MHD v1 finalization audit
  (`2026-12-12-mhd-v1-finalization-audit.md`, §1–§12), ADR-0002 (A10, A24, A29, A56), ADR-0004,
  ADR-0008, MUSIC_ENGINE.md §3.3–§3.4b, §4.3, DESIGN_SYSTEM.md §6, and the code and tests at the
  baseline.
- **Verdicts (§7):** MHD v1 is **technically ready for the owner's stability decision**, with three
  decisions to take first; it is **not** declared stable here. Phase 1 is **not complete**: one
  confirmed Studio recovery defect, external validation, and owner decisions remain. Neither is
  declared by this audit.

Status words used for exit criteria (§5): **complete and verified**, **implemented but not
externally verified**, **partially complete**, **not implemented**, **blocked by an owner decision**,
**deferred explicitly to a later phase**. A Playwright pass is never counted as external
verification: Playwright's Chromium is not Google Chrome, its Firefox is a patched build, its WebKit
is not Safari (ADR-0004), and nothing in CI listens.

## 1. Repository and validation evidence

| Check (this machine, baseline `3a107ca`) | Result |
|---|---|
| `pnpm install --frozen-lockfile` | ok |
| `pnpm format:check` | clean |
| `pnpm depcruise` | no violations (448 modules, 1 442 dependencies) |
| `pnpm turbo run lint typecheck test build --force` | 36/36 tasks |
| music-model | 875 passed |
| music-engine | 2 651 passed, 7 skipped (gated benchmarks) |
| web / ui / design-tokens / api-client | 105 / 61 / 50 / 2 passed |
| spikes S2 / S6 | 677 passed, 4 skipped / 32 passed |
| `CI=1 playwright test` (Chromium, Firefox, WebKit, production build) | 321 passed, 3 skipped (gated S3 benchmark, one per project), 0 failed, 0 flaky |
| PHP (`composer lint`, `composer test`) | not run here (no PHP change since PR #69) |

**GitHub Actions** (public API): the pull-request run for PR #75's head (run 49573124344) passed all
three jobs (JS, PHP, E2E). The push run for `3a107ca` on `main` (run 49621156288): JS and PHP green,
E2E **still in progress** when this audit was written — not recorded as passed.

**Known timing sensitivity:** `parse.test.ts` *opens a file of exactly MHD_MAX_FILE_BYTES* takes ≈ 2.5 s
alone and 66–72 s under full parallel turbo load on a 12-core machine (load average ≈ 70); its
timeout is 180 s since PR #75. It passed in this baseline run. CI runners are slower than this
machine; if it ever times out in CI the test, not the reader, needs attention (it does four pure-JS
passes over 50 MB).

## 2. MHD v1 end to end

### 2.1 Model, schema, validation

| Area | Implementation | Evidence | Verdict |
|---|---|---|---|
| Schema | Zod `strictObject` schemas (`music-model/src/schema/document.ts`); JSON Schema generated and committed (`json-schema/mhd-v1.schema.json`, `toMatchFileSnapshot`) | `document.test.ts`, `json-schema.test.ts` | holds |
| Invariants | `validateDocument` (`validate/validate-document.ts`): structure, then the cross-field invariants of MUSIC_ENGINE.md §3.3 — 38 issue codes (`validate/issues.ts`), including M3/M4/M6/M8/M15 from the format hardening (invariants 17–20, `musichub.` reservation) | `validate-document.test.ts` (114), `format-hardening.test.ts` (33), `notation-semantics.test.ts` (15) | holds; the "ending bar that opens the next repeat" decision is resolved (M8, `alternate-ending-opens-repeat`) |
| Unknown fields | rejected (`schema.unrecognized_keys`); strict schemas are an approved decision (M16) | serializer and reader refusal tables | holds as designed: a file with any unknown key does not open |
| Extensions | the only open object; keys `vendor.name`, ASCII; values JSON; `musichub.` reserved; copied with own `"__proto__"` keys as data (`ExtensionsSchema`) | `extensions.test.ts`, `parse.test.ts`, `copy.test.ts`, round trips | holds |
| `Note.velocity` | authored, kept through validation, writer, reader, copy (M9) | `round-trip.test.ts` (120 generated documents with random velocities), `mhd-file.test.ts` (web) | holds; playback does not apply it (documented, M9) |
| Templates | 16 templates, `createDocumentFromTemplate` (validated, deterministic with injected ids) | `templates.test.ts`; round trip of all 16 through writer and reader (`round-trip.test.ts`) and through every engine export (`music-engine/src/integration/mhd-file.test.ts`) | holds in Node; **no browser test downloads or reopens a template document's MHD file** (§3.5) |

### 2.2 Versions and migration

`migrate()` is the only loading path (`parseDocument` calls it unchanged). The registry is empty
(`migrations/registry.ts`: MHD v1 has no step), so `appliedSteps` is always `[]`; the step mechanics
are tested with synthetic steps (`migrate.test.ts`). A newer `schemaVersion` gives
`unsupported-schema-version` with the version; Studio adds both versions to the message (verified in
`studio-local-mhd.spec.ts`). Holds.

### 2.3 Canonical serialization

`serializeDocument` (`file/serialize.ts`) writes only a validated document, MHD keys in schema order,
`extensions` keys sorted by UTF-16 code units at every depth, arrays in order, compact JSON, one final
`\n`, no BOM, `JSON.stringify` number and string forms (−0 as `0`). Evidence: exact-string tests,
shuffled-insertion determinism, four committed byte-exact canonical goldens
(`fixtures/v1/canonical/`), mutation checks recorded in the WP2 audit. The Studio download of a
fixture is byte-identical to its golden in Chromium, Firefox and WebKit (`studio-local-mhd.spec.ts`).
Holds.

### 2.4 Encoding, BOM, malformed input

`parseDocument` (`file/parse.ts`): size before decoding → strict UTF-8 (pure TypeScript WHATWG fatal
decoder, `file/utf8.ts`) → one leading BOM ignored → `empty-file` → `JSON.parse` → `migrate()`.
Errors are user-safe sentences (no parser positions). Evidence: 13 malformed UTF-8 classes
(`utf8.test.ts`), reader error tables (`parse.test.ts`, 53), Studio refusals in three browser engines.
Holds. Limitation: a UTF-16-encoded JSON file is not routed to the reader (its first byte is not
`{`), so Studio reports the importer's generic "The file could not be imported." rather than an
encoding message — cosmetic, documented here only.

### 2.5 The 50 MB limit — semantics agree in code, tests and MusicHub docs

| Place | Value |
|---|---|
| `MHD_MAX_FILE_BYTES` (`file/format.ts`) | `50_000_000` UTF-8 bytes |
| Writer | refuses > 50 000 000 (`too-large` with `byteLength`); boundary test: exactly 50 000 000 accepted, +1 refused |
| Reader | bytes: `byteLength` checked before decoding; text: length, then exact UTF-8 count; boundary tests for both, including 25 000 001 × "é" |
| Studio | a file > 50 000 000 bytes whose first 64 KiB show a JSON object is refused with the reader's own message before it is read (`refuseBeforeReading`; unit test asserts the same sentence as `parseDocument`; browser test with a 50 000 002-byte file) |
| MUSIC_ENGINE.md §3.4b, ADR-0002 A56, finalization audit §11 | 50 × 10⁶ bytes (SI), the stricter reading, recorded as an implementation choice for the owner's review |
| API.md (PUT document: "50 MB decompressed"), DATABASE.md (`size_uncompressed` "max 50 MB") | **no byte count** |

Code, tests and the MusicHub specifications agree. API.md and DATABASE.md do not pin bytes and no
server endpoint parses MHD yet, so there is no contradiction today; the server must use ≥ 50 000 000
bytes (a 50 MiB server limit would accept every client file). Recommended: pin "50 000 000 bytes" in
API.md and DATABASE.md with the stability declaration (§6, task T2).

### 2.6 Duplicate JSON member names (unresolved decision)

Probe at the baseline (built `music-model`, canonical `guitar-basic` with an inserted duplicate):

| Input | Result |
|---|---|
| `"id"` twice (another UUID first, the original last) | opens; the **last** id is used |
| `"title"` twice (`"Hidden"` first) | opens with the last title; re-writing drops `"Hidden"` and gives bytes identical to the original golden |
| `"format":"other","format":"musichub"` | opens |
| `"format":"musichub","format":"other"` | refused, `not-an-mhd-document` |

- **Contract:** MUSIC_ENGINE.md §3.4b *Limitations* documents "the last one wins" and ADR-0002 A56
  records it as an implementation choice; M2 defines the writer only (it never writes duplicates).
  The behaviour is defined and tested, but it is **not an approved format decision**.
- **Correctness:** only the last value is ever validated, stored, shown, played or exported; an
  earlier value is discarded and never reaches any engine path. No hidden data survives a re-write.
- **Security:** no bypass inside MusicHub — validation runs on the parsed object, which is the object
  used. PHP's `json_decode` (the future server) is also last-wins, so client and server would agree.
  The residual risk is a *parser differential* with a consumer that keeps the first value or rejects
  duplicates (some strict JSON libraries): the same bytes could mean different documents to two
  tools. RFC 8259 says names "SHOULD be unique"; I-JSON (RFC 7493) forbids duplicates.
- **Why decide now:** after the stability declaration, starting to reject duplicates would refuse
  files that open today (a breaking change needing a version bump).
- **Options:** (a) approve last-wins as the v1 contract (no code change; the reader test exists);
  (b) reject duplicates with a duplicate-detecting scan before `JSON.parse` (a small tokenizer, new
  error code such as `duplicate-member`; tests on every nesting level and in extensions; ≈ one task);
  (c) declare writers I-JSON (already true) and readers tolerant, i.e. (a) with the I-JSON statement.
  The audit recommends (b) or (a) — both are defensible; (b) removes the differential, (a) costs
  nothing. **Owner decision; blocks the stability declaration only in the sense that it must be
  taken before it.**

### 2.7 Identity, copy, interoperability

- **Ids on open (M10):** every id kept — Node (`parse.test.ts`, web `mhd-file.test.ts`) and browser
  (`data-document-id` after open, reopen of the download).
- **Save as copy:** `copyDocumentWithNewId` (`file/copy.ts`): new UUIDv7, element ids kept, input
  never mutated (deep-frozen test), no shared objects, refuses an invalid or identical id; the Studio
  copy differs from the export only in the document id (byte comparison in three browser engines);
  the open document keeps its id.
- **GP7, MIDI, alphaTex:** a document read back from its canonical file gives identical Render Score,
  NoteEvents, GP7, MIDI and alphaTex output for every Render Score input and every template
  (`music-engine/src/integration/mhd-file.test.ts`, 136 tests); `importScore` still refuses MHD.
  Studio downloads GP7 and alphaTex of an opened MHD document (browser). There is **no MIDI download
  in Studio** (unchanged since the 12-11 audit; not an exit criterion).

### 2.8 MHD v1 readiness against A24's declaration conditions

| A24 condition | Status |
|---|---|
| A20–A23 implemented | yes (merged; MUSIC_ENGINE.md §3.3) |
| Invariants 1–16 enforced | yes, plus 17–20 (M3, M4, M6, M15) |
| JSON Schema regenerated | yes (snapshot test) |
| `fixtures/v1` updated | yes (validate with zero issues; canonical goldens) |
| `migrate()` framework (identity for v1, newer rejected) | yes |
| Semantic-change rule documented | yes (MUSIC_ENGINE.md §3.4) |
| The owner's declaration | **not given** |

Before declaring, the owner should decide: duplicate members (§2.6), the byte meaning of 50 MB
(§2.5), and confirm the A56 implementation choices (UTF-16 key order, `JSON.stringify` number form,
BOM tolerated on read, element ids kept in a copy).

## 3. Studio lifecycle and recovery

### 3.1 The open path (`apps/web/src/app/studio/local/local-viewer.tsx`)

1. **Selection or drop:** `<input type="file">` (no `accept` filter, by design) or `onDrop`, both
   call `open(file)`.
2. **Detection:** `openLocalFile` (`lib/mhd-file.ts`): `isMhdContentCandidate` → MHD reader, else
   `importScore`. Name and media type unused (browser test with a `.gp`-named MHD file).
3. **Size pre-check** for files > 50 MB (§2.5).
4. **Parse or import, and validation:** complete before anything is replaced. If a score is
   **ready**, a failure only sets the danger Alert ("… The open score was not changed.") — no
   `beginRequest`, so document, transport and session are untouched (`studio-local-failed-open.spec.ts`:
   broken GP7, broken MusicXML, text; `studio-local-mhd.spec.ts`: seven MHD refusals).
5. **Player load:** `captureOpenSession()` snapshots the open score (`lib/studio/session.ts`), then
   `beginRequest(name, 'loading')` clears the Studio UI and `show()` calls the controller through
   `loadDocument` (the test seam's pass-through).
6. **Success:** `commitReady` makes the new document the open score; only then is the status
   "ready".
7. **Failure and rollback:** `restore()` reloads the previous document through the same load path and
   re-applies only what differs (track view, mute/solo/volume, speed, loop, position); layout, zoom,
   master volume, metronome and count-in are player settings no load changes. The Alert adds "The
   previous score was restored." (or "Not restored: …").
8. **Downloads:** `download('mhd' | 'copy')` → `mhdDownload` → `serializeDocument`; one download at a
   time (`exportingRef`); `aria-disabled` while busy.

### 3.2 The player-load test seam

`lib/studio/load-failure-seam.ts`: `loadDocument(controller, doc)` always calls the real
`controller.load(doc)`; only when `window.__MUSICHUB_TEST_LOAD_FAILURE__` is set **and** its `title`
equals the document's title is a successful result replaced by a failure.

- **Production impact:** none unless a script on the page sets the property before the load (no URL,
  storage or server input reaches it). It is bundled in the production build, like the existing
  `__MUSICHUB_PERF__` bridge. Worst case if set: a successful load is reported as failed and the
  previous score is reloaded — no data change. Low risk; build-time gating recommended before the
  Studio is public (task T1).
- **What the tests exercise:** the real controller loads the new document (the player really
  switches), and the rollback really reloads the previous document and re-applies its session
  (`studio-local-load-rollback.spec.ts`, three engines). The real-failure half is covered in Node:
  `controller.test.ts` *rollback* (MIDI failure resets the previous id's settings, render failure
  keeps them; reload works in both).
- **What they do not exercise:** a load that *actually* fails inside alphaTab in a browser (the
  controller left `failed`, partial render); the viewer branch where the previous document cannot be
  reloaded; the "Not restored: …" message; a new request arriving during a restore. No test asserts
  that `loadDocument` is a pass-through when the flag is unset (it is, by reading).

### 3.3 State after failures

| Failure | Document | Transport | Session (view, mix, speed, loop, layout, zoom) | Notes / error |
|---|---|---|---|---|
| Read, import, parse or validation failure while ready | unchanged | unchanged (paused position kept) | unchanged | notes kept; Alert added |
| Player-load failure while ready | previous document reloaded, id kept | **stopped** at the restored position (a load stops the player; a playing score does not resume) | restored | notes restored; the previous download result Alert is cleared |
| Previous document cannot be reloaded | none (failed state) | — | — | Alert names both failures |
| Any failure with no ready score | failed state, as before | — | — | as before |

### 3.4 Confirmed defect: a second file during a replacement drops the rollback

Reading `open()`: the transaction applies only when a score is **ready** (`keep = readyRef.current &&
openedDocument.current !== null`). While a replacement is loading, the status is `loading`, so a
second file takes the old destructive path (`beginRequest` at once), and the first request's
`show()` returns on `id !== request.current` — **before** its rollback could run.

**Probe** (throw-away Playwright spec, deleted; production build; Chromium, Firefox, WebKit, each
once): open `band.gp` (ready), drop a 12-bar MusicXML file, and drop `not a score` the moment the
status becomes `loading`. Result in all three engines: status `failed` ("No score is ready to
play."), Alert "The file could not be imported.", **no `data-document-id`** (the original score is no
longer open), Play disabled, while **the score container still holds a rendered SVG** (two `svg`
elements) — the player was left with the replacement's render although the Studio shows no score.

- **Severity:** medium (document recovery; inconsistent UI). No saved data is lost (nothing is saved;
  the source file is untouched), but an unsaved new composition open at the time would be lost.
- **Blocks:** Phase 1's recovery behaviour as merged in PR #75 (the documented guarantee is phrased
  "while a score is ready", so the documentation is accurate, but the stale render is a defect); not
  MHD v1 stability.
- **Fix direction:** keep the last committed session as "the score to fall back to" until a new
  document is committed (not only while ready), make a superseded request hand its snapshot to the
  next one, and never leave a rendered score without a committed document (reload the fallback or
  clear the view). Tests: the probe above as a regression test, plus a failure during a restore.

### 3.5 Other gaps (not defects)

- No browser test downloads and reopens the MHD file of a **template** document (planned in the WP3
  row of the finalization audit; covered in Node only).
- No "unsaved changes" guard before a replacement; acceptable while there is no editing (Phase 3),
  but a new composition is replaced without a prompt.
- Download success is reported when the file is handed to the browser (completion is not observable
  from the page) — documented.

## 4. Documentation consistency findings

1. **Stale:** MUSIC_ENGINE.md §4.3 still lists `.mhd.json` as "not offered to users before the owner
   declares MHD v1 stable", while `/studio/local` now offers *Download MusicHub file* and *Save as
   copy*. The route is internal and unlinked, so A24's boundary ("the first **user-accessible**
   external `.mhd.json`") is not crossed — but only for as long as `/studio/local` stays unlinked
   and undeployed. The row should say so (task T2).
2. API.md / DATABASE.md byte count (§2.5).
3. The finalization audit's WP3 row promised MUSIC_ENGINE §4.3/§4.7 updates; §4.3 is the stale row
   above.

Not changed by this audit (documentation-only pointers were added, §8).

## 5. Phase 1 exit criteria — consolidated status

ROADMAP.md §Phase 1 *Exit* is unchanged. Numbering as in the 12-11 exit audit.

| # | Criterion | Status | Evidence | What remains |
|---|---|---|---|---|
| E1a | Fixtures import, render and play correctly in **Chrome** | **implemented but not externally verified** | Playwright Chromium, locally (321/324 suite) and in CI (PR #75 run green); MusicXML, GP7, MHD, large pedal score, audio-start states | a Google Chrome run of the agreed fixture set; a listening check |
| E1b | … in **Firefox** | **implemented but not externally verified** | Playwright Firefox 159 locally and in CI (PulseAudio null sink) | a Firefox release run; listening |
| E1c | … in **Safari** | **implemented but not externally verified** | Playwright WebKit only (ADR-0004: not Safari) | a Safari run (macOS) |
| E2a | **GP7** export opens in third-party apps | **partially complete; blocked by an owner decision** | GPIF tests, 13 byte-checked fixtures, internal round trip; MuseScore 4.7.8 opens all 13 (2026-12-09); gap audit: no open MusicHub defect | Guitar Pro 7/8 with the fixture README checklist, or the owner's OQ2 decision on how to verify without Guitar Pro |
| E2b | **MIDI** export opens in third-party apps | **complete and verified as written**, owner confirmation outstanding | Apple AudioToolbox and MuseScore 4.7.8 open all 14 fixtures (2026-12-09) | the owner to confirm that two readers suffice, or a DAW run (README checklist) |
| E3 | Timeline parity tests (**S5**) pass | **partially complete; blocked by an owner decision** | `s5-parity.test.ts` (46 scenarios, 29 inputs), `timeline-parity`, `score-end`, `grace-timing` — green, documented differences | the D1 implicit `repeatStart` (A10, deferred by A29): implement or move out of Phase 1. The ending-bar decision is resolved (M8) |

**Which fixtures E1 means** is still undefined (open since the 12-11 audit): the external runs need
a named fixture list (task T3).

### 5.1 Phase 1 deliverables (ROADMAP.md list above *Exit*)

| Deliverable | Status | Evidence / gap |
|---|---|---|
| `music-model` (validation, ids, tempo map, timeline, NoteEvent with hand, DerivedMeta, migrations, JSON Schema) | complete (Node) | §2 |
| MHD v1 **final** | implemented; **blocked by an owner decision** (declaration) | §2.8 |
| Templates | complete (PR #72) | §2.1 |
| `music-engine` import, Render/Playback Score, controller, clock, lazy MIDI | complete (Node, Playwright) | 12-11 audit §2–§3; unchanged |
| Exports MHD, GP7, MIDI, alphaTex | implemented (PRs #55, #61, #71, #75); external verification per E2a/E2b; MHD pending the declaration | §2.7 |
| Theme mapping | partial: notation colours at creation (T4); no runtime `applyTheme` (owner decision in PR #48) | the dark-theme attribution check depends on it (below) |
| S3 architecture constraint (A16) | met; S3/A9 **deferred to Phase 3** | 12-11 audit |
| S5 semantics work | complete except D1 (A10) | E3 |
| Web studio view mode (drop, visibility, layout, zoom, transport, A-B loop, speed, metronome, count-in, mixer) | implemented (PR #70); not externally verified | E1 |
| MHD open, download, save as copy, transactional replacement | implemented (PR #75); one confirmed defect (§3.4) | §3 |
| Coverage matrix, round-trip goldens | complete | `music-engine/COVERAGE.md` |
| S7 sustain pedal (A18) | implemented; **listening check outstanding** (external) | playback-only pedal, Node and offline-synth evidence |
| S4 import work | complete; independent GP3–GP8 evidence **deferred to Phase 7** (A17) | |
| `/legal/notices` and attribution test | partial: light theme merged; **dark-theme check not run** (waits for `applyTheme`, or an owner decision that the light notation paper in both themes, T4, makes it moot); **no legal review** | |
| Design tokens, `packages/ui`, Storybook | foundation implemented (Button, Alert) | |

## 6. Findings

### 6.1 Confirmed defects

| ID | Severity | Finding | Evidence | User-visible impact | Blocks | Next action |
|---|---|---|---|---|---|---|
| D-1 | Medium | A file opened while a replacement is loading drops the replacement's rollback; the previous score is lost and a rendered score stays on screen in the failed state | `local-viewer.tsx` `open()` (`keep` only when ready), `show()` early return on a newer request; probe §3.4 (three engines) | the open score disappears after a quick second open; the page shows notation with "No score is ready to play." | Phase 1 recovery guarantee; not MHD v1 | T1 |
| D-2 | Low (docs) | MUSIC_ENGINE.md §4.3 says `.mhd.json` is not offered before the declaration, but Studio offers it | §4.3 table; §3.4b *Studio* | none (internal route); misleading for reviewers | neither | T2 |

### 6.2 Unresolved decisions (owner)

| ID | Decision | Blocks |
|---|---|---|
| O-1 | Duplicate JSON member names: approve last-wins or reject (§2.6) | must precede the MHD v1 declaration |
| O-2 | 50 MB = 50 000 000 bytes, to be pinned in API.md/DATABASE.md (§2.5) | must precede the declaration |
| O-3 | Confirm the A56 implementation choices (key order, number form, BOM on read, element ids in a copy) | the declaration |
| O-4 | The MHD v1 stability declaration itself (A24) | MHD v1 stable; also required **before** `/studio/local` (or any page with the MHD download) is user-accessible |
| O-5 | A10 / D1 implicit `repeatStart`: implement in Phase 1 or move it out | E3 |
| O-6 | OQ2: how GP7 compatibility is verified without Guitar Pro | E2a |
| O-7 | Whether two independent readers satisfy E2b (no DAW) | E2b |
| O-8 | Which fixtures E1 means | E1 |
| O-9 | Dark-theme attribution check: needs `applyTheme`, or is it moot given light notation paper in both themes (T4) | `/legal/notices` deliverable |
| — | Rimshot on GM 40 (A6) | no exit criterion (recorded for completeness) |

### 6.3 Risks and assumptions (not defects)

| ID | Severity | Risk | Blocks |
|---|---|---|---|
| R-1 | Medium | **A24 boundary:** `.mhd.json` files can now be produced; MHD v1 may still change without a version bump until declared (MUSIC_ENGINE.md §3.4). Any such file shared before the declaration may stop opening. Safe only while `/studio/local` is internal | MHD v1 declaration must come before exposure |
| R-2 | Low | Duplicate-member parser differential with third-party consumers (§2.6) | via O-1 |
| R-3 | Low | Rollback is verified with a simulated failure after a real load; a real in-browser alphaTab failure is verified only in Node (fake API) | neither |
| R-4 | Low | Test seams (`__MUSICHUB_TEST_LOAD_FAILURE__`, `__MUSICHUB_PERF__`) ship in the production bundle (inert unless set) | neither; gate before public exposure |
| R-5 | Low | The 50 MB open test is CPU-heavy (≈ 70 s under full parallel load); CI runners may be slower | neither |
| R-6 | Low | A restored score is stopped, not resumed; the previous download-result Alert is cleared | neither (documented) |
| R-7 | Low | UTF-16 JSON is reported as "could not be imported" rather than an encoding error (§2.4) | neither |

### 6.4 Missing external evidence

Google Chrome, Firefox release and Safari runs of the E1 fixture set; a listening check (A18
sustain pedal, mute/solo, playback in general); Guitar Pro 7/8 opening the 13 GP7 fixtures (or the
OQ2 decision); optionally a DAW for the 14 MIDI fixtures (or the O-7 confirmation); the
`/legal/notices` dark-theme run and a legal review; the `main` CI E2E result for `3a107ca`.

## 7. Verdicts

- **MHD v1:** the implementation meets every A24 condition except the owner's declaration, and the
  end-to-end behaviour (writer, reader, limits, ids, extensions, velocity, templates, copy, engine
  interoperability) is verified by code and tests. **Ready for the owner's decision once O-1 to O-3
  are taken; not declared stable.**
- **Phase 1:** **not complete.** Remaining: D-1 (implementation), the external validation of §6.4, and
  the owner decisions O-4 to O-9. No exit criterion other than E2b is met as written, and E2b awaits
  the owner's confirmation.

## 8. Closure plan

Ordered by dependency; each task is one cohesive pull request or one recorded campaign.

### T1 — Studio replacement robustness (implementation)

- **Scope:** fix D-1 (a committed fallback session that survives superseded requests; no rendered
  score without a committed document); gate both test seams behind a build-time flag so production
  bundles do not read them (R-4); browser regression tests for the gaps of §3.2/§3.5.
- **Dependencies:** none.
- **Deliverables:** `local-viewer.tsx` / `lib/studio/session.ts` changes; docs (MUSIC_ENGINE.md §3.4b
  *Studio*, DESIGN_SYSTEM.md §6).
- **Automated tests:** the §3.4 race as a Playwright test (three engines); a second file during a
  restore; the previous document failing to reload (seam on both titles) → failed state with both
  messages; "Not restored" message; `loadDocument` pass-through when unset (unit); a template
  document's MHD download and reopen (browser).
- **Manual validation:** none beyond the T3 browser runs.
- **Acceptance:** no sequence of opens leaves the Studio without its last committed score unless
  that score itself cannot be reloaded; the page never shows a rendered score while the status is
  failed; the seam is absent from a production bundle (checked by a build-output test); full suite
  green in CI.

### T2 — MHD v1 stability package (owner decisions + documentation, optional small code)

- **Scope:** owner decisions O-1, O-2, O-3; if O-1 = reject, a duplicate-member scan before
  `JSON.parse` with a new reader error; fix D-2 (§4.3 row); pin 50 000 000 bytes in API.md and
  DATABASE.md; record the declaration (or its refusal) in ADR-0002 with the A24 checklist (§2.8).
- **Dependencies:** owner decisions; T1 is independent but should land first if the Studio route is
  to be exposed.
- **Deliverables:** ADR amendment, MUSIC_ENGINE.md §3.4/§3.4b/§4.3, API.md, DATABASE.md; code and
  tests only if O-1 = reject.
- **Automated tests:** (if reject) duplicates at every nesting level, in extensions, `__proto__`,
  first/last positions, error code and message, Studio refusal; existing round trips unchanged.
- **Manual validation:** none.
- **Acceptance:** every MHD file rule has an approved decision; docs, code and tests agree; the owner's
  declaration recorded — after which format changes need a `schemaVersion` bump.

### T3 — External validation campaign (recorded evidence, no code expected)

- **Scope:** O-8 (the fixture list) first; then Google Chrome, Firefox release and Safari runs of
  that list on `/studio/local` (import, render, play, the downloads); a listening check (sustain
  pedal A18, mute/solo, speed, loop, count-in, metronome); Guitar Pro 7/8 with the GP7 fixture
  checklist or the O-6 decision; DAW run for MIDI or the O-7 confirmation; `/legal/notices`
  dark-theme decision (O-9) and the legal review.
- **Dependencies:** T1 (so the runs test the final recovery behaviour); owner access to the
  applications.
- **Deliverables:** results in the fixture READMEs and a dated audit section; any defect found becomes
  its own fix task.
- **Automated tests:** none new (the Playwright suite stays the regression net).
- **Acceptance:** each E1/E2 row has recorded evidence from the named real application or an owner
  decision that replaces it.

### T4 — S5 / A10 decision and, if chosen, the D1 implicit `repeatStart`

- **Scope:** O-5. If implement: the Playback Score `repeatStart` for D1 documents (MUSIC_ENGINE.md
  §5), parity tests in `s5-parity.test.ts`, offline-synth evidence; if move: a ROADMAP decision
  record.
- **Dependencies:** owner decision.
- **Acceptance:** E3's remaining gap is closed by tests or by a recorded owner decision.

### Phase 1 closure

After T1–T4: a short closing audit that re-runs the full suite, checks CI on `main`, collects the T3
evidence and the decision records, and asks the owner to declare Phase 1 complete (or names what is
missing). Not declared here.

## 9. Files changed by this audit

This report, and discoverability pointers only: ROADMAP.md (Phase 1 exit-audit paragraph), the
Phase 1 exit audit (§14), AGENTS.md (status line). Uncommitted.

## 10. Resolution status (added after the audit; the findings above are unchanged)

- **D-1 — fixed on branch `phase1/studio-replacement-race`, commit `5346490` (based on `main` at
  `3a107ca`), not merged, CI not run.** Policy *latest request wins, with one committed fallback*
  (`apps/web/src/lib/studio/replacement.ts`; MUSIC_ENGINE.md §3.4b *Concurrency* on that branch):
  every replacement attempt has a generation, stale completions change nothing, the committed
  score stays recoverable until a newer document commits, and without a committed or loading score
  the player's content is hidden. The §3.4 reproduction is a Playwright regression test made
  deterministic with a load gate, with eight further overlap and recovery scenarios
  (`studio-local-replacement.spec.ts`; 180/180 runs at five repeats in Chromium, Firefox and WebKit,
  no retries). External browsers were not used.
- **R-4 — addressed on the same branch:** the Studio test hooks are compiled in only with
  `NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1`; a production build contains none of their names (checked by
  `apps/web/scripts/check-test-hooks.mjs` in the CI JS job).
- **§3.5 template gap — addressed on the same branch:** a template composition's MHD download,
  reopen, playback and byte-identical re-download are covered in the browser
  (`studio-local-template-mhd.spec.ts`).
- Everything else in §6–§8 is unchanged: no external validation was performed, no owner decision
  was taken, MHD v1 is not declared stable and Phase 1 is not complete.

## 11. Follow-up: MHD v1 stability readiness (2026-12-16)

The decision package for the MHD v1 stability declaration is `docs/audits/2026-12-16-mhd-v1-stability-readiness.md` (baseline `d8e9899`). It verifies
the implemented contract item by item, compares the duplicate-member policies with a JS/PHP probe
and a rejection prototype, pins the size limit as 50 000 000 bytes (not 50 MiB) in the
documentation, and adds two open questions (extension integers outside ±(2^53 − 1); a maximum
nesting depth). It carries O-1 to O-4 (§6.2) forward as S-1 to S-4. The findings above are unchanged; MHD v1
is not declared stable.
