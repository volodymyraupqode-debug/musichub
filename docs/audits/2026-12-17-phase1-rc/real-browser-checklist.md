# Phase 1 RC — real-browser checklist (G1–G3)

Part of the Phase 1 release-candidate validation package
(`docs/audits/2026-12-17-phase1-release-candidate-validation.md`). **Not performed.** No result is
recorded here until a person runs it in the named browser.

Run this once per browser: **Google Chrome**, a **Firefox release** (not Nightly or Developer
Edition) and **Safari** on macOS. Playwright's Chromium, Firefox and WebKit do not count: they run
the same scenarios automatically (test locations are given for each step), and the point of this
checklist is the real browsers.

**Automated counterpart (Google Chrome only, added 2026-12-17):** `apps/web/playwright.real-browser.config.ts`
runs the automatable steps (R1–R7, R11, the scroll lifecycle, console errors) in the installed Google
Chrome through Playwright's `chrome` channel against a production build. It is evidence about Google
Chrome under automation, not a person's run, and it listens to nothing. Results: RC document §10.

## 0. Setup (once per machine)

1. Check out the current release candidate: `main` at `f7183d6` (PR #87), or a later commit whose diff
   from it is documentation-only. Record `git rev-parse HEAD`. *(Updated 2026-12-28: this named
   `94fd7bc`; product fixes were merged since, PR #79, #81, #85 and #87.)*
2. Build and serve a **production** build (Node 26 from `.nvmrc`):
   ```
   pnpm install --frozen-lockfile
   pnpm turbo run build --filter=@musichub/web
   pnpm --filter @musichub/web check:test-hooks absent   # must print "test hooks absent"
   pnpm --filter @musichub/web start                     # http://localhost:3000
   ```
   Do not set `NEXT_PUBLIC_MUSICHUB_TEST_HOOKS`. Record `apps/web/.next/BUILD_ID`.
3. Open `http://localhost:3000/studio/local` in the browser **on the same machine**. Web Audio
   worklets need a secure context, and `localhost` is one; a LAN address such as
   `http://192.168.x.x:3000` is not, so playback may be refused there.
4. Use a clean profile or a private window with extensions off. Keep the developer console open.
   Steps marked *(console)* need it. In Safari the console needs *Settings → Advanced → Show features
   for web developers*; that is your setting to change, and it is needed only for those steps.
5. Audio output must be a real device (speakers or headphones), not muted. The listening criteria
   are in `audio-output-checklist.md`; this checklist only notes whether sound is present.

**Record once per browser:** date, tester, OS and version, browser name and exact version
(Chrome: `chrome://version`; Firefox: *Help → About Firefox*; Safari: *Safari → About Safari*), the
commit, `BUILD_ID`, the audio output device.

**Fixture paths** (repository root):
- MusicXML: `packages/music-engine/fixtures/import/musicxml/`
- MHD: `packages/music-model/fixtures/v1/`
- GP7: `packages/music-engine/fixtures/export/gp7/`
- Studio fixtures: `apps/web/e2e/fixtures/`

**"Ready" means:** the status line reads `<file name> is ready to play: N track(s).`, the track
panel lists the expected names in order, and notation (staves, notes) is visible in the score
area. Open every file with the **Score file** input unless a step says drop.

## 1. Required tests

Mark each step **Pass**, **Fail** (with what happened, plus a screenshot or console text) or
**N/A** (with the reason). One failed required step fails the browser's gate until the failure is
investigated.

### R1 — E1 fixtures: open, drawn, play (18 files)

For every file: open it → ready with the tracks below → notation visible → **Play** (the position
advances, the cursor moves, sound is heard) → **Pause** → **Play** (resumes) → **Stop** (position
back to the start). Note any warning text in the notes area. Automated counterpart:
`apps/web/e2e/studio-local-import-fixtures.spec.ts`.

| # | File | Expected tracks | Pass/Fail |
|---|---|---|---|
| 1 | `mx01-notes-rests.musicxml` | Piano | |
| 2 | `mx02-meter-key.musicxml` | Piano | |
| 3 | `mx03-ties-tuplets.musicxml` | Piano | |
| 4 | `mx04-voices-staves.musicxml` | Piano (two staves) | |
| 5 | `mx05-tempo-dynamics.musicxml` | Piano | |
| 6 | `mx06-articulations.musicxml` | Piano | |
| 7 | `mx07-repeats-navigation.musicxml` | Piano | |
| 8 | `mx08-guitar-tab.musicxml` | Acoustic Guitar (tablature drawn) | |
| 9 | `mx09-multiple-parts.musicxml` | Flute, Cello | |
| 10 | `mx10-grace-notes.musicxml` | Piano | |
| 11 | `mx11-percussion.musicxml` | Drums | |
| 12 | `mx12-transposing.musicxml` | Clarinet in Bb | |
| 13 | `mx13-lyrics-slur.musicxml` | Voice (lyrics drawn) | |
| 14 | `mx14-compressed.mxl` | Piano | |
| 15 | `band-repeats.mhd.json` | Guitar, Bass, Drums, Keys | |
| 16 | `guitar-basic.mhd.json` | Guitar | |
| 17 | `notation-semantics.mhd.json` | Clarinet in B♭, Piano | |
| 18 | `piano-grand-staff.mhd.json` | Piano (grand staff) | |

What each file covers is listed in the closure decision package §5. Musical correctness (note
order, repeats, tempo) is checked by ear in `audio-output-checklist.md` A3.

### R2 — notation is actually drawn (D-2, D-3)

1. Open `notation-semantics.mhd.json`. Slur curves are drawn, including the slurs between the
   clarinet's voices and the slur across the piano's two staves. The status says ready only when
   the notation is already on screen: no ready status over an empty score area. Automated:
   `studio-local-render-reliability.spec.ts` (*notation-semantics opens, is drawn with its slurs
   before "ready", and plays*).
2. Scroll the whole score: every system is drawn (no blank parts after scrolling).

### R3 — other formats

1. **Guitar Pro 7:** open `band.gp` (guitar on two staves with tablature, bass, drums) and
   `synthetic-fingering.gp` (left-hand finger numbers drawn). Both ready, drawn, play. These are
   files MusicHub's own GP7 export wrote; the repository has no third-party Guitar Pro file (OQ3).
   Automated: `studio-local-gp7.spec.ts`.
2. **alphaTex:** open `apps/web/e2e/fixtures/guitar-and-piano.musicxml`, press *Download alphaTex
   file*, then open the downloaded `Guitar and piano.atex`. Ready with both tracks, drawn, plays.
   Automated: `studio-local-alphatex.spec.ts`.
3. **MusicHub file:** with `guitar-basic.mhd.json` open, press *Download MusicHub file* and open
   the downloaded file. It is ready with the same tracks. Then press *Save as copy*. The result
   message says the copy has a new document id and that nothing was saved or uploaded. Open the
   copy; it plays. Automated: `studio-local-mhd.spec.ts`.
4. **Guitar Pro download:** with `band-repeats.mhd.json` open, press *Download Guitar Pro file*.
   A `.gp` file arrives in the downloads. This step does not check Guitar Pro compatibility (A58).

### R4 — switching files during loading (latest request wins)

1. With `mx09-multiple-parts.musicxml` ready, select `band-repeats.mhd.json`, `guitar-basic.mhd.json`
   and `notation-semantics.mhd.json` one after another as fast as possible. Dropping them one after
   another on the score area also works.
2. Expected: the Studio ends with the **last** file ready. Title, track list, notation and status
   all name that file, and no mix of two scores is visible. Play works.
3. Repeat once while a score is playing. Automated: `studio-local-replacement.spec.ts` (*rapid
   selections*, *a second file during a slow replacement wins*).

### R5 — failed import and recovery of the previous score

Prepare three broken files: `broken.gp` (a text file renamed), `broken.musicxml` (the first 200
bytes of `mx01-notes-rests.musicxml`), `notes.txt` (any text).

1. Open `mx09-multiple-parts.musicxml`. Play, then Pause in the middle. Mute **Cello** (*Cello
   mixer → Mute*), uncheck **Show Cello** and set **Speed** to another value.
2. Open each broken file in turn. Expected each time: a danger alert with the reason and "The open
   score was not changed.". The score is still shown at the same position, with Cello still muted
   and hidden and the speed unchanged. Play resumes.
3. Reload the page so no score is open, then open `broken.gp`. Expected: the failed state, no
   notation, and Play disabled. Then open `mx01-notes-rests.musicxml`: it opens normally.

Automated: `studio-local-failed-open.spec.ts`.

### R6 — retry after a rendering failure *(console)*

A real render failure cannot be produced from the UI. This snippet makes the browser send alphaTab's
render worker unreadable score bytes for the next *N* renders, in this tab only. It is the same
fault the automated test uses (`studio-local-render-reliability.spec.ts`), and it needs no app
hook, so it works on the production build. Paste it in the console **after** the page has loaded:

```js
(() => {
  const post = Worker.prototype.postMessage;
  window.failRenders = 0;
  window.corrupted = 0;
  Worker.prototype.postMessage = function (message, ...rest) {
    if (window.failRenders > 0 && message?.cmd === 'alphaTab.renderScore' && message.score != null) {
      window.failRenders -= 1;
      window.corrupted += 1;
      return post.call(this, { ...message, score: new Uint8Array([0xff, 0x00, 0x13, 0x37]) }, ...rest);
    }
    return post.call(this, message, ...rest);
  };
})();
```

1. **No committed score:** type `failRenders = 1` in the console, then open
   `notation-semantics.mhd.json`. Expected: a danger alert reading "The score could not be drawn. Try
   opening the file again.", no notation visible, status never ready, and a **Try again** button
   after the alert. `corrupted` reads `1`.
2. Press **Try again** with the keyboard (Tab to it, Enter). Expected: the file becomes ready and is
   drawn, and keyboard focus is on the **Score file** input (not lost to the page).
3. **With a committed score:** with `guitar-basic.mhd.json` ready, type `failRenders = 1` and open
   `notation-semantics.mhd.json`. Expected: the alert adds "The previous score was restored.".
   *Guitar* is shown and plays. Then **Try again** loads `notation-semantics.mhd.json`.
4. If `corrupted` stays `0` after step 1, the snippet did not reach this browser's worker. Record
   **N/A** with the browser version; the automated test still covers the engine.

Reload the page afterwards to remove the snippet.

### R7 — zero-width (hidden) score area *(console)*

This state is not reachable in the Studio's own layout; the step checks the engine's render gate in
the real browser. Automated: `studio-local-render-reliability.spec.ts` (*a score area without
width*).

1. Fresh page. In the console:
   `document.querySelector('.studio-score-scroll').style.setProperty('display', 'none', 'important')`.
2. Open `notation-semantics.mhd.json`. Expected: the status stays at opening/loading and never says
   ready, with no error. Wait 5 seconds.
3. `document.querySelector('.studio-score-scroll').style.removeProperty('display')`. Expected:
   within a moment the status says ready and the notation is drawn. Play works.

### R8 — transport: play, pause, seek, stop

Use `band-repeats.mhd.json` (8 bars with repeats and D.S. al Coda).

1. **Play**: the cursor moves through the score and the page does not jump. In horizontal layout
   only the score pane scrolls.
2. **Pause** mid-score; the position holds. **Play** resumes from there.
3. Drag **Seek** to the middle, and use **Go to bar (playing order)**. Position and cursor move
   there; Play starts from there.
4. **Stop**: the position returns to the start, and the next Play starts at bar 1.
5. Let it play to the end: playback stops by itself at the end.

Automated: `studio-view-mode.spec.ts` (*navigation*, *playback*), `studio-local-scroll.spec.ts`.

### R9 — tracks and mixer (controls; the sound is in the audio checklist)

With `band-repeats.mhd.json`:

1. **Show Bass** off: the bass staff disappears. Trying to hide the last visible track is refused
   with an explanation. **Show all tracks** brings every track back.
2. **Move … up** changes the order; **Score order** restores it.
3. *Drums mixer → Mute* shows **Muted**. *Guitar mixer → Solo* shows **Solo on**. The volume
   slider moves. These states survive Play and Pause.
4. Open another file: tracks, hidden tracks and the loop reset to the new file; zoom and layout
   stay.

Automated: `studio-view-mode.spec.ts` (*tracks*, *playback*, *replacing the document*).

### R10 — layout, zoom, loop, speed, metronome, count-in (controls)

1. **Layout**: page ↔ horizontal; the score is re-drawn without reloading.
2. **Zoom in** / **Zoom out**: the score is re-drawn larger or smaller and stays drawn.
3. **A-B loop**: set **A at current bar** and **B at current bar** on bars 2 and 3, turn the loop
   on and Play. Playback stays inside bars 2–3. An invalid range is explained. Clear the loop.
4. **Speed**: set 50 %; playback is slower.
5. **Metronome** and **Count-in (one bar)**: switch on and Play. The score still starts after the
   count-in. Switch both off.

Automated: `studio-view-mode.spec.ts` (*layout and zoom*, *A-B loop*, *metronome and count-in*).

### R11 — dark theme, notation paper, attribution and notices

1. *(console)* Fresh page: `document.documentElement.dataset.theme = 'dark'`, then open
   `apps/web/e2e/fixtures/attribution-12-bars.musicxml`. Expected: a dark page and **light**
   notation paper (T4). The "♪ alphaTab.net" mark appears above the first system, unclipped,
   uncovered and readable on the paper. Take a screenshot of the mark.
2. Repeat in the default light theme (reload; no console step). Take a screenshot.
3. Open `http://localhost:3000/legal/notices`. It has sections for alphaTab 1.9.0, Bravura and the
   SONiVOX SoundFont. The alphaTab section says alphaTab is modified and shows the patch. The links
   to `MUSICHUB-MODIFICATIONS.patch` and `alphaTab.core.mjs` open the served files.

Automated: `attribution.spec.ts` (light and dark), `notation-colours.spec.ts`, `theme.spec.ts`,
`legal-notices.spec.ts`.

### R12 — console errors

During R1–R11, record every console **error** with its step. Errors from the R6 fault are
expected; note them as expected. Warnings need no record unless they repeat during playback.

## 2. Optional exploratory tests

Not required for the gate; record anything unexpected as a finding.

- Open files by **drag and drop** instead of the picker, including several files at once.
- Keyboard-only use of the whole Studio (Tab order, visible focus, Space/Enter on buttons).
- A narrow window (≈ 390 px) in both themes: no sideways page scroll.
- *New composition…*: create each template, play it, download it as a MusicHub file and reopen it.
- A large score: open the largest legally usable score file you have (the repository's fixtures
  are all small) and note long "Opening …" phases, stalls or dropped audio.
- Reload or close the tab during playback; open the Studio in two tabs at once.
- Switch the system audio output device during playback; sleep and wake the machine.
- Browser zoom (Cmd + / Cmd −) with a score open.
- Guitar Pro 3–5 (PR #87): `two-tracks.gp3`, `two-tracks.gp4` and `two-tracks.gp5` in
  `packages/music-engine/fixtures/import/guitar-pro/`, and any `.gp3`, `.gp4` or `.gp5` file of your
  own (do not add it to the repository). Known tempo limitations: RC document §13.
- Other GP7 fixtures (`gp7-features.gp`, `gp7-variants.gp`, `percussion-kit.gp`,
  `many-guitars-16.gp`).

## 3. Evidence to record

One table per browser in the evidence section of the RC document (or a dated file next to this
checklist): the setup record of §0, then each of R1–R12 with Pass/Fail/N/A, notes, and
screenshots for R2.1, R6.1, R11.1, R11.2 (and any failure). A failure gets a defect id and its own
fix task; it is not fixed during the run.
