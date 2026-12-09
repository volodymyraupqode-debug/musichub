# MIDI export fixtures

Standard MIDI Files written by the production `exportMidi` (MUSIC_ENGINE.md §4.5; ADR-0002 Amendment 21, A50–A55, approved 2026-12-09). Own work, generated from MusicHub's own test documents and the committed MHD and MusicXML fixtures; no third-party file.

Per fixture: `<name>.mid` (the file), `<name>.json` (the export's diagnostics and validation issues) and `<name>.expected.json` (the intended events, from the export projection, for the independent reader check). `src/export/midi-fixtures.test.ts` checks that a fresh export equals every file byte for byte.

## Regenerate

```bash
cd packages/music-engine
UPDATE_GOLDEN=1 pnpm vitest run src/export/midi-fixtures.test.ts
pnpm exec prettier --write fixtures/export/midi
```

Review the diff before committing. A changed `.mid` file without a deliberate change of the exporter, NoteEvents, the timeline or alphaTab is a regression.

## Inventory

| Fixture | Source | Checks |
|---|---|---|
| `midi-guitar.mid` | `midiGuitarDocument` | the smallest file: one guitar, 4/4, 120 bpm |
| `midi-features.mid` | `midiFeatureDocument` | pickup (1/4), tempo change mid-bar, 3/4 and 6/8, a minor key, a repeat (played order 0 1 2 1 2 3), two-staff piano with pedal (CC 64), a `Note.velocity` (reported, not written: the playback velocity is), tie, a key struck again, dynamics *p* and *ff*, guitar with capo 2 and octave transposition, natural harmonic, dead note, drums on channel 10, copyright, a muted track |
| `many-tracks-17.mid` | `midiManyTracksDocument(17, [0, 1])` | drums and 17 synths: 15 melodic channels, the 16th and 17th tracks share channels with tracks of the same program |
| `export-band.mid` | `bandDocument` (GP7 export synthetic) | a realistic arrangement: two-staff guitar, bass, drums, piano |
| `mhd-guitar-basic.mid` | music-model `guitar-basic` | guitar techniques; bends, slides and vibrato reported as not written |
| `mhd-band-repeats.mid` | music-model `band-repeats` | guitar, bass, drums, keyboard with repeats, endings and a pickup |
| `mhd-piano-grand-staff.mid` | music-model `piano-grand-staff` | two-staff piano, tempo change |
| `mhd-notation-semantics.mid` | music-model `notation-semantics` | key change, multiple voices |
| `synthetic-transposing.mid` | Render Score `transposing` | transposing instruments at sounding pitch, key change |
| `synthetic-dynamics.mid` | Render Score `dynamics` | velocities from dynamics |
| `synthetic-percussion.mid` | Render Score `percussion` | drum keys and techniques, custom keys |
| `synthetic-finished.mid` | Render Score `finished` | leading before-beat grace (lead-in, first bar 33/32), grace groups; bends, whammy and slides reported |
| `musicxml-mx03-ties-tuplets.mid` | `fixtures/import` mx03 | ties and tuplets |
| `musicxml-mx10-grace-notes.mid` | `fixtures/import` mx10 | grace notes, leading grace |
| `invalid-document.json` | an incomplete document | failure: `invalid-document`, no file |
| `channel-exhaustion.json` | `midiManyTracksDocument(17, [0 … 16])` | failure: 17 melodic tracks of 17 programs, the 16th and 17th have no compatible channel (`limit-exceeded`), no file |

## Independent reader check: Apple AudioToolbox (2026-12-09)

**Reader.** `MusicSequenceFileLoad` of Apple's AudioToolbox framework (macOS 26.7.3, Swift 6.3.3), the operating system's own Standard MIDI File parser. MusicHub's code is not involved in reading. Nothing is installed; the check runs locally and is not part of CI.

**Procedure** (from `packages/music-engine/fixtures/export/midi`; outputs go to a scratch directory outside the repository):

```bash
swiftc -O check/audiotoolbox-dump.swift -o /tmp/atdump
for f in *.mid; do
  n=${f%.mid}
  /tmp/atdump "$PWD/$f" > "/tmp/$n.audiotoolbox.json"
  python3 -I check/compare.py "$n.expected.json" "/tmp/$n.audiotoolbox.json"
done
```

`check/audiotoolbox-dump.swift` prints what AudioToolbox read (resolution, tempo track, every track's meta events, controllers, program changes and notes with start, length and velocity, in ticks). `check/compare.py` compares it with `<name>.expected.json`: resolution, track count, every track's End of Track position (AudioToolbox's track length), tempo (within 10⁻⁶), time and key signatures, track names, copyright, every controller and program change, and every note (start, channel, key, velocity, length), and fails on any unexpected event.

**Result.** All 14 files load and agree with their intended events, End of Track positions included (`ok` for each). Negative controls: a changed velocity, a changed tempo and a changed End of Track in the expected events are reported as differences; a truncated file and a file with a wrong track-chunk length fail to load (`MusicSequenceFileLoad` error −10871), a file with a wrong header fails with −10870.

## Independent reader check: MuseScore 4.7.8 (2026-12-09)

**Procedure.** `mscore -o <name>.mscx <name>.mid` (MuseScore 4.7.8, revision `f40e076`, the Homebrew cask of the official build), then the `.mscx` read for parts, staves, measures, time signatures, tempos and notes.

**Result.** All 14 files open with exit code 0 and nothing in the log, each with the expected number of parts (`many-tracks-17`: 18) and measures (played order: `midi-features` 6, `mhd-band-repeats` 11). MuseScore reads every track as a part with its name and program, the tempos (120, 90, 150 in `midi-features`; 72 and 90 in `mhd-piano-grand-staff`) and the time signatures, and lays out the bars as the score has them: in `midi-features` 1/4, 4/4, 3/4, 4/4, 3/4, 6/8; in `mhd-band-repeats` the pickup as a real pickup measure of a 4/4 bar; in `synthetic-finished` 33/32 then 4/4.

**MuseScore's reading, not the file:** it ignores the key-signature events and infers a key from the notes (`export-band`: D major for a C major score; AudioToolbox reads the file's C major); it quantises note values for display (e.g. the 33/32 first bar of `synthetic-finished` shown as 32nds); it splits notes across bar lines into ties and splits a two-staff piano by pitch.

**Found and fixed during the check:** before the first-bar rule (ADR-0002 A51), a pickup was written under the nominal 4/4, and MuseScore laid every later bar line and time-signature change a quarter note early. The export now writes the first bar's own length.

## Manual check (owner; any MIDI application)

Open each `.mid` file and record the application, its version, the operating system and the result per line.

1. Every file opens without an error.
2. `midi-features.mid`: three instrument tracks named Piano, Guitar, Drums; tempo 120, 90 from the middle of bar 2, 150 in the last bar; bars 1/4, 4/4, 3/4, 4/4, 3/4, 6/8; the piano's pedal holds bar 2; the drums play on channel 10; the copyright text is shown where the application shows it.
3. `many-tracks-17.mid`: 18 instrument tracks; Synth 16 and Synth 17 play with the sound of Synth 2 and Synth 1.
4. `export-band.mid`, `mhd-band-repeats.mid`: every instrument sounds with its General MIDI sound; the repeats are played out.
5. `synthetic-finished.mid`, `musicxml-mx10-grace-notes.mid`: the leading grace sounds before the first beat; later bars start where the score's bars start.
6. Playback of each file: nothing hangs (no stuck notes), the tempo changes are audible.

Report the results to the repository owner; ROADMAP.md records the outcome. No application has been checked by this repository's automated tests or by the procedure above other than AudioToolbox and MuseScore.
