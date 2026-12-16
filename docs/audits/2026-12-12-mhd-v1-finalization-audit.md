# MHD v1 finalization audit (2026-12-12)

- **Baseline:** `main` = `origin/main` = `b4634be` (PR #72, composition templates, merged), clean;
  branch `phase1/mhd-v1-finalization-audit`.
- **Scope:** the MusicHub Document (MHD) v1 as implemented in `packages/music-model` and used by
  `packages/music-engine` and `apps/web`, read against MUSIC_ENGINE.md §3–§4, ADR-0002 (A20–A25 and
  later amendments), API.md and DATABASE.md. Preparation for the owner's stability declaration
  (ADR-0002 A24) and for the MHD export.
- **What this audit does not do:** it declares nothing stable, changes no schema, validator,
  migration, API or behaviour, and implements no export. Every recommendation below is a proposal
  for the owner (§9).

Status words: **guaranteed** (enforced by code and covered by tests), **documented only** (stated
in the specifications, not enforced), **gap** (neither), **open** (needs an owner decision).
Evidence marked *probe* comes from throwaway tests run for this audit against the code at the
baseline (not committed); each one can be repeated with the snippet given in §7.3.

## 1. Executive summary

MHD v1 is close to finalizable. The model is complete for everything MusicHub imports, renders,
plays and exports today. Its structure is strict, all 16 documented invariants are enforced, ids,
versioning, migration and extensions have settled contracts (A24, A25), and every path through which
a document enters the application validates it. Nothing in the public API leaks alphaTab.

Three things stand between the current state and a stable v1 with a safe export:

1. **No defined file format yet.** MHD exists as an in-memory model with a JSON Schema, but there is
   no canonical serialization (key order, whitespace, extension ordering, text encoding), no reader
   for MHD files in the application (`migrate()` has no caller outside `music-model`), and the file
   extension is documented as `.mhd.json` while the export task names `.mhd` (decision M1).
2. **Validation gaps that become breaking changes once v1 is stable.** The validator accepts some
   documents whose meaning is contradictory or undefined: a spelling that does not match the pitch
   (it contradicts §3.2's definition of `spelling`), a fretted pitch above MIDI 127, a percussion
   staff with strings and a transposition, a staff that shows nothing, repeated triplet-feel and
   clef markings (two spellings of one state, unlike time and key signatures), lone UTF-16
   surrogates in text (which PHP's `json_decode`, used by the planned Laravel API, rejects), and a
   valid structure whose playback order the timeline refuses (the open "ending bar that opens the
   next repeat" decision). Tightening any of these after the stability declaration needs a
   `schemaVersion` bump and a migration (MUSIC_ENGINE.md §3.4, A24), so they should be decided now
   (M3–M8).
3. **Semantics that depend on an engine.** "Absent brush duration = engine default" and the
   carry-forward of `tripletFeel` and `Bar.clef` are defined only by the music-engine adapter, not by
   MHD (M5, M9).

No correctness defect in the implementation was found against the documented contract, except
that the validator does not enforce the documented meaning of `Note.spelling` (§8, finding F1).

**Recommendation:** approve the decisions in §9. Then implement in three substantial pull requests:
(1) the format tightening, (2) the canonical serializer and reader with the stability
declaration, (3) the Studio download and open workflow (§6).

## 2. Architecture and implementation map

| Concern | Where | Notes |
|---|---|---|
| Types and structure | `packages/music-model/src/schema/document.ts` | Zod 4 `strictObject` everywhere; `MhdDocument` and all types are `z.infer` of the schemas |
| Format identity | `src/constants.ts` (`MHD_FORMAT = 'musichub'`, `MHD_SCHEMA_VERSION = 1`, `PPQ = 960`) | `format` and `schemaVersion` are literals in the schema |
| Element ids | `src/ids/id.ts` | 12 characters base62, Web Crypto, unbiased; injectable source (`createIdGenerator`) |
| Document id | `src/ids/document-id.ts` | lowercase UUIDv7, monotonic within a generator |
| Validation | `src/validate/validate-document.ts`, `issues.ts` | schema first; cross-field invariants only when the structure is valid; stable issue codes |
| Migration | `src/migrations/` | `migrate()`; empty, frozen v1 registry; deep-frozen step input; user-safe errors (A25) |
| JSON Schema | `json-schema/mhd-v1.schema.json`, `src/schema/json-schema.ts` | structure only, generated and checked byte for byte |
| Derivations | `src/derive/`, `src/timeline/` | written keys and spelling, dynamics, DerivedMeta, playback order, tempo map |
| Templates | `src/templates/` | 16 frozen templates, `createDocumentFromTemplate` (validated) |
| Fixtures | `fixtures/v1/*.mhd.json` + `.expected.json` | 4 hand-written documents, zero issues |
| Import (foreign formats) | `packages/music-engine/src/import/` (`importScore`) | alphaTab Score → MHD; new ids; validated |
| Render / playback / exports | `packages/music-engine/src/render`, `playback`, `export` | each starts with `validateForConversion` (one `validateDocument`) |
| Studio | `apps/web/src/app/studio/local/` | holds the opened document in memory; view and mixer changes are session state in the controller, not in the document |
| Server (planned) | API.md §4, DATABASE.md §3.5 | stores `.mhd.json.gz` revisions; validates only an envelope and size limits; not implemented |

**Entry paths of a document into the application** (all validated): `importScore` (GP3–GP8,
MusicXML, Capella, alphaTex), `createDocumentFromTemplate`, and the S3 benchmark bridge (active only
when a page script sets `window.__MUSICHUB_PERF__`, as the gated benchmark does), which loads through `PlaybackController.load`, which
validates again. **No path reads an MHD file**: `importScore` does not recognise MHD JSON, and
`migrate()` is not called by the application.

**Dependencies:** `music-model` is pure TypeScript with Zod only (no DOM, I/O, React or alphaTab;
enforced by `.dependency-cruiser.cjs` and the ESLint presets). `music-engine` depends on
`music-model` and is the only alphaTab importer. `apps/web` uses both. No package exposes alphaTab
types: `public-declarations.test.ts` and the export-list tests check the built declarations and the
runtime exports of `@musichub/music-engine`.

## 3. Confirmed guarantees

| # | Guarantee | Evidence |
|---|---|---|
| G1 | Every MHD object is strict: unknown keys and unknown enum values are errors (`schema.unrecognized_keys`, `schema.invalid_value`) | `document.ts` (all `strictObject`/`enum`); `fixtures.test.ts` *rejects unknown keys*; probe P28 |
| G2 | Format identification: `format === 'musichub'`, `schemaVersion === 1`; a newer version gives `unsupported-schema-version` (validator and `migrate`), version 0 or a non-integer gives `invalid-schema-version` | `validate-document.ts` `checkSchemaVersion`; `migrate.test.ts`; probe P27 |
| G3 | Ids: element ids 12-character base62, document id lowercase UUIDv7; all element ids, slur ids included, unique in the document (`duplicate-id`) | `ids/*.test.ts`, `validate-document.test.ts` (invariant 1) |
| G4 | Invariants 1–16 of MUSIC_ENGINE.md §3.3 and the further checks (drums are percussion, drum techniques, brush length, keyboard-only hands and pedal) are enforced with stable issue codes; warnings: incomplete voice, fermata not on a beat, ottava not displayed | `issues.ts`; 114 tests in `validate-document.test.ts`, `notation-semantics.test.ts`, `fixtures.test.ts` |
| G5 | Referential integrity of slurs (endpoints are notes of the same track, ordered, unique) | invariant 16 tests |
| G6 | One spelling per state for flags (`true` or absent), positions (reduced fractions), time and key signatures (no repeats of the current value) | `document.ts` (`flag`, `PositionSchema`); `redundant-time-signature`, `redundant-key-signature` |
| G7 | `validateDocument` and `migrate` never mutate their input; `migrate` returns a validated deep-equal copy and never throws for JSON-compatible input | `migrate.test.ts` (A25 D1, D3, D6) |
| G8 | Extensions are preserved verbatim as an independent copy, own `"__proto__"` keys included; keys `vendor.name`; values must be JSON | `extensions.test.ts`, `migrate.test.ts`; probe P19 |
| G9 | The JSON Schema is generated deterministically and matches the committed file | `json-schema.test.ts` |
| G10 | The parsed document returned by `validateDocument` (and `migrate`) has its keys in schema order, whatever the input order, and re-validating it gives byte-identical JSON (idempotent). The committed fixtures are not stored in that order (3 of 4 differ textually; the content is equal). | probes P23, P24 |
| G11 | Numbers survive `JSON.stringify`/`JSON.parse` exactly (fractional bpm, volume `1e-7`); `-0` becomes `0`, which has the same meaning everywhere it is allowed | probe P25 |
| G12 | Every application entry path and every consumer validates: import, templates, PlaybackController load, GP7, MIDI and alphaTex exports | §2; `import-score.test.ts`, `templates.test.ts`, the export tests (`invalid-document`) |
| G13 | Templates generate documents with zero issues, deterministic with injected ids, sharing no object with the catalog or each other | `templates.test.ts`, `integration/templates.test.ts` |
| G14 | Settled semantics with owner decisions: concert keys and sounding pitch/spelling (A22), default dynamic *f* and its carry (A23), tenuto (A20), slurs (A21), left-hand fingering numbering (A49), half-open hi-hat key (A12), repeat and navigation order (A10–A13, A36–A39), natural harmonic without a fret uses the note's fret (D1), stability boundary (A24), migration contract (A25) | ADR-0002 |

## 4. Unresolved decision register

Each entry: current state → why it matters → options → recommendation → compatibility →
**blocks stable v1?** / can it be deferred?

### M1. File extension and media type

- **Current:** MUSIC_ENGINE.md §3, PROJECT_SPEC.md §2 (formats table) and DATABASE.md §3.5
  (`documents/{id}/{n}.mhd.json.gz`) all use `.mhd.json`. The export task names "a downloadable
  `.mhd` file". There is no media type.
- **Why:** the extension is part of the user-visible contract and of file association. Changing it
  later leaves files with two names in circulation.
- **Options:** (a) `.mhd.json`; (b) `.mhd`; (c) write one and read both.
- **Recommendation:** (c), writing `.mhd.json` as documented and opening `.mhd.json`, `.mhd` and
  `.json`. Detection is by content (`format: "musichub"`), not by name, as for the other formats.
  Download as `application/json`: no registered type exists, and a vendor type
  (`application/vnd.musichub+json`) can be added later without breaking files.
- **Compatibility:** none for documents; only naming.
- **Blocks stable v1:** yes for the export (the name ships with the first file); the media type can
  be deferred.

### M2. Canonical serialization

- **Current:** none defined. `JSON.stringify` of an in-memory document follows insertion order,
  which differs between the importer, the templates and hand-written fixtures. The schema-order
  output of `validateDocument` (G10) is already a canonical order for every MHD object, except inside
  `extensions` (copied in insertion order).
- **Why:** deterministic bytes are needed for reproducible exports, diffs, golden tests, content
  hashes and server revision comparisons.
- **Options:**
  1. Key order: (a) schema order; (b) lexicographic everywhere.
  2. Extensions: (a) keep insertion order; (b) lexicographic at every depth.
  3. Layout: (a) 2-space indentation with a final newline; (b) compact (one line) with a final
     newline. Measured on the 300-bar × 8-track performance document: 2.1 MB compact, 8.6 MB with
     2-space indentation (4×).
  4. Encoding: UTF-8 without a BOM (JSON requires UTF-8 on the wire).
- **Recommendation:**
  - Key order: (a), schema order, as `validateDocument` already produces. It reads naturally (`id`
    first, `format` and `schemaVersion` at the top) and needs no new code.
  - Extensions: (b). JSON objects are unordered, so this changes no data and keeps A25's
    "verbatim" rule; array order is kept.
  - Layout: (b), compact with a final newline, for files and storage alike. Indentation quadruples the
    size of large scores and brings them nearer the size limit (M13). Any JSON viewer pretty-prints
    the file, and one byte form serves hashing, diffs and revisions.
  - Numbers: JavaScript's shortest round-trip form. No `NaN` or `Infinity`, which the schema
    already forbids.
  - Output: the canonical text is produced only from a validated document, so an invalid document
    has no canonical form.
- **Compatibility:** none (no saved documents exist).
- **Blocks stable v1:** yes for the export; the definition must exist before the first file.

### M3. Text rules: well-formed Unicode and blank text

- **Current:** strings are checked for length only. A lone surrogate (`"\uD800"`) is accepted, and
  `JSON.stringify` writes it as an escape that JavaScript reads back (probe P10). A title made only of
  spaces is valid. Text is not normalised. The MusicXML import produced no-break spaces in metadata
  (finding of the alphaTex PR).
- **Why:** PHP's `json_decode`, which the planned Laravel API uses to validate the envelope (API.md
  §4), rejects unpaired surrogate escapes (`JSON_ERROR_UTF16`), so such a document could not be
  saved. Blank titles and names give unusable lists and file names.
- **Options:** (a) keep as is; (b) reject lone surrogates in every string; (c) also require at least
  one non-whitespace character in `meta.title` and `Track.name`; (d) additionally normalise to NFC.
- **Recommendation:** (b) + (c), no NFC normalisation. Normalisation changes user data, and equal
  appearance is not needed for identity. Lengths stay counted in UTF-16 code units, as Zod counts
  them.
- **Compatibility:** a stricter rule. Free before the declaration, a breaking change after it.
- **Blocks stable v1:** yes.

### M4. Spelling must match the pitch

- **Current:** `Note.spelling` is "the spelling of the sounding pitch" (§3.2, A22), but the
  validator accepts any spelling. Probe P1: `pitch: 60`, `spelling: D` is valid. The Render Score
  then reports "Spelling D does not match the sounding pitch 60; alphaTab's default spelling is
  used".
- **Why:** a document can carry data whose meaning contradicts its definition, and each consumer
  resolves it differently.
- **Options:** (a) error when `(step + alter) mod 12 ≠ sounding pitch mod 12`; (b) warning; (c) keep.
- **Recommendation:** (a). On stringed staves it is checked against the pitch derived from string,
  fret, tuning and capo.
- **Compatibility:** stricter; free now, breaking later. The importer and the templates never write
  a mismatching spelling: the importer writes alphaTab's spelling of the same pitch, and the
  templates write no notes.
- **Blocks stable v1:** yes.

### M5. Carry-forward and single spelling of `tripletFeel` and `Bar.clef`

- **Current:** MHD documents time and key signatures as "only when they change". `tripletFeel` and
  `Bar.clef` are not documented either way. The Render Score carries both forward
  (`render/master-bars.ts`, `render/bars.ts`), and the importer writes them only when they change
  (`import/master-bars.ts`, `import/bars.ts`). Repeating the current value is valid (probe P5).
- **Why:** carry-forward is semantics. Without it in MHD, a second reader could treat an absent
  value as "none" or "default clef". Repeats give two spellings of one document.
- **Options:** (a) document carry-forward and reject repeats (as invariant 8 does for time and key
  signatures); (b) document carry-forward and allow repeats; (c) per-bar values without
  carry-forward.
- **Recommendation:** (a). `MasterBar.tripletFeel` applies from its bar until the next change; absent
  on bar 0 means `none`. `Bar.clef` applies to its staff from its bar until the next change; absent on
  bar 0 means the instrument's default clef (the documented adapter rule, written into MHD). `Bar.ottava`
  stays per bar (decided, Q-D).
- **Compatibility:** documents semantics the engine already implements; the stricter repeat rule is
  free now and breaking later.
- **Blocks stable v1:** yes.

### M6. Instrument and staff consistency

- **Current (probes P2, P3, P4, P31):** valid documents include a percussion staff with `stringed`
  and `transpositionPitch`; a staff with all four display flags `false`; `display.tab` on a staff
  without strings (also not percussion); a fretted note whose sounding pitch exceeds 127
  (open string + capo + fret up to 199); a `guitar`-family track marked percussion.
- **Why:** these documents have no consistent meaning (what pitch is played, what is shown).
  Consumers disagree: the MIDI export leaves out-of-range keys out with a warning, the Render Score
  does not check them.
- **Options:** errors for each; warnings; leave.
- **Recommendation:**
  - Errors:
    - a percussion staff with `stringed` or `transpositionPitch`;
    - a staff with no display flag `true`;
    - `display.tab` on a staff that is neither stringed nor percussion (percussion staves are drawn
      as drum tab by the adapter rule);
    - a sounding pitch outside 0–127 (derived pitch, harmonic and trill frets included where they
      define a pitch).
  - Allowed: a non-drums family marked percussion (e.g. a woodwinds "percussion" kit is a real GM
    practice); keep it.
- **Compatibility:** stricter; free now, breaking later. No importer output or template is
  affected: the import goes through alphaTab's model, which has none of these, and the 29
  Render-input round trips and template tests would show any change.
- **Blocks stable v1:** yes.

### M7. Meaning of string numbers and tuning order

- **Current:** §3.2 says the tuning lists "MIDI pitches, highest string first" and "string 1 = highest
  string"; an ascending tuning is valid (probe P30).
- **Why:** re-entrant tunings (ukulele G-C-E-A, some 12-string and baroque tunings) have no
  "highest-pitched first" order, so the rule cannot be enforced as written. What matters is that
  string 1 is the first tablature line.
- **Recommendation:** define string *n* as the *n*-th tablature line from the top (the first tuning
  entry). Its pitch is whatever the tuning says, not necessarily the highest. Reword the
  specification; no validation change.
- **Compatibility:** none (wording matches current behaviour).
- **Blocks stable v1:** no, but should be in the v1 text.

### M8. Valid structures without a defined playback order

- **Current:** an ending bar that opens the next repeat is valid MHD (invariant 9 ends the group
  there) but the timeline refuses it (`timeline-unsupported`, ADR-0002 A37; open owner decision).
- **Why:** a stable format should not contain valid documents whose playback is undefined. Defining
  the order later changes the meaning of existing documents, which counts as a semantic breaking
  change under A24.
- **Options:** (a) decide the order now; (b) make the structure invalid in v1 (it can be allowed in
  v2 with defined semantics, an additive relaxation); (c) keep it valid but unplayable.
- **Recommendation:** (b) unless the owner decides (a) now. The validator then rejects what the
  timeline cannot play. A10/D1 (the implicit `repeatStart`) is **not** affected: it concerns
  alphaTab parity of the Playback Score only, and the MHD order is already defined (rule 5, A39).
- **Compatibility:** stricter; free now.
- **Blocks stable v1:** yes (one of (a) or (b)).

### M9. Values whose default is defined by an engine

- **Current:**
  - `Beat.effects.brush.duration` absent = "engine default" (§3.2). The Playback Score uses
    alphaTex's formula (A28 P1): a quarter of the beat's playback duration divided by its notes.
  - `Note.velocity` absent = "default from dynamic"; when present it is not played. alphaTab has
    no per-note velocity, and the Render Score, NoteEvents and the MIDI export report it as
    `playback-ignored`.
- **Why:** a format whose defaults are "whatever the engine does" cannot be read the same way by a
  second implementation (the planned `music-worker`, mobile).
- **Options (brush):** (a) write A28 P1's formula into MHD; (b) keep "engine default".
  **Options (velocity):** (a) keep, defined as the authored velocity that overrides the dynamic, with
  v1 playback documented as not honouring it; (b) remove before the declaration; (c) make playback
  honour it before the declaration.
- **Recommendation:** brush (a). Velocity (a): it is imported from GP files and the MIDI export
  intent is clear; honouring it in playback is an engine feature, not a format change.
- **Compatibility:** brush (a) documents current behaviour; velocity (b) would be breaking later.
- **Blocks stable v1:** brush wording yes (it is semantics); velocity no, if (a).

### M10. Document identity when a file is opened

- **Current:** no MHD reader exists. Imports of foreign formats get a new document id and new element
  ids. Ids "stay unchanged when an element is edited or moved; import, copy and paste create new ids"
  (`ids/id.ts`).
- **Why:** comments, practice results and revisions refer to ids (DATABASE.md). If opening an
  exported file regenerated ids, those references would break. If it kept the document id while
  the original is still open or synced, two documents would share one identity.
- **Options:** (a) keep document id and element ids on open, and offer an explicit "save as copy"
  that gives a new document id (element ids may stay, they are unique per document); (b) always
  regenerate the document id on open, keep element ids; (c) regenerate everything.
- **Recommendation:** (a). The file *is* that document. Server sync resolves concurrent revisions
  through `If-Match` (API.md §4). A copy is an explicit user action.
- **Compatibility:** behavioural contract of the reader, not schema.
- **Blocks stable v1:** yes for the export/import contract.

### M11. What a Studio export contains

- **Current:** Studio holds the opened document. Track order and visibility, mute, solo, volume,
  speed, loop, zoom and layout are session state (controller and view), and the document's `mixer`
  is the default at load (`playback/mix.ts`). No editing exists (Phase 3).
- **Options:** (a) export the opened document unchanged; (b) write the session mixer into `mixer`
  before export.
- **Recommendation:** (a). "Document changes only via commands" (AGENTS.md non-negotiables); session
  settings are not document edits. Revisit with `editor-core`.
- **Blocks stable v1:** no (behaviour of the export feature).

### M12. Extension policy

- **Current:** any `vendor.name` key with JSON values, preserved verbatim. `alphatab.unmapped` is
  named in §3.2 for future unmapped data, but the importer does not write it (A26 B1). The Render
  Score reports extensions as `extension-ignored`.
- **Options:** (a) keep open; (b) reserve `musichub.*` for MusicHub; (c) a size limit per extension.
- **Recommendation:** (a) + (b), with no extension-specific size limit (the document limit covers
  it, M13). Canonical ordering per M2.
- **Blocks stable v1:** reserving `musichub.*` should precede the first file (it restricts keys); the
  rest can be deferred.

### M13. Size limits of a file

- **Current:** 1–64 tracks, 1–5000 master bars; no limit on beats or notes. The API limits a
  document to 10 MB gzip / 50 MB uncompressed. The 300-bar × 8-track performance document is
  2.1 MB as compact JSON (8.6 MB indented). At that density, a document at the structural limits
  (5000 bars × 64 tracks) would be several hundred MB, so the byte limit, not the counts, is the
  binding limit.
- **Recommendation:** adopt the API's 50 MB uncompressed as the MHD file limit (the export refuses
  larger output with a clear error; the reader refuses larger input before parsing); no element
  counts.
- **Blocks stable v1:** no (a reader and writer limit, not a schema rule), but it belongs in the
  export contract.

### M14. Order of notes in a chord and other array orders

- **Current:** array order is preserved and is meaningful for voices (voice 0 is primary), beats,
  bars, tracks, staves and master bars. The order of notes in a beat and of slurs in a track has no
  musical meaning and is not normalised.
- **Recommendation:** keep author order; define it as "preserved, without musical meaning"; no
  sorting (sorting would change every imported document's bytes for no semantic gain).
- **Blocks stable v1:** no (documentation only).

### M15. Degenerate rhythmic values

- **Current:** a tuplet with `actual === normal` (e.g. 3:3, which equals no tuplet) and a grace rest
  are valid (probe P11).
- **Recommendation:** error for `actual === normal` (two spellings of one value). Keep grace rests
  valid: they are legal notation, rare, and alphaTab's model has them.
- **Blocks stable v1:** yes for the tuplet rule if adopted (stricter); otherwise no.

### M16. Confirmations of settled rules (no change proposed)

The owner is asked to confirm, as part of the declaration, that these stay as decided:

- Strict schemas with every structural change bumping `schemaVersion` (§3.4); extensions as the only
  open place.
- `migrate()` as the single loading path (A25).
- Integer `schemaVersion` (no minor versions).
- Chord diagrams and score-wide styling outside v1 (§3.2): a later version bump.
- Track colour as a token id.
- Mute and solo together allowed (a GP7 limitation only).

**Not decision items for the format:** A10/D1 (Playback Score parity), rimshot on GM 40 (A6, engine
mapping), Guitar Pro verification (OQ2), S3/A9.

## 5. Recommended final v1 contract

If the owner approves the recommendations of §4, MHD v1 at the declaration is:

1. **Structure:** the current `document.ts` schemas, tightened by M3, M4, M5, M6, M8 and M15
   (validator rules; the only schema-level change is the string check of M3). Strict objects,
   `format: "musichub"`, integer `schemaVersion: 1`.
2. **Semantics:** MUSIC_ENGINE.md §3.2–§3.3 with A20–A23, A49, A12, A36–A39, D1, plus:
   - carry-forward of `tripletFeel` and `clef` (M5);
   - string numbering by tablature line (M7);
   - the brush default formula and the velocity definition (M9);
   - array-order meaning (M14).
   No value's meaning depends on an engine.
3. **Identity:** ids as today; files keep their ids when opened (M10).
4. **File:**
   - UTF-8 without a BOM, JSON, the canonical form of M2 (schema key order, sorted extension keys,
     compact, final newline);
   - written as `.mhd.json`; `.mhd.json`, `.mhd` and `.json` read, detected by content (M1);
   - at most 50 MB (M13).
5. **Reading:** bytes → strict UTF-8 decode (a leading BOM tolerated) → `JSON.parse` →
   `migrate()` → a validated document or a user-safe error. A newer `schemaVersion` gives the update
   prompt.
6. **Writing:** `validateDocument` (errors refuse, warnings are reported) → canonical text. The
   writer never drops or changes data: no defaults are filled in, nothing is removed.
7. **Round trip:** for every valid document, `read(write(doc))` deep-equals `doc`, and
   `write(read(text))` equals `text` for canonical text. This is guaranteed for MHD itself.
   Round trips through other formats (GP7, MIDI, alphaTex) stay lossy as documented in §4.4–§4.6.

## 6. Export implementation plan

Reusable today: `validateDocument` (canonical key order, G10), `migrate()` (reader core), the id
generators, the templates and fixtures as test inputs, the 29 Render Score inputs, the web download
helpers and result summary (`apps/web/src/lib/gp-export.ts`), and the Playwright export patterns
(`studio-local-export.spec.ts`, `studio-local-alphatex.spec.ts`).

Missing: the tightened rules, a canonical serializer, a byte/text reader, a Studio open path for MHD,
and an MHD download.

**Responsibilities:** `music-model` owns MHD reading and writing. It is pure: text in, text out, no
I/O, so it fits the package rules. `music-engine` keeps foreign formats only: `importScore` does not
read MHD, and its export functions stay for GP7, MIDI and alphaTex. The web app routes an opened
file by content: MHD to the `music-model` reader, everything else to `importScore`. Import, export
and migration stay separate: migration happens only inside the reader.

| WP | Pull request | Content | Depends on |
|---|---|---|---|
| WP1 | **Format tightening** | the approved rules of M3–M6, M8, M15 in the validator (new issue codes), the M3 string check in the schema, regenerated JSON Schema, negative tests per rule, the 29 inputs and templates still valid, spec wording for M5, M7, M9, M14, ADR-0002 amendment | owner approval of §9 |
| WP2 | **Canonical MHD writer and reader + declaration** | `music-model`: `serializeDocument(doc)` → `{ ok, text, issues } \| { ok: false, issues }` (validate, canonical order, sorted extension keys, layout, size limit) and `parseDocument(bytesOrText)` → `migrate` result with user-safe errors (UTF-8, BOM, JSON syntax, size); fixtures rewritten in canonical form (content unchanged, sidecars kept); determinism, idempotence and round-trip tests on fixtures, templates, the 29 inputs and property-generated documents; the owner's stability declaration recorded (A24) in the same PR or immediately after | WP1 |
| WP3 | **Studio MHD export and open** | "Download MusicHub file" (`<title>.mhd.json`, shared result Alert, one export at a time) and opening `.mhd.json`/`.mhd` through the same file input and drop zone (content detection, reader errors in the existing danger Alert, id kept per M10); e2e in Chromium, Firefox and WebKit: download, reopen equals original, template document round trip, invalid and newer-version files; docs (MUSIC_ENGINE §4.3/§4.7, DESIGN_SYSTEM §6, ROADMAP, exit audit) | WP2 |

Estimated: **three substantial pull requests**. WP1 and WP2 could be combined if the owner prefers,
but separating them keeps the semantic review (WP1) apart from the I/O contract (WP2). Server-side
storage (API, envelope JSON Schema, Laravel) is not part of Phase 1's MHD export.

## 7. Test and validation matrix

### 7.1 Existing coverage

- `music-model`: 529 tests:
  - schema;
  - every invariant, positive and negative;
  - migrations (framework, frozen input, user-safe errors);
  - ids;
  - extensions (`__proto__`);
  - JSON Schema determinism;
  - 4 fixtures with sidecars;
  - derivations, timeline and templates.
- `music-engine`: import, Render and Playback Score, the three exports and their round trips through
  alphaTab, and every template through all engine paths.

**Missing:** any MHD serialization or reading test; determinism of serialized bytes; round trips
through MHD text; tests for the gaps in §4 (they pass today, i.e. the documents are accepted).

### 7.2 Proposed matrix (WP1–WP3)

| Area | Cases | Level |
|---|---|---|
| Valid minimal | one master bar, one track, one staff, one voice with one whole rest; blank template | unit |
| Valid complex | the 4 fixtures, 29 Render inputs, 16 templates, GP7/alphaTex feature documents, 300 × 8 performance document | unit |
| Feature families | one document per family: rhythm (dots, tuplets, graces), pitch and spelling, keys and transposition, time and tempo changes, dynamics and articulations, guitar techniques, tuning and capo, percussion and techniques, fingering, slurs, repeats/endings/navigation, pedal and hands, lyrics and text, extensions | unit (round trip per family) |
| Invalid | each issue code (existing) plus each new rule of WP1; malformed JSON; wrong `format`; non-object; truncated file; BOM handling; invalid UTF-8; lone surrogates; over-size input | unit |
| Boundaries | every limit of the README table at min and max; 5000 bars; 64 tracks; 10 strings; fret 36; tempo 20/400; text 200 / 10 000 | unit |
| Determinism | equal documents with different key orders and extension orders give identical bytes; serializing twice gives identical bytes; idempotence `write(read(write(d))) === write(d)` | unit |
| Round trip | `read(write(d))` deep-equals `d` for every valid input above; ids, extensions (`__proto__` included) and numbers unchanged | unit / property |
| Migration | v1 identity through the reader; newer version → update error; the step chain (existing tests, unchanged) | unit |
| Templates | every template → write → read → equal; → Studio | unit / e2e |
| Studio | download name and content, reopen equals original (track names, bars, playback ready), document from a template, imported GP7/MusicXML document, failure Alert for invalid/newer files, keyboard, three browsers | e2e |
| Regression | GP7, MIDI, alphaTex export suites and round trips unchanged | existing |

Documents "modified through Studio" do not exist until `editor-core` (Phase 3). Session changes
(mixer, track view) must be shown not to enter the file (M11).

### 7.3 Probe snippets (repeatable)

Each probe is a few lines in a Vitest file inside `packages/music-model/src`: create a document
with `createDocumentFromTemplate('piano' | 'drums' | 'guitar-electric', { documentId, generateId })`,
change one field, and print `validateDocument(doc)`. P1 sets
`notes: [{ pitch: 60, spelling: { step: 'D', alter: 0 } }]`. P2 adds `stringed` and
`transpositionPitch: -12` to the drum staff. P3 sets tuning `[127, …]`, capo 36, fret 36. P4 sets all
display flags `false`. P5 repeats `tripletFeel: 'none'` and clef `G2`. P10 sets the title to
`'   '` and `'\uD800x'`. P11 adds a before-beat grace rest and a 3:3 tuplet. P22 sets mute and solo.
P23 validates a document with reversed key order and prints `Object.keys` of the output. P24
re-validates each fixture's output and compares `JSON.stringify` texts. P25 round-trips `pan: -0`,
`volume: 1e-7` and `bpm: 120.123456789`. P27 sets `schemaVersion` 2 and 0. P28 adds an unknown key
and an unknown family. P30 reverses a tuning. P31 marks a guitar track as percussion.

## 8. Risks and compatibility

- **F1 (validation gap against the documented contract):** `Note.spelling` is defined as the
  spelling of the sounding pitch, but a contradicting spelling is valid (M4). No user data exists,
  and the Render Score falls back with a diagnostic, so nothing is corrupted today. It must be
  resolved before the declaration; it does not block export work otherwise.
- **Breaking-change window:** every stricter rule of §4 is free only until the declaration. After
  it, each needs a `schemaVersion` bump and a migration step (A24).
- **Second readers:** the server validates only an envelope (API.md). Until `music-worker`
  (Phase 8), semantic validity rests on the client, so the canonical writer must refuse invalid
  documents.
- **Cross-language JSON:** lone surrogates (M3) are the one known PHP incompatibility. JavaScript
  numbers are IEEE doubles. PHP decodes floats the same way, and integers stay below 2^53.
- **Fixtures not canonical:** rewriting them in canonical order (WP2) changes bytes, not content; the
  sidecars and tests compare content.
- **Engine-defined semantics:** until M5 and M9 are written into MHD, a change in the adapter could
  silently change a document's meaning.
- **Scope risk:** the open-file path changes Studio's import flow; it must keep `importScore`'s
  behaviour for foreign formats unchanged (existing e2e).

## 9. Decisions requiring project-owner approval

| # | Decision | Recommendation | Blocks v1 |
|---|---|---|---|
| M1 | File extension and media type | write `.mhd.json`; read `.mhd.json`, `.mhd`, `.json` by content; `application/json` | yes (extension) |
| M2 | Canonical serialization | schema key order; extension keys sorted at every depth; compact with a final newline; UTF-8 without a BOM; only from a validated document | yes |
| M3 | Text rules | reject lone surrogates; `meta.title` and `Track.name` need a non-whitespace character; no NFC | yes |
| M4 | Spelling vs pitch | error on mismatch | yes |
| M5 | `tripletFeel` and `clef` | carry forward until changed; reject repeats; defaults on bar 0 written into MHD | yes |
| M6 | Instrument/staff consistency | errors: percussion staff with strings or transposition, no display flag, tab on a non-stringed non-percussion staff, sounding pitch outside 0–127 | yes |
| M7 | String numbering | string *n* = *n*-th tablature line from the top; reword | no (wording for v1) |
| M8 | Valid but unplayable repeat structure | make it invalid in v1 (or decide its order now) | yes |
| M9 | Engine-defined defaults | brush formula into MHD; keep `velocity` as authored override, playback not honouring it in v1 | yes (brush wording) |
| M10 | Identity on open | keep document and element ids; explicit "save as copy" | yes (reader contract) |
| M11 | Studio export content | the opened document unchanged; session state not written | no |
| M12 | Extensions | keep open; reserve `musichub.*` | reserve: yes |
| M13 | File size | 50 MB uncompressed, like the API | no |
| M14 | Array order | preserved, meaningful only where §3.2 says so | no |
| M15 | Degenerate values | reject `actual === normal` tuplets; keep grace rests | yes if adopted |
| M16 | Confirmations | strict schemas + bump per change, `migrate()` as the loading path, integer versions, chords/styling later, colour tokens, mute+solo allowed | confirm |
| — | Plan | WP1 → WP2 (with the declaration) → WP3, three pull requests | — |

Until these are approved, MHD v1 is **not** stable, no file is written, and production saving stays
unavailable (A24).

## 10. Owner approval and implementation status (2026-12-12)

The owner approved all recommendations M1–M16 on 2026-12-12 with **three modifications** (M5, M6,
M9), recorded in ADR-0002 Amendment 22 (A56). The format hardening (WP1) is implemented on branch
`phase1/mhd-v1-format-hardening`. The writer, reader and Studio work (WP2, WP3) are not started.
MHD v1 is **not** declared stable.

| # | Decision as approved | Status |
|---|---|---|
| M1 | `.mhd.json`; reader recognises `.mhd.json`, `.mhd`, `.json` by content; `application/json` | contract recorded (MUSIC_ENGINE.md §3.4b); planned WP2/WP3 |
| M2 | schema key order, sorted extension keys, compact, final newline, UTF-8 without a BOM, only from a validated document | contract recorded (§3.4b); planned WP2 |
| M3 | reject lone surrogates; non-blank title and track names; no normalisation | **implemented**: invariant 20, `text-not-well-formed`, `text-blank` |
| M4 | spelling must spell its pitch | **implemented**: invariant 18, `spelling-pitch-mismatch` |
| M5 | **modified:** triplet feel and clef stay in effect until changed; **repeating the current value is allowed** | specification (§3.2 *Stateful values*); tests that repeats are valid; no validation change |
| M6 | **modified:** percussion staff without strings or transposition; tab only on stringed or percussion staves; sounding pitch 0–127; **a staff with every display option off is allowed** | **implemented**: invariants 13 and 17, `percussion-staff-stringed`, `percussion-staff-transposed`, `tab-without-strings`, `sounding-pitch-out-of-range` |
| M7 | string *n* = *n*-th tablature line from the top | specification; re-entrant (ukulele) tests |
| M8 | the ending bar that opens the next repeat is invalid | **implemented**: invariant 9, `alternate-ending-opens-repeat`; the timeline's own guard stays |
| M9 | **modified:** `Note.velocity` is authored data, preserved exactly; current playback need not apply it | specification; preservation tests (validation, `migrate`); playback unchanged |
| M10 | opening keeps all ids; "save as copy" gives a new document id | contract recorded (§3.4b); planned WP2/WP3 |
| M11 | Studio export = the opened document unchanged | contract recorded (§3.4b); planned WP3 |
| M12 | extensions open; `musichub.` reserved | **implemented**: `extension-namespace-reserved` (v1 defines no `musichub.` key) |
| M13 | 50 MB uncompressed | contract recorded (README limits, §3.4b); enforced by the planned writer/reader |
| M14 | array order preserved; musical only where specified | specification |
| M15 | reject `actual === normal` tuplets; keep grace rests | **implemented**: invariant 19, `tuplet-degenerate`; grace-rest test |
| M16 | strict schemas, version bump after stability, `migrate()` only, integer versions, chords and styling out of v1, colour tokens, mute + solo | confirmed; unchanged |

Findings closed by WP1: F1 (spelling) by M4. The gaps of §4 for M3, M6, M8 and M15 are closed by the
validator rules above. The JSON Schema is unchanged: every new rule is a cross-field check of
`validateDocument`, and the JSON Schema documents only structure. No `schemaVersion` bump, per A24
(pre-stability).

## 11. WP2: canonical writer and reader (2026-12-12, branch `phase1/mhd-canonical-writer-reader`, not merged)

WP1 (format hardening) is merged (PR #73). WP2 is implemented in `packages/music-model/src/file/`
(MUSIC_ENGINE.md §3.4b): `serializeDocument`, `parseDocument`, the file constants and the content
routing pre-check `isMhdContentCandidate`. MHD v1 is **not** declared stable, and nothing is saved.

| # | Status after WP2 |
|---|---|
| M1 | **reader implemented**: recognition by content (`isMhdContentCandidate`, then `format: "musichub"` in `parseDocument`); name and media type unused; `MHD_FILE_EXTENSION`, `MHD_FILE_EXTENSIONS`, `MHD_MEDIA_TYPE`. Download: WP3 |
| M2 | **implemented**: `serializeDocument` (validated document only; schema key order; extension keys sorted by UTF-16 code units at every depth; compact; one final newline; no BOM) |
| M10 | **reader implemented**: every id kept; "save as copy" comes with saving (not in Phase 1 scope yet) |
| M11 | planned WP3 |
| M13 | **implemented**: 50 000 000 bytes, refused by the writer and by the reader before decoding |
| M16 | `parseDocument` calls `migrate()` and adds no migration logic |

Deviations from the WP2 row of §6, recorded:

- **Fixtures not rewritten.** The Prettier-formatted fixtures stay the authored sources (their README
  and every test reading them are unchanged). Their canonical files are committed next to them in
  `fixtures/v1/canonical/` and checked byte for byte; the content is identical.
- **No stability declaration.** The owner has not declared MHD v1 stable, and this work package does
  not record a declaration (A24).
- **No property-testing library.** None is approved; 120 seeded generated documents (fixtures and
  templates with random extension data, velocities and Unicode text, and random key insertion order)
  stand in for property tests.

Implementation choices within the contract, for the owner's review (ADR-0002 A56): UTF-16 code-unit
key order; `JSON.stringify` string and number forms (−0 written as `0`); 50 MB read as 50 × 10⁶ bytes;
a leading BOM ignored on reading; duplicate member names follow `JSON.parse` (the last wins, not
rejected); JSON-object content routed to the reader. Remaining: WP3 (Studio download and open,
browser tests), the stability declaration, server-side byte limits (API.md gives none).

## 12. WP3: Studio integration (2026-12-13, branch `phase1/studio-mhd-integration`, not merged)

WP2 is merged (PR #74). The third work package integrates the writer and reader into `/studio/local`
(MUSIC_ENGINE.md §3.4b *Studio*; DESIGN_SYSTEM.md §6):

- **Open:** the existing file input and drop zone; content decides (`isMhdContentCandidate` →
  `parseDocument`, else `importScore` exactly as before). `.mhd.json`, `.mhd` and `.json` open when
  their content is MHD; a misleading name or media type changes nothing; arbitrary JSON is refused
  ("This file is not a MusicHub document.") and never imported. Every id, extension and authored
  velocity is kept; the document takes the ordinary Studio load path.
- **Refusals:** the reader's messages in the existing danger Alert (a newer schema version names both
  versions; above 50 MB names the limit and is refused before the file is read). A file of any
  format that cannot be opened never replaces an open score ("The open score was not changed.").
- **Download MusicHub file:** the open document, canonical, its ids kept (M11), `<title>.mhd.json`;
  byte-identical to the committed canonical golden for a fixture (Playwright).
- **Save as copy:** `copyDocumentWithNewId` (new in `music-model`) → a new UUIDv7 document id, element
  ids, extensions and values kept; downloaded as `<title> (copy).mhd.json`; the open document keeps
  its id and state.
- **Session state** (track view, mixer, speed, loop, layout, zoom, position) is not written.

| # | Status after WP3 |
|---|---|
| M1 | **implemented**: reader recognition (WP2) and Studio open by content and `.mhd.json` download (`application/json`) |
| M10 | **implemented**: ids kept on open; "save as copy" (`copyDocumentWithNewId`, Studio download) gives a new document id |
| M11 | **implemented**: the Studio download writes the open document unchanged; session state not written |
| M13 | **implemented**: writer and reader (WP2); Studio refuses an oversized MusicHub file before reading it |

Deviations and limits, recorded:

- **No editing exists** (Phase 3), so "export reflects edits" cannot be tested; the download reads
  the open document at click time.
- **No `accept` filter** was added: DESIGN_SYSTEM.md §6 keeps the file input unfiltered (content
  decides), so every extension is already offered.
- **Failed opens keep the open score for every format** (owner decision 2026-12-13): a broken Guitar
  Pro, MusicXML or other file no longer ends an open score (before, an importer refusal did); the
  test asserting the old behaviour now asserts the new one.
- **Transactional replacement** (owner decision 2026-12-15): when the player's load of a valid new
  document fails, Studio loads the previous document again and re-applies its session (track order
  and visibility, mixer, speed, loop, position; layout and zoom are kept by the player). The one
  alphaTab instance cannot stage a second score; a failed load leaves the controller reusable, so a
  reload is reliable (engine test *rollback*). The browser test simulates the failure through an
  inert test seam; a real render or player failure was not produced. A restored score is stopped at
  its position.
- Duplicate JSON member names still follow `JSON.parse` (last wins), kept for the final format review.
- Remaining before the MHD export deliverable is complete: the owner's MHD v1 stability declaration
  (A24), CI on the branch, and checks in Google Chrome, Firefox release and Safari (Playwright's
  Chromium, Firefox and WebKit only so far).

## 13. Follow-up: MHD v1 stability readiness (2026-12-16)

The decision package for the MHD v1 stability declaration is `docs/audits/2026-12-16-mhd-v1-stability-readiness.md` (baseline `d8e9899`). It verifies
the implemented contract item by item, compares the duplicate-member policies with a JS/PHP probe
and a rejection prototype, pins the size limit as 50 000 000 bytes (not 50 MiB) in the
documentation, and adds two open questions (extension integers outside ±(2^53 − 1); a maximum
nesting depth). It carries the remaining M-decisions' implementation choices (A56) forward as S-1 to S-4. The findings above are unchanged; MHD v1
is not declared stable.
