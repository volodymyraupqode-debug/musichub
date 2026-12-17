# MHD v1 stability readiness (2026-12-16)

- **Baseline:** `main` = `origin/main` = `d8e9899` (PR #76, Studio replacement concurrency, merged),
  clean; branch `phase1/mhd-v1-stability-readiness`. Two older local branches are ahead of `main` by
  commit identity only; their content is merged (`docs/phase1-final-readiness-audit` → PR #76,
  `phase1/strategy-b-oracle` → PR #34).
- **Purpose:** a decision-ready package for the owner's explicit MHD v1 stability decision (A24).
  **MHD v1 is not declared stable here.** No schema, version, validation rule, canonical form,
  duplicate-key policy or size limit was changed. Added: characterization tests, an isolated
  interoperability probe, an option-B prototype (both outside every package), documentation
  corrections.
- **Inputs:** the 2026-12-15 Phase 1 final readiness audit (§2, §6 O-1–O-4), the 2026-12-12 MHD v1
  finalization audit (M1–M16), ADR-0002 A24/A56, MUSIC_ENGINE.md §3.3–§3.4b, §4.3, API.md,
  DATABASE.md, the code in `packages/music-model/src/{schema,validate,migrations,file}`,
  `apps/web/src/lib/{mhd-file.ts,studio/}`, `apps/api`, and CI (`.github/workflows/ci.yml`).
- **Verdict (§9):** the package **is ready for an explicit stability decision**, provided the owner
  first decides S-1 (duplicate members), S-2 (server byte count) and the two new questions this
  audit raises — S-5 (extension numbers outside ±(2^53 − 1)) and S-6 (maximum nesting depth) —
  because each would be a breaking change after the declaration.

## 1. MHD v1 contract summary (as implemented and approved)

| Area | Contract | Source |
|---|---|---|
| Model | strict Zod schemas; unknown keys refused; `extensions` the only open object (`vendor.name` keys, ASCII, `musichub.` reserved, values finite JSON) | M12, M16; `schema/document.ts` |
| Validation | `validateDocument`: structure, then the cross-field invariants 1–20 (38 issue codes); M5 repeated identical clef and triplet feel allowed; M6 all staff display options may be off | MUSIC_ENGINE.md §3.3; A56 |
| Text | well-formed Unicode (no lone surrogate), no normalisation (NFC/NFD distinct), `meta.title` and track names non-blank | M3 |
| Velocity | `Note.velocity` is authored data, preserved through validation, writer, reader and copy; playback need not apply it | M9 |
| Identity | opening keeps the document id and every element id; *Save as copy* gives a new UUIDv7 document id and keeps element ids | M10 |
| Versions | `schemaVersion` 1; `migrate()` the only loading path; newer versions refused (`unsupported-schema-version`); the registry has no step | M16; A25 |
| Canonical form | the validated document only; MHD keys in schema order; extension keys sorted by UTF-16 code units at every depth; arrays in order; compact; one final `\n`; UTF-8 without BOM; numbers and strings as `JSON.stringify` writes them (−0 → `0`) | M2; A56 choices |
| Reading | size before decoding → strict UTF-8 (one leading BOM ignored) → empty check → `JSON.parse` → `migrate()` | §3.4b |
| Files | written `.mhd.json`; `.mhd.json`, `.mhd`, `.json` read, recognised by content; `application/json` | M1 |
| Size | 50 000 000 bytes of UTF-8 (§4) | M13 |
| Studio export | the open document unchanged; session state never written | M11 |

## 2. Verification matrix

Results from this branch (§8). "Node" = Vitest in Node 26; "browsers" = Playwright Chromium,
Firefox and WebKit on the production-equivalent test build (not Google Chrome, a Firefox release or
Safari).

| # | Item | Implementation | Tests | Result |
|---|---|---|---|---|
| 1 | Strict UTF-8 (overlong, surrogates, > U+10FFFF, stray and truncated bytes) | `file/utf8.ts` `decodeUtf8` | `utf8.test.ts` (13 malformed classes, full-range round trip) | pass (Node) |
| 2 | BOM: one ignored on read, never written | `file/parse.ts`, `file/format.ts`; writer | `parse.test.ts` (text and bytes), `serialize.test.ts`, `mhd-file.test.ts` (web) | pass |
| 3 | Empty, malformed JSON, invalid UTF-8 | `parse.ts` | `parse.test.ts` error tables; browsers `studio-local-mhd.spec.ts` | pass (Node, browsers) |
| 4 | Unsupported version (newer, invalid) | `migrations/migrator.ts` | `migrate.test.ts`, `parse.test.ts`, browsers (both versions named) | pass |
| 5 | Duplicate member names (current: last-wins) | `JSON.parse` in `parse.ts` | **new** `duplicate-members.test.ts` (8: id, `schemaVersion` order, `format`, nested, invalid first value, escaped spelling, `__proto__` in extensions, silent drop on re-write) | pass — behaviour pinned, policy open (§3) |
| 6 | Unknown fields refused | strict schemas | `document.test.ts`, `parse.test.ts`, `serialize.test.ts` | pass |
| 7 | Reserved `musichub.` namespace, key form | `ExtensionsSchema` | `extensions.test.ts`, `format-hardening.test.ts` | pass |
| 8 | Extension preservation, `__proto__` at every depth | `ExtensionsSchema` (`copyJson`) | `extensions.test.ts`, `parse.test.ts`, `copy.test.ts`, `round-trip.test.ts` (120 generated) | pass |
| 9 | Canonical bytes, goldens | `file/serialize.ts` | `round-trip.test.ts` (`toMatchFileSnapshot`, `fixtures/v1/canonical/*`), `serialize.test.ts` exact strings; browsers: download = golden | pass; goldens unchanged |
| 10 | Object key order, array order | writer | `serialize.test.ts` (schema order, UTF-16 sort, insertion-order independence, arrays kept) | pass |
| 11 | Numbers: −0, `1.0`, overflow, > 2^53 | writer; `isJsonValue` | `serialize.test.ts` (−0); **new** `json-limits.test.ts` (5) | pass; **gap**: integers > 2^53 change silently (§6, S-5) |
| 12 | Nesting depth | recursive validation | **new** `json-limits.test.ts` (600 levels open; 20 000 refused with `migration-failed`) | pass; **gap**: no contractual maximum, engine-dependent boundary (§6, S-6) |
| 13 | 50 000 000-byte boundary | `MHD_MAX_FILE_BYTES`; writer; reader; Studio `refuseBeforeReading` | `serialize.test.ts`, `parse.test.ts` (exactly accepted, +1 refused, UTF-8 counting), `round-trip.test.ts` (M13 constant), `mhd-file.test.ts`, browsers (50 000 002-byte file) | pass |
| 14 | Document and element id preservation on open | reader | `parse.test.ts`, `mhd-file.test.ts`, browsers (`data-document-id` after reopen) | pass |
| 15 | *Save as copy* identity | `file/copy.ts` `copyDocumentWithNewId` | `copy.test.ts` (27), `mhd-file.test.ts`, browsers (copy = export with only the id changed) | pass |
| 16 | Authored velocity | schema, writer, reader, copy | `serialize.test.ts`, `parse.test.ts`, `copy.test.ts`, `round-trip.test.ts`, `mhd-file.test.ts` | pass |
| 17 | Migration path, future versions refused | `migrate()`, empty registry | `migrate.test.ts` (synthetic steps), reader tests | pass; no real step exists |
| 18 | Template documents: export, reopen, repeated canonical download | `createDocumentFromTemplate`; Studio | `round-trip.test.ts` (all 16 templates); browsers `studio-local-template-mhd.spec.ts` (download → reopen → play → byte-identical download → extension written canonically → copy) | pass |
| 19 | GP7, MIDI, alphaTex unchanged across an MHD round trip | engine | `music-engine/src/integration/mhd-file.test.ts` (136: every Render Score input and template) | pass (Node; no third-party reader) |
| 20 | Studio recovery around MHD opens | `lib/studio/replacement.ts`, `session.ts` | `studio-local-replacement.spec.ts`, `studio-local-load-rollback.spec.ts`, `studio-local-failed-open.spec.ts` | pass (browsers) |

No test was weakened, no golden regenerated.

## 3. Duplicate member names — options (recommendation, not a decision)

**Current behaviour (§2 #5).** `JSON.parse` keeps the last value at every depth; escaped spellings
of one name are the same member; only the last value is validated and written; a re-write drops the
others silently. The order of two `schemaVersion` members decides whether a file opens.

**Cross-language probe** (`docs/audits/2026-12-16-mhd-v1-stability/`, `cases.mjs`,
`results-js.txt`, `results-php.txt`; PHP 8.4.16, Node 26): JavaScript and PHP `json_decode`
(associative and object mode) both keep the last value, both treat `"a"` as `"a"`, both keep
`__proto__` as data. They agree.

| | A. Keep last-wins | B. Reject duplicates before parsing |
|---|---|---|
| JS path | unchanged | a pre-scan of the decoded text (only when `JSON.parse` accepted it), new reader error (e.g. `duplicate-member`) |
| PHP path | `json_decode` agrees today | a server would need the same check (PHP has no flag for it; `json_decode` cannot report duplicates) |
| Cross-language | JS and PHP agree; **not** every tool does — first-wins or rejecting parsers read the same bytes differently (RFC 8259: names "SHOULD be unique"; I-JSON, RFC 7493: "MUST NOT") | every conforming reader agrees on what MusicHub accepts |
| Security (evidence) | no bypass inside MusicHub: only the value that is used is validated (tests). Residual: a parser differential — e.g. a first-wins gateway sees `schemaVersion` 2 or another `id` than MusicHub uses | no differential for files MusicHub accepts |
| Complexity / cost | none | prototype `duplicate-scan-prototype.mjs`: correct on 10 edge cases (escapes, surrogate pairs, braces in strings, arrays of objects, `__proto__`); ≈ 0.8 s on a 49 MB document vs ≈ 0.48 s for `JSON.parse` (Node 26, `results-scan.txt`) — roughly +170 % read time at the limit, negligible for normal files |
| Changing later | A → B after the declaration **breaks** files that open today (version bump needed) | B → A later is a relaxation (non-breaking for readers) |
| Tests needed | existing characterization becomes the contract | every depth, extensions, escaped names, `__proto__`, error code and message, Studio refusal, performance at 50 MB, PHP parity when a server exists |

**Recommendation:** **B (reject)**, decided before the declaration — it removes the parser differential, costs one cohesive task, and is the only direction that is non-breaking to reverse. If the owner prefers A, the contract should say so explicitly ("last value wins; writers MUST NOT produce duplicates") so third-party tools know the rule. Either way the decision must precede the declaration (S-1).

## 4. Size limit — exact definition now used in the documentation

> **50 MB = 50 000 000 bytes of UTF-8** (decimal megabytes: 50 × 10⁶). It is **not** 50 MiB
> (52 428 800 bytes). A document or file of exactly 50 000 000 bytes is accepted; 50 000 001 is
> refused — by `serializeDocument`, by `parseDocument` before decoding, and by Studio before reading
> a JSON-looking file. The server's byte count is not implemented and is an open owner decision
> (S-2).

Written in MUSIC_ENGINE.md §3.4b (M13), API.md (PUT document), DATABASE.md (`size_uncompressed`),
ADR-0002 A56 M13, `packages/music-model/README.md`. The implementation is unchanged (it matches the
approved M13 and A56's recorded choice).

## 5. Documentation inconsistencies found and corrected

| Where | Was | Now |
|---|---|---|
| MUSIC_ENGINE.md §4.3 (`.mhd.json` row) | "not offered to users before the owner declares MHD v1 stable" | offered by *Download MusicHub file* and *Save as copy* on the unlinked, not-indexed development route `/studio/local`; no linked or deployed page offers it; not declared stable (A24) |
| MUSIC_ENGINE.md §3.4b heading, *Studio* heading | "on branch …, not merged" | merged, PR #74, #75, #76; not declared stable |
| MUSIC_ENGINE.md §3.4b M13 | "50 MB" | §4 wording |
| MUSIC_ENGINE.md §3.4b *Limitations* | duplicate members "owner decision if wanted" | current behaviour, not an approved rule; pointer to §3 and the characterization tests; new bullet for number range and depth (§6) |
| API.md, DATABASE.md | "50 MB" without a byte count | §4 wording; server value open |
| ADR-0002 A56 (M1, M10, M11, M13 statuses; WP2, WP3, concurrency lines) | "not merged" | merged (PR #74, #75, #76); M13 byte definition |
| DESIGN_SYSTEM.md §6 *MusicHub file* | "local …, not merged" | merged, PR #75 (#76) |
| `packages/music-model/README.md` limits row | bytes without the MiB distinction | §4 wording |

**Exposure boundary (verified):** `/studio/local` has no link in the app (`git grep` finds none
outside its own files), sets `robots: { index: false, follow: false }`, and no deployment workflow
exists (`.github/workflows/ci.yml` builds and tests only). Anyone running a build can open it by
URL. Per A24, the first *user-accessible* `.mhd.json` marks the stability boundary, so the
declaration must come before this route (or any page with the MHD download) is linked or deployed.

Noticed, not changed (outside MHD scope): DESIGN_SYSTEM.md §6 still calls the GP7 download
(PR #55) and the Studio view mode (PR #70) "not merged".

Not claimed anywhere: stability, external compatibility, real-browser validation.

## 6. Cross-language and interoperability review

**PHP backend:** `apps/api/routes/api.php` defines only `GET /health`; no controller, model or
migration parses, stores or returns MHD. There is no second MHD parser or serializer to compare, and
none was added. The probe below shows what a future server must do; nothing here is a requirement
until the owner decides the server design.

| Case (probe) | MusicHub reader (JS) | PHP `json_decode` | Consequence for a future server |
|---|---|---|---|
| Duplicate names | last wins | last wins (both modes) | agree (§3) |
| UTF-8 BOM | ignored | **Syntax error** | strip one BOM before decoding, or refuse — must match the reader |
| Invalid UTF-8 | refused | refused | agree |
| Lone surrogate escape `\ud800` | parsed, then refused by validation (M3) | refused | agree at the MHD level |
| `-0` / `-0.0` | written as `0` | kept as `-0` (float) | a PHP re-encode would not be canonical |
| Integer > 2^53 | **rounded** (…993 → …992) and rewritten | exact (int) | client and server disagree on the value (S-5) |
| `1.0` | written `1` | `1`, or `1.0` with `JSON_PRESERVE_ZERO_FRACTION` | re-encoding flags matter |
| `1e400` | refused (not finite) | decodes to INF; `json_encode` fails | agree on refusal only if the server validates |
| `{}` value | `{}` | **`[]` in associative mode** (Laravel's default request decoding) | decoding to arrays corrupts empty extension objects; store raw bytes or decode as objects |
| `/` and non-ASCII | written raw | escaped (`\/`, `é`) unless `JSON_UNESCAPED_SLASHES \| JSON_UNESCAPED_UNICODE` | a PHP re-encode is not byte-canonical |
| Nesting 600 | opens (refused from ≈ 1 700, engine-dependent) | **refused** (default depth 512) | client and server accept different documents (S-6) |

**Recommendation for the server (when it is built):** store and return the client's canonical bytes
unchanged; validate by decoding as objects (never associative arrays) with an explicit depth and a
BOM rule equal to the reader's; never re-encode with default flags. Not implemented, not decided.

**Remaining compatibility risks (summary):**

| ID | Risk | Severity | Blocks the declaration? |
|---|---|---|---|
| C-1 | Duplicate members: parser differential with third-party tools | Medium | decision required first (S-1) |
| C-2 | Integers outside ±(2^53 − 1) in extensions change silently on re-write; PHP keeps them | Medium | decision required first (S-5) |
| C-3 | No maximum nesting depth: JS engines differ (≈ 1 700 in Node), PHP default 512; deep refusals are reported as `migration-failed` | Low–Medium | decision required first (S-6) |
| C-4 | Server byte count, BOM, empty-object and re-encoding rules undefined (no server) | Low today | S-2 before the declaration; the rest with the server design |
| C-5 | External readers never checked for MHD (no third-party tool reads MHD by design) | Low | no |
| C-6 | `/studio/local` exposure: safe only while unlinked and undeployed (A24) | Medium if exposed | the declaration must precede exposure |

## 7. Conditions before stability can be declared

1. Owner decisions S-1, S-2, S-5, S-6 (below) taken and, where they change behaviour, implemented
   with tests in one cohesive task (format, reader, writer, Studio messages, docs).
2. The A56 implementation choices confirmed (S-3): UTF-16 key order, `JSON.stringify` number form,
   BOM tolerated on read, element ids kept in a copy.
3. A24's conditions re-checked at that commit: invariants enforced, JSON Schema regenerated,
   `fixtures/v1` and canonical goldens current, `migrate()` framework, semantic-change rule — all
   met today (2026-12-15 audit §2.8; unchanged).
4. CI green on `main` for that commit (JS, PHP, E2E).
5. The declaration recorded in ADR-0002 (date, scope, what becomes a breaking change), before
   `/studio/local` or any MHD download is linked or deployed.

## 8. Validation on this branch

Focused (before the full run): music-model 891 passed (25 files; 16 new); music-engine
`mhd-file.test.ts` 136 passed; web `mhd-file.test.ts` + `lib/studio` 71 passed; Playwright
`studio-local-mhd.spec.ts` + `studio-local-template-mhd.spec.ts` 30 passed in Chromium, Firefox and
WebKit, no retries.

Full validation (this machine, the final state of the branch):

| Check | Result |
|---|---|
| `pnpm format:check`, `git diff --check` | clean |
| `pnpm depcruise` | no violations (457 modules, 1 468 dependencies) |
| `pnpm turbo run lint typecheck test build --force` | 36/36 tasks, **0 cached** |
| music-model / music-engine | 891 passed / 2 651 passed, 7 skipped (gated benchmarks) |
| web / ui / design-tokens / api-client | 122 / 61 / 50 / 2 passed |
| spikes S2 / S6 | 677 passed, 4 skipped / 32 passed |
| production build: `check:test-hooks absent` | absent (107 files scanned) |
| `CI=1 pnpm test:e2e` (test build, retries 1 as in CI) | web: 351 passed, 3 skipped, 0 failed, 0 flaky (Chromium, Firefox, WebKit); S1 spike: 2 passed; 10/10 turbo tasks, 8 of them cached build steps (inputs unchanged since the focused run), the e2e tasks themselves never cached |
| test build: `check:test-hooks present` | present (114 files scanned) |
| PHP `composer lint` (Pint, Larastan) | passed, 0 errors; `composer test` not run (needs the Docker services; no PHP change) |
| Probes | `results-js.txt`, `results-php.txt`, `results-scan.txt` reproduced after formatting |

Nothing here is claimed for CI (not run on this branch).

## 9. Owner decisions (open)

Numbered S-n (stability) to avoid clashing with the 2026-12-15 audit's O-n: S-1 = its O-1, S-2 = O-2,
S-3 = O-3, S-4 = O-4; S-5 and S-6 are new.

| ID | Question | Recommendation (not approved) |
|---|---|---|
| S-1 | Duplicate member names: last-wins (A) or reject (B)? | B, before the declaration (§3) |
| S-2 | Is the server's "50 MB" 50 000 000 bytes, like the client? | yes — one byte count everywhere (§4) |
| S-3 | Confirm the A56 implementation choices | confirm (they are implemented and tested) |
| S-4 | Declare MHD v1 stable (A24) | after S-1, S-2, S-5, S-6 and before any exposure of the MHD download |
| S-5 | Extension numbers outside ±(2^53 − 1): refuse, or accept with documented rounding? | refuse (as I-JSON recommends), so no value changes silently |
| S-6 | A maximum nesting depth (e.g. 64 for extensions, or 512 to match PHP's default) with its own error code? | define one well below every engine's stack limit, with a clear error |

**Ready for an explicit stability decision:** yes, as a decision package — the implementation is
verified (§2) and the remaining questions are listed with evidence. Declaring stability before
S-1, S-5 and S-6 are decided would freeze behaviours that are currently accidental.

## 10. Owner decisions taken (2026-12-16, added after the audit; the findings above are unchanged)

| ID | Decision | Implementation |
|---|---|---|
| S-1 | reject duplicate member names (option B) | reader `duplicate-member`, structure scan before `JSON.parse` |
| S-2 | 50 000 000 bytes for client and server | API.md, DATABASE.md; implementation unchanged |
| S-3 | all recorded A56 choices confirmed | ADR-0002 A57 |
| S-4 | stability declaration deferred to a separate decision | nothing declared |
| S-5 | reject unsafe integers in extensions | invariant 21, `extension-number-unsafe` |
| S-6 | maximum nesting depth 512 | as PHP counts it (≤ 511 containers); reader `too-deep`, invariant 22 `nesting-too-deep` |

Recorded in ADR-0002 Amendment 23 (A57); implemented on branch `phase1/mhd-v1-format-decisions`,
not merged. Rows #5, #11 and #12 of §2 and risks C-1 to C-3 of §6 are resolved there; C-4 (BOM,
empty objects and re-encoding on a future server) and the conditions of §7 that depend on the
declaration remain. MHD v1 is not declared stable.

*Update (2026-12-17; the text above is kept as recorded):* the S-1–S-6 implementation is merged
(PR #77, `d494b16`). MHD v1 is still **not** declared stable; the decision packet is
`docs/audits/2026-12-17-phase1-rc/mhd-v1-stability-decision.md`.
