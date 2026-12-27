# Phase 1 RC — MHD v1 stability decision packet (G6)

Part of the Phase 1 release-candidate validation package
(`docs/audits/2026-12-17-phase1-release-candidate-validation.md`).

**MHD v1 is not declared stable.** This packet only states the decision and its facts; the owner
makes the decision (ADR-0002 A24, A57 S-4). Nothing here changes the format, its version or any
rule. It consolidates the MHD v1 stability readiness audit
(`docs/audits/2026-12-16-mhd-v1-stability-readiness.md`), its owner decisions (A57), and the
final exit audit §8, re-checked against `main` at `94fd7bc`.

## 1. State of the contract at `94fd7bc` (verified)

- `MHD_SCHEMA_VERSION = 1` (`packages/music-model/src/constants.ts`); no migration step exists, so
  `migrate()` is the identity for v1 and refuses newer versions.
- The MHD contract code (`packages/music-model/src/{schema,validate,file}`, `constants.ts`) last
  changed in PR #77 (`f0423cc`, S-1–S-6). The canonical goldens
  (`packages/music-model/fixtures/v1/canonical/`) last changed in PR #74 (`2c4ca3a`). PR #78 (the
  closure work, D-2/D-3) changed no MHD code, schema, fixture or golden.
- CI on `main` at `94fd7bc`: the JS job (format, lint, types, boundaries, tests, build, codegen)
  and the PHP job are green; the **E2E job failed** (one intermittent WebKit scroll test, unrelated
  to MHD; RC document §5).

*Checked 2026-12-28:* nothing in `packages/music-model` changed between `94fd7bc` and `f7183d6` (PR
#87). PR #87 changed only how the importer fills `tempoChanges`, not the format.

## 2. Approved owner decisions that make up MHD v1

| Decision | Content | Record |
|---|---|---|
| A20–A23 | MHD v1 notation semantics: tenuto, slurs (A21, cross-voice and cross-staff allowed), transposing instruments and written keys, default dynamic *f* | ADR-0002 Amendment 10 |
| A24 | Stability boundary: the first user-accessible external `.mhd.json`, IndexedDB draft or server revision; **no production saving until the owner declares MHD v1 stable**; afterwards every structural or semantic breaking change needs a `schemaVersion` bump and a migration | ADR-0002 A24 |
| A25 | `migrate()` is the only loading path; error codes; no downgrade | ADR-0002 A25 |
| M1–M16 | The file contract: `.mhd.json` (M1), canonical form (M2), well-formed text (M3), spelling (M4), stateful signatures — repeating the current clef or triplet feel allowed (M5, modified), percussion and tablature rules — all display options off allowed (M6, modified), string numbering (M7), no ending bar that opens a repeat (M8), authored velocity preserved without inventing playback semantics (M9, modified), identity on open and *Save as copy* (M10), Studio export writes the document unchanged (M11), open extensions with `musichub.` reserved (M12), 50 MB (M13), array order (M14), no degenerate tuplets (M15), strict schemas and versioning rules (M16) | ADR-0002 A56 |
| S-1–S-6 | Duplicate members refused; 50 000 000 bytes for client and server; A56 choices confirmed; the declaration deferred (S-4); unsafe extension integers refused; depth 512 | ADR-0002 A57 |

## 3. Implemented safeguards (the questions the owner asked about)

| Topic | Contract | Implementation and evidence |
|---|---|---|
| **Duplicate JSON keys** (S-1) | A member name repeated in one object, at any depth and however it is escaped, is refused (`duplicate-member`: "The file names the same field twice in one object, so it cannot be read unambiguously."). The writer never writes duplicates. | One-pass structure scan in `file/structure.ts`, reported when the text is otherwise valid JSON. Tests: `structure.test.ts`, `duplicate-members.test.ts`, Studio cases in `studio-local-mhd.spec.ts` |
| **Size limit** (M13, S-2) | At most **50 000 000 bytes** of UTF-8 (decimal; not 50 MiB = 52 428 800). Exactly 50 000 000 is accepted; 50 000 001 is refused. The server will use the same count. | `MHD_MAX_FILE_BYTES` in the writer and the reader (checked before decoding); the Studio refuses a JSON-looking file above the limit before reading it. Boundary tests in `serialize.test.ts`, `parse.test.ts`, web `mhd-file.test.ts`, and browsers (a 50 000 002-byte file). API.md and DATABASE.md say the same |
| **Maximum nesting depth** (S-6) | 512 as PHP's `json_decode` counts it: at most 511 arrays and objects inside each other, the root included | Reader: `too-deep` before parsing. Validator: invariant 22 `nesting-too-deep` before the schema, iterative. `MHD_MAX_NESTING_DEPTH = 512`; `json-limits.test.ts` (511 accepted, 512 refused, both paths) |
| **Safe integers** (S-5) | Extension numbers that are integers outside ±(2^53 − 1) are refused (invariant 21, `extension-number-unsafe`), not rounded. MHD's own numbers are bounded by the schema. | `validate-document.ts` `checkExtensions`; `json-limits.test.ts` (2^53, 2^53 + 1, −2^53, 1e21, 1.5e300; the writer too) |
| **Canonical serialization** (M2, A56, S-3) | Only from a validated document. MHD keys in schema order; extension keys sorted by UTF-16 code units at every depth; arrays in order; compact; one final `\n`; UTF-8 without a BOM; numbers and strings as `JSON.stringify` writes them (−0 → `0`). Deterministic. | `serializeDocument` (`file/serialize.ts`). Committed byte-exact goldens of the four fixtures; round-trip and determinism tests; a browser download equals the golden |
| **BOM handling** (A56, S-3) | One leading UTF-8 BOM is ignored on reading; the writer never writes one, so such a file opens but is not canonical. Other encodings (UTF-16) are refused. | `parseDocument` (strict WHATWG UTF-8 decoder); `parse.test.ts`, `serialize.test.ts`, web `mhd-file.test.ts` |
| **Save as Copy identity** (M10, S-3) | Opening keeps the document id and every element id. *Save as copy* gives a new UUIDv7 document id and keeps every element id, extension and authored value; the open document is unchanged. The copy's canonical file equals the original's except for the id. | `copyDocumentWithNewId` (`file/copy.ts`; refuses a non-UUIDv7 id, the same id, an invalid document); Studio *Save as copy* → `<title> (copy).mhd.json`. `copy.test.ts` (27), web `mhd-file.test.ts`, browsers |
| Content recognition (M1) | A file is MHD when its content (after an optional BOM and whitespace) starts with `{` and the reader accepts `format: "musichub"`; name and media type never decide | `isMhdContentCandidate`, `parseDocument`; Studio opens `.mhd.json`, `.mhd`, `.json` |
| Strict UTF-8 and text (M3) | Malformed UTF-8 refused; lone surrogates refused; no Unicode normalisation | `utf8.ts`, invariant 20 |
| Authored velocity (M9) | Preserved exactly through validation, writer, reader and copy; playback need not apply it | round-trip tests |

## 4. Known interoperability limitations (would be frozen by a declaration)

1. **Non-integer number literals** are read as the nearest IEEE-754 double, as every such JSON
   reader does (`0.1000000000000000055511151231257827` reads as `0.1`).
2. **Strict schemas:** unknown keys are refused. A newer writer's additions need a version bump
   (M16).
3. **Not in v1:** chord diagrams and styling (M16); gzip (`.mhd.json.gz`) is not read or written
   by the client.
4. **The JSON Schema** (`json-schema/mhd-v1.schema.json`) does not express the cross-field
   invariants, 21 and 22 included. `validateDocument` and `parseDocument` are authoritative; a
   third-party tool that validates only with the JSON Schema accepts files MusicHub refuses.
5. **No server path exists.** The rules a future PHP server must follow are known but not built
   (readiness audit §6, C-4): strip or refuse one BOM like the reader (PHP's `json_decode` fails on
   a BOM); decode as objects, never associative arrays (`{}` becomes `[]` in Laravel's default
   decoding); store the client's canonical bytes and never re-encode with default flags (PHP
   escapes `/` and non-ASCII and keeps `-0`); decode with an explicit depth. They belong to the
   Phase 4 server design and are not part of a client declaration.
