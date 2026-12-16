# @musichub/music-model — MHD v1

The MusicHub Document (MHD) is the only persisted music format (ADR-0002). This package holds its Zod schemas, TypeScript types, ids, validation and JSON Schema. The full specification is MUSIC_ENGINE.md §3; this file covers how the package implements it. Pure TypeScript: no DOM, React or alphaTab.

## Structure

```
MhdDocument  format 'musichub', schemaVersion 1, id (UUIDv7), meta, masterBars[1..5000], tracks[1..64], extensions?
├─ MasterBar   bar data shared by all tracks: time/key signature, tempo changes, repeats, endings, section, direction, fermatas
└─ Track       name, color (track.1…track.12), instrument, mixer, staves[1..], slurs?
   └─ Staff    display, stringed? (tuning, capo, fretCount), transpositionPitch?, hand?, bars[one per master bar]
      └─ Bar   clef?, ottava?, sustainPedal?, voices[1..4]
         └─ Voice → Beat (duration, rest, notes, grace, dynamic, effects, text, lyrics) → Note
```

- A chord is several notes in one beat. Chord diagrams (`chordId`, `Track.chords`) are not part of v1.
- A note has exactly one pitch authority: `string` + `fret` on stringed staves (pitch is derived from tuning and capo), `pitch` (MIDI 0–127) otherwise.
- `rest: true` ⇔ `notes` is empty. A beat that is not a rest has at least one note.
- Optional flags (`repeatStart`, `isAnacrusis`, `tiedFromPrevious`, note and beat effect flags) are `true` or absent; `false` is rejected so every state has one spelling. Required booleans (`rest`, `percussion`, `mute`, `solo`, `display.*`) keep `true`/`false`.
- Keyboard tracks are `piano` and `synth` (`KEYBOARD_FAMILIES`): only they may use `hand` and the sustain pedal, with one or two staves.
- **Stateful values (owner decision M5):** `MasterBar.timeSignature`, `keySignature` and `tripletFeel`, and `Bar.clef` (per staff), stay in effect from their bar until a later bar changes them; absent means "unchanged". On bar 0, an absent `tripletFeel` means `none` and an absent clef means the instrument's default clef (MUSIC_ENGINE.md §4.1b adapter rule). Repeating the current time or key signature is an error (invariant 8); repeating the current triplet feel or clef is **allowed**. `Bar.ottava` is per bar and never carried.
- **String numbering (M7):** string *n* is the *n*-th tablature line from the top, i.e. `stringed.tuning[n − 1]`. The tuning is listed in that order and need not be ordered by pitch (re-entrant tunings such as ukulele A4 E4 C4 G4 are valid).
- **`Note.velocity` (M9):** authored velocity 1–127, stored and preserved exactly by validation, migration and (planned) serialization. Absent means "from the dynamic". Current playback (alphaTab 1.9.0) does not apply it: the Render Score, NoteEvents and the MIDI export report it as `playback-ignored`.
- **Array order (M14):** every array keeps the order it was written in. Order has musical meaning only where the specification says so: master bars, tracks, staves, bars, voices (voice 0 is the primary voice) and beats are in order; notes of a beat and slurs of a track have no musical order.

### Tenuto, slurs, transposition and dynamics (ADR-0002 A20–A23)