6. **No third-party MHD reader exists** by design; interoperability is with MusicHub's own reader
   only.
7. **No migration step has ever run on a real document.** The mechanics are tested with synthetic
   steps only.
8. **Exposure:** `/studio/local` (the only page with *Download MusicHub file* and *Save as copy*) is
   unlinked and `noindex`, and no deployment exists. Anyone who runs a build can reach it by URL.
   Under S-4 the declaration must come **before** that route is linked or deployed. A24 makes the
   first user-accessible external `.mhd.json` the stability boundary. *(Wording corrected
   2026-12-20: this said "or any page offering an MHD download", which no owner decision states
   beyond `/studio/local`. Whether another page may offer one before the declaration is an open
   question for the owner; owner decision package §3, D-1.)*

## 5. Conditions already met for a declaration (A24 and the readiness audit §7)

- A20–A23 implemented; invariants 1–22 enforced; JSON Schema generated and snapshot-tested;
  `fixtures/v1` and the canonical goldens current; `migrate()` framework in place; the
  semantic-change rule documented (MUSIC_ENGINE.md §3.4).
- S-1, S-2, S-3, S-5, S-6 decided and implemented (PR #77).
- Not yet met: CI fully green on the declared commit. At `94fd7bc` JS and PHP are green and E2E is
  red (RC document §5).

## 6. The decision the owner must make

**Decision D-MHD (ADR-0002 A24 / A57 S-4):** *Declare MusicHub Document v1 (`schemaVersion` 1,
the contract of A56 and A57 as implemented at a named commit) stable — yes or not yet?*

- **If yes**, the declaration should record:
  - the date and the commit it applies to (CI fully green there);
  - its scope: the client format and reader/writer rules of §2–§3; the server rules stay with the
    Phase 4 design;
  - what becomes a breaking change: any structural or semantic change, including relaxing or
    tightening an acceptance rule, needs a `schemaVersion` bump and a `migrate()` step;
  - that production saving may then be built (A24). It does not exist yet; local drafts are Phase 3
    and cloud storage Phase 4.

  Record it in ADR-0002 as a new amendment, update ROADMAP.md and AGENTS.md, and do it before
  `/studio/local` is linked or deployed (S-4).
- **If not yet**, record that MHD v1 stays pre-stability. A24 then stays in force (no production
  saving), and S-4 (`/studio/local` stays unlinked and undeployed). The local *Download MusicHub
  file* and *Save as copy* stay as approved (M1, M10, M11). The format may still change without a
  version bump. *(Wording corrected 2026-12-20; see the owner decision package §3, D-1, for the open
  question about other pages.)*

**Linked decision D-P1-MHD (closure decision package §10, §11 item 7):** ROADMAP lists "MHD v1
final" as a Phase 1 deliverable. The owner either declares MHD v1 stable (D-MHD yes) **or** states
explicitly that Phase 1 closes with MHD v1 implemented and ready but undeclared. Either answer
satisfies the Phase 1 gate; silence satisfies neither.

This packet makes no recommendation between the two. The readiness audit's view, recorded
2026-12-16, is that the format is ready for an explicit decision, and the remaining
format-affecting questions S-1, S-5 and S-6 have since been decided and implemented.