- **Tenuto:** `Note.effects.tenuto` is a flag of its own, independent of `accent` and `staccato`.
- **Slurs:** `Track.slurs` is a list of `{ id, from, to }` with note ids. A slur goes from a note to a strictly later note of the same track (any staff, voice or bar); overlapping, nested and chained slurs and several slurs per note are valid (invariant 16). Slurs have no playback meaning; ties and hammer-ons are separate.
- **Transposing staves:** `MasterBar.keySignature` is the concert key; `Note.pitch` and `Note.spelling` are sounding; `Staff.transpositionPitch` follows sounding = written + transpositionPitch. `writtenKeySignature`, `writtenKeyAt`, `writtenSpelling` and `writtenPitch` derive the written notation (fewest accidentals; at a ±6 tie the concert key's sign, sharps for C; spellings shifted by the same fifths step as the key). They never change the document.
- **Dynamics:** before the first mark of a voice the dynamic is `f` (`DEFAULT_DYNAMIC`); a mark carries in score order for the same voice number on the same staff, across bars and through bars where the voice is absent. `effectiveDynamics(staff)` returns the dynamic of every beat.

```json
"slurs": [{ "id": "NS0000000081", "from": "NS0000000004", "to": "NS0000000008" }]
```

### Ottava and fermatas

- **`Bar.ottava`** (`15ma`, `8va`, `8vb`, `15mb`) is an octave line over every beat of every voice of this bar on this staff. It applies to this bar only and is never carried into the next bar (absent = no line); consecutive bars with the same value may be drawn as one line, which is a rendering choice. It is display only: `Note.pitch`, and the pitch derived from string and fret, is always the sounding pitch and is never rewritten; only the written position moves (−12, −24, +12, +24 semitones). It is not a clef ottava: MHD has no clef ottava, a written-octave instrument uses `Staff.transpositionPitch`. On a percussion staff or a staff without standard notation the line cannot be shown (warning `ottava-not-displayed`).
- **`MasterBar.fermatas`** is a list of `{ position, type? }` with at least one entry. A fermata belongs to the master bar and applies to every track and staff at its position. `type` is `short` or `long`; absent means a standard fermata. Positions strictly increase. A fermata is notation: how long playback holds it is decided by the timeline / playback engine and is not stored in MHD.

```json
"fermatas": [{ "position": [1, 4], "type": "short" }, { "position": [3, 4] }]
```

### Left-hand fingering (ADR-0002 A49)

`Note.effects.fingering.left` is the finger of the fretting (left) hand. The values are MusicHub's own:

| Value | Meaning |
|---|---|
| 0 | open string / no left-hand finger |
| 1 | index |
| 2 | middle |
| 3 | ring |
| 4 | little |
| 5 | thumb |

Absent means no left-hand fingering; it is never read as 0. Other values (outside 0–5, fractions) are schema errors. `fingering.right` is the picking hand (`p`, `i`, `m`, `a`, `c`) and independent of the left hand. Engines number fingers differently (alphaTab counts from the thumb and has a separate "no finger" value); the mapping lives in `music-engine` (MUSIC_ENGINE.md §4.1a, §4.1b), never here. Fingering is notation only and has no playback meaning.

### Percussion

`pitch` is always the General MIDI percussion key and is required; it selects the instrument and sound. `drumTechnique` is optional (`DRUM_TECHNIQUES`) and adds only what GM has no key for. Each technique is allowed for these GM keys:

| Technique | GM keys |
|---|---|
| `halfOpen` | 42, 46 (hi-hat) |
| `rimshot` | 38, 40 (snare) |
| `edge` | 51, 59 (ride 1, ride 2) |
| `choke` | 49, 52, 55, 57 (crash 1, china, splash, crash 2) |

No technique means the plain GM sound: 42 is a closed hi-hat, 46 an open hi-hat, 44 a pedal hi-hat, 37 a side stick, 53 a ride bell. Examples: 42 + `halfOpen` = half-open hi-hat, 38 + `rimshot`, 51 + `edge`, 55 + `choke` = splash choke, 52 + `choke` = china choke. A `drums` track must have `percussion: true`; other families may also be percussion tracks. Mapping to and from alphaTab lives in `music-engine` (MUSIC_ENGINE.md §4.2), never here.

## Time

- `PPQ = 960`. Durations are rhythmic values `{ value, dots, tuplet? }`; ticks and milliseconds are always derived, never stored. The brush duration reuses the same `Duration` (absent = engine default) and may not be longer than its beat.
- Positions inside a bar (tempo changes, pedal, fermatas) are reduced fractions `[numerator, denominator]` in `[0, 1)` of the nominal bar length of the time signature. Zero is `[0, 1]`; `[2, 4]` is rejected because `[1, 2]` is the only spelling. In a pickup bar the same nominal length applies, so only positions inside the actual pickup content can meet a beat.
- Bend and whammy points: `offset` is 0–60 sixtieths of the note duration, `value` is in quarter tones.
- Tempo is in quarter notes per minute, 20–400. Bar 0 defines time signature, key signature and a tempo at `[0, 1]`; later bars store only changes. Playback speed is a session setting, not document data.
- Repeats, endings and directions are stored as written. The expanded playback order is derived (timeline, Phase 1).

## Stored vs derived

Stored: structure, notes, rhythmic values, mixer, metadata, `extensions`. Never stored: ticks, milliseconds, sounding pitch of stringed notes, playback order, `NoteEvent`s, `DerivedMeta`, alphaTab objects and ids.

## Shared runtime contracts

`PlaybackClock`, `PlaybackClockReading`, `PlaybackClockState` and `Unsubscribe` (`src/contracts/playback-clock.ts`; MUSIC_ENGINE.md §3.6, §5.1) are interfaces only, with no alphaTab, DOM or audio types. `now()` returns `{ ms, tick, playing, speed, state }`: `ms` is score time (audio position × speed), `tick` the player's tick position tracked separately, `state` one of `stopped`, `waiting` (playing, no audio position yet: the reading holds), `playing`, `paused`, and `playing` is true while waiting or playing. `onSeek` reports explicit seeks and snapped corrections with the new `ms`. The implementation is internal to `@musichub/music-engine`.

## DerivedMeta: `deriveMeta()`

`deriveMeta(doc)` (`src/derive/derived-meta.ts`; API.md §5, ADR-0002 A35) derives the search and list metadata the client sends when saving (Phase 4). It is never stored in the document. A valid document gives `{ ok: true, meta }`, an invalid one `{ ok: false, issues }`. `meta` is the complete DerivedMeta; `summary.durationMs` is the timeline's duration (below). Bar 0 gives `tempo`, `timeSignature` (`"3/4"`) and `keySignature` (the concert key, `"D major"`, `"Bb minor"`); each track gives its 0-based `position`, name, MHD family, program, `hasTab`/`hasNotation` (any staff) and `stringCount`/`tuning` of its first stringed staff (`"E2 A2 D3 G3 B3 E4"`, lowest string first). `noteName` and `keySignatureName` are the formatting helpers.

## Timeline: `buildTimeline()`

`buildTimeline(doc)` (`src/timeline/`, MUSIC_ENGINE.md §3.5, ADR-0002 A33–A41) derives the MHD playback order (`playbackOrder`), written bar ticks, played bars, the tempo map and `durationMs`, never stored. Written coordinates (`written.barStartTicks`) and played score ticks (`played[].startTick`, the first played bar at 0) are separate; milliseconds count from the audio-time origin at score tick `-leadInTicks` (alphaTab's MIDI lead-in for a before-beat grace at the very start), so `tickToMs(t, 0)` is the lead-in's length and `durationMs` includes it. A grace's playback length comes from the size of its grace group (one 120 ticks, two 60 each, three or more 30 each), as in alphaTab 1.9.0, never from its written value (MUSIC_ENGINE.md §3.5 *Grace notes*). The score ends at the end of its last played bar; a tempo change at or after it (a position past the real length of a pickup played last) is not in the tempo map (§3.5 *End of the score*). An ending bar that opens the next repeat has no defined order; since owner decision M8 it is invalid (`alternate-ending-opens-repeat`), so a valid document always has a timeline. The timeline keeps its own check (`timeline-unsupported`) as a guard. `endingGroups` is the invariant 9 grouping the validator uses.

## NoteEvent contract

`NoteEvent`, `Hand` and `resolveHand` (`src/contracts/note-event.ts`; MUSIC_ENGINE.md §3.5, ADR-0002 A42–A43) define a played note-on: identity `noteId + playIndex + subIndex`, ticks on the timeline's played axis, milliseconds from its audio-time origin, alphaTab's velocity, the MHD GM key for percussion. `resolveHand` is the hand rule (`Note.hand`, `Staff.hand`, the two-staff keyboard default, else `null`). The events themselves are built by `@musichub/music-engine` (`buildNoteEvents`), because they follow alphaTab's MIDI generation.

## Ids

- **Document id:** lowercase UUIDv7 (`DocumentIdSchema`), the composition id once synced (DATABASE.md §1, Laravel `Str::uuid7()`), client-generated before: `generateDocumentId()` returns a lowercase UUIDv7 from `Date.now` and `crypto.getRandomValues` (RFC 9562; 48-bit millisecond time, 74 random bits); ids of one generator are strictly increasing (within one millisecond, or when the clock goes back, the random bits are incremented). `createDocumentIdGenerator({ now, randomBytes })` injects the time and random sources (tests, other platforms).
- **Element ids:** `generateId()` returns 12 base62 characters from `crypto.getRandomValues` (rejection sampling, no modulo bias, no `Math.random`). They are unique within a document, never derived from positions and unchanged by edits or moves; import, copy and paste create new ones. Where Web Crypto is missing (React Native without a polyfill), `generateId()` throws a clear error; `createIdGenerator(source)` builds a generator over a platform source. `isMhdId()` checks the format.

## Extensions

`extensions` is the only open part of a document: keys `vendor.name` (e.g. `alphatab.unmapped`), JSON values. Every other object is strict: an unknown key is an error, nothing is stripped. Clients preserve extensions verbatim; parsing keeps own `"__proto__"` keys at any depth as ordinary data keys and returns an independent copy (ADR-0002 A25). The `musichub.` namespace is reserved for MusicHub (owner decision M12); v1 defines no key in it, so any `musichub.*` key is an error (`extension-namespace-reserved`). Strings inside extensions must be well-formed Unicode like every other string (invariant 20).

## Validation

```ts
import { validateDocument } from '@musichub/music-model';

const { valid, issues, document } = validateDocument(json);
// issues: { code, path, message, severity: 'error' | 'warning' }[]
```

1. A document with a newer `schemaVersion` returns only `unsupported-schema-version` (update hint).
2. The Zod schema checks structure; its issues are reported as `schema.<zod code>`. Cross-field checks run only when the structure is valid.
3. Cross-field invariants (`ISSUE_CODES`):

| # | Invariant | Codes |
|---|---|---|
| 1 | Element ids, slur ids included, are unique in the document | `duplicate-id` |
| 2 | Every staff has one bar per master bar | `bar-count-mismatch` |
| 3 | Voices may be incomplete (warning), never overfull. Grace beats take no time; empty secondary voices and a pickup bar 0 are not incomplete | `voice-overfull`, `voice-incomplete` |
| 4 | Stringed notes: string ∈ [1, strings], fret ∈ [0, fretCount], one note per string per beat; capo ≤ fretCount; one pitch authority | `string-out-of-range`, `fret-out-of-range`, `duplicate-string-in-beat`, `capo-out-of-range`, `note-pitch-missing`, `note-pitch-conflict` |
| 5 | Rest ⇔ no notes | `rest-with-notes`, `beat-without-notes` |
| 6 | A tie needs the same pitch in the previous beat of the same voice (also across the bar line) | `tie-without-origin` |
| 7 | Repeats are not nested; a repeat end without a start is allowed; jump targets exist (`dalSegno*` → segno, `*AlCoda` → to coda + coda, `toCoda` → coda, `*AlFine` → fine) | `repeat-start-nested`, `direction-target-missing` |
| 8 | Bar 0 defines time signature, key signature and tempo at `[0, 1]`; repeating the current time or key signature later is an error (tempo is not checked); pickup only on bar 0 | `first-bar-*-missing`, `redundant-time-signature`, `redundant-key-signature`, `anacrusis-not-first-bar` |
| 9 | Alternate endings belong to the repeat closed in their group; a bar that opens the next repeat ends the group; numbers are unique in the group and ≤ its count. A bar with alternate endings that opens the next repeat without closing one (`\|2. C \|: …`) is invalid: its playback order is undefined (owner decision M8) | `alternate-ending-*`, `alternate-ending-opens-repeat` |
| 10 | Hands and sustain pedal only on keyboard tracks (`piano`, `synth`); a keyboard track has 1–2 staves | `keyboard-only-hand`, `keyboard-only-pedal`, `keyboard-staff-count` |
| 11 | Tempo, pedal and fermata positions strictly increase; pedal alternates down/up (a pedal may stay down to the end) | `positions-not-increasing`, `pedal-sequence-invalid` |
| 12 | Ties on stringed staves keep string and fret | `tie-string-fret-mismatch` |
| 13 | Percussion notes have no string or fret; `drumTechnique` only on percussion tracks, with a GM key allowed for it. A percussion staff has no `stringed` and no `transpositionPitch`; `display.tab` needs a stringed or percussion staff (drum tab). A staff with every display option off is valid (M6) | `percussion-note-with-string`, `drum-technique-*`, `percussion-staff-stringed`, `percussion-staff-transposed`, `tab-without-strings` |
| 14 | Every pass before the last of a repeat reaches a played repeat end of its ending group: for each pass 1…count − 1, at least one repeat-end bar of the group has no alternate endings or lists that pass (several repeat ends per group allowed; ADR-0002 A11, A19). Checks pass coverage only, not the playback order | `repeat-pass-without-repeat-end` |
| 15 | At most one `segno` and one `coda` direction per document (`segnoSegno` and `doubleCoda` are not counted; ADR-0002 A14) | `navigation-marker-duplicate` |
| 16 | Slurs: both endpoints are notes of the slur's track; `to` is strictly after `from` in score order (bar, onset, grace before main beat, grace runs by position; a trailing grace beat at the voice end); no two slurs with the same endpoints (ADR-0002 A21) | `slur-endpoint-missing`, `slur-endpoint-other-track`, `slur-order-invalid`, `slur-duplicate` |
| 17 | The pitch a fretted note sounds (open string + capo + fret), and its trill's pitch (open string + capo + trill fret), are MIDI 0–127 (M6). Harmonics are not checked: MHD defines no node table | `sounding-pitch-out-of-range` |
| 18 | `spelling` spells the note's pitch: its pitch class (step + alter) equals that of `pitch` (also a percussion GM key) or of the pitch derived from string, fret, tuning and capo (M4) | `spelling-pitch-mismatch` |
| 19 | A tuplet with `actual === normal` is not a tuplet and is invalid, also in a brush duration (M15). Grace rests are valid | `tuplet-degenerate` |
| 20 | Every string, extension keys and values included, is well-formed Unicode (no lone UTF-16 surrogate); `meta.title` and every track name contain a non-whitespace character. No Unicode normalisation (M3) | `text-not-well-formed`, `text-blank` |
| — | A `drums` track has `percussion: true`; a brush is not longer than its beat; no `musichub.*` extension key (M12) | `drums-not-percussion`, `brush-longer-than-beat`, `extension-namespace-reserved` |
| — | Warning: no non-grace beat (rests count) of any voice, staff or track starts at a fermata position | `fermata-not-on-beat` |
| — | Warning: an ottava on a percussion staff or a staff without standard notation is not shown | `ottava-not-displayed` |

`validateDocument` is pure: it does not mutate the input, generate ids, normalise data or touch `extensions`.

## Limits

MHD sanity limits, independent of any engine (engine limits are handled by the adapter in `music-engine`):

| Field | Limit |
|---|---|
| Tracks / master bars | 1–64 / 1–5000 (shared with the API) |
| Time signature | numerator 1–32, denominator 1, 2, 4, 8, 16, 32 |
| Tempo | 20–400 bpm (quarter notes) |
| Repeat count / ending number | 2–99 / 1–99 |
| Strings / fret / capo | 4–10 strings, fret 0–36, fretCount 1–36, capo ≤ fretCount |
| Duration | value 1–128, dots 0–2, tuplet actual 2–15, normal 1–15 |
| Bend / whammy | offset 0–60, value ±24 quarter tones |
| Transposition | ±48 semitones |
| MIDI | program 0–127, bank 0–16383, pitch 0–127, velocity 1–127 |
| Text | title 1–200; other meta fields 1–200; notes 1–10 000 (UTF-16 code units, as JavaScript counts them) |
| Serialized document | at most 50 MB uncompressed JSON (owner decision M13; the API limit, API.md): `MHD_MAX_FILE_BYTES` = 50 000 000 bytes of UTF-8 (decimal megabytes; not 50 MiB = 52 428 800 bytes). Enforced by `serializeDocument` and `parseDocument` (before decoding), not by `validateDocument`; no limit on beats or notes |

## Files: canonical writer and reader

`serializeDocument(doc)` and `parseDocument(textOrBytes)` (`src/file/`) implement the MHD file contract of owner decisions M1, M2, M10, M13 and M16 (MUSIC_ENGINE.md §3.4b). Pure: strings and `Uint8Array` in memory, no I/O, file name or media type.

- **Writer:** `validateDocument` (an error refuses with `invalid-document` and the issues) → the validated document as canonical text: MHD keys in schema order, `extensions` keys sorted by UTF-16 code units at every depth, arrays in order, compact JSON, one final `\n`, no BOM; over 50 MB refuses (`too-large`). Result `{ ok: true, text, byteLength, issues }` (warnings) or `{ ok: false, error: { code, message, issues?, byteLength? } }`.
- **Reader:** size (before decoding) → strict UTF-8 (one leading BOM ignored) → `empty-file` / `JSON.parse` → `migrate()`, the only loading path. Errors: `too-large`, `empty-file`, `invalid-encoding`, `invalid-json`, `read-failed` and `migrate`'s codes (`not-an-mhd-document`, `invalid-schema-version`, `unsupported-schema-version`, `migration-failed`, `invalid-document`). Ids, extensions and velocity are kept (M10); nothing is normalised or repaired.
- **File rules (owner decisions S-1, S-5, S-6, ADR-0002 A57):** a duplicate member name anywhere refuses the file (`duplicate-member`, found by `scanStructure` before `JSON.parse`); nesting deeper than `MHD_MAX_NESTING_DEPTH` = 512 (as PHP's `json_decode` counts it: at most 511 arrays and objects inside each other) refuses it (`too-deep`; `nesting-too-deep` from `validateDocument`); an extension integer outside ±(2^53 − 1) is a validation error (`extension-number-unsafe`).
- **Recognition:** by content, never by name or type. `isMhdContentCandidate(content)` (a JSON object after an optional BOM and whitespace) routes a file to `parseDocument`; everything else goes to the foreign-format importer. `MHD_FILE_EXTENSION` (`.mhd.json`, written), `MHD_FILE_EXTENSIONS` (`.mhd.json`, `.mhd`, `.json`, read), `MHD_MEDIA_TYPE` (`application/json`), `hasMhdFileExtension(name)` for picker filters.
- **Save as copy:** `copyDocumentWithNewId(doc, id?)` (M10) gives the document a new document id (default `generateDocumentId()`), keeps every element id, extension and authored value, never mutates the input and shares no object with it; it refuses an invalid id, the original's id and an invalid document.
- **Guarantees:** `parseDocument(serializeDocument(doc).text)` deep-equals the validated document; `serializeDocument` of a read canonical file gives the same bytes; any key insertion order gives the same text. Tests: `src/file/*.test.ts` (UTF-8 codec, writer, reader, round trips of the fixtures, all templates and 120 seeded generated documents with extensions, velocities and Unicode text, one check per owner decision); canonical goldens in `fixtures/v1/canonical/`.

`/studio/local` opens and downloads MusicHub files with these functions (MUSIC_ENGINE.md §3.4b *Studio*); nothing is saved, and MHD v1 is not declared stable (A24).

## JSON Schema

`createMhdJsonSchema()` generates a draft 2020-12 schema with Zod's built-in `z.toJSONSchema`. The committed copy `json-schema/mhd-v1.schema.json` is checked by a test (`toMatchFileSnapshot`); run `pnpm --filter @musichub/music-model test -u` after an intended schema change.

It contains structure, types, enums (including `drumTechnique`), ranges, required keys, `const: true` for optional flags, the UUIDv7 pattern for the document id and strict objects. It cannot express Zod refinements or cross-field rules, so it **accepts** documents that `validateDocument` rejects: non-reduced or ≥ 1 positions (`[2, 4]`, `[1, 1]`) and every rule in the table above. Use it as an envelope check for non-TS consumers; the authority is `validateDocument`. The tests assert strictness, references, key properties and determinism; they do not validate the schema against the JSON Schema meta-schema (that needs a validator library, not approved yet).

## Fixtures

Canonical MHD v1 fixtures live in `fixtures/v1/` (details: `fixtures/v1/README.md`):

- `guitar-basic.mhd.json`: stringed model, tablature and guitar techniques.
- `piano-grand-staff.mhd.json`: grand staff with hands and the sustain pedal.
- `band-repeats.mhd.json`: four tracks, pickup, repeat with two endings, D.S. al Coda, drum techniques.
- `notation-semantics.mhd.json`: B♭ clarinet (transposing, concert keys F → D major) and piano grand staff with tenuto, overlapping, nested, chained, cross-voice and cross-staff slurs and per-voice dynamics.

Their canonical files, written by `serializeDocument`, are committed byte for byte in `fixtures/v1/canonical/` (checked by `src/file/round-trip.test.ts`). Each fixture has a `<name>.expected.json` sidecar with its validation result and structural counts (no playback data). `src/fixtures.test.ts` imports both as JSON modules, requires zero validation issues, compares the counts and runs negative mutations on in-memory copies. Run them with `pnpm --filter @musichub/music-model test`.

## Templates

`COMPOSITION_TEMPLATES` (16 deeply frozen templates in 5 categories, `TEMPLATE_CATEGORIES`), `getTemplate(id)` and `createDocumentFromTemplate(id, options)` give a new, validated document for "New composition": the template's tracks, instruments, staves and tunings, the bar-0 time signature, key and tempo, and every bar filled with rests; no notes. Options: title, tempo, time signature, key signature, bar count, and injectable `documentId` and `generateId`. The result is `{ ok: true, document, template, issues }` or `{ ok: false, error }` (`unknown-template`, `invalid-option` with the option, `invalid-document`); it never throws for bad options. Nothing is shared between documents or with the catalog. Catalog, defaults and limits: MUSIC_ENGINE.md §3.4a. Tests: `src/templates/templates.test.ts`.

## Versioning

`schemaVersion` is an integer. Every change to the schema structure increments it, including a new optional field or enum value: the schemas are strict, so older clients would otherwise reject new documents with a schema error instead of the update prompt (MUSIC_ENGINE.md §3.4). Until the first public release of MHD v1, while no saved documents exist, v1 may still change without a bump. Each version bump adds a migration (`migrations/vN_to_vN+1`, not implemented in v1). Golden fixtures per version live in `fixtures/v<N>/`.

Stability boundary (ADR-0002 A24): repository fixtures and tests are not saved documents. The first user-accessible external `.mhd.json`, IndexedDB draft or server revision marks the boundary; production user saving stays unavailable until the owner declares MHD v1 stable (not declared yet). After that declaration, structural and semantic breaking changes both need a `schemaVersion` bump and a migration.

### Loading documents: `migrate()`

Load every document through `migrate()` (ADR-0002 A25). It never throws for JSON-compatible input and never changes it:

```ts
import { migrate } from '@musichub/music-model';

const result = migrate(JSON.parse(text));
if (result.ok) {
  open(result.document); // current schema version, validated; result.issues holds warnings
} else if (result.error.code === 'unsupported-schema-version') {
  promptToUpdate(); // the document is newer than this MusicHub version
} else {
  showError(result.error.message); // user-safe text
}
```

Error codes: `not-an-mhd-document`, `invalid-schema-version`, `unsupported-schema-version`, `invalid-document` (with the validator's `issues`) and `migration-failed`. A current-version document runs no step and comes back as a deep-equal copy. Future steps are pure functions in `src/migrations/vN_to_vN+1.ts`, registered by source version in `src/migrations/registry.ts`; MHD v1 has none.
