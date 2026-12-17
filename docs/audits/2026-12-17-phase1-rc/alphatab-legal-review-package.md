# Phase 1 RC — alphaTab legal-review package (G5)

Part of the Phase 1 release-candidate validation package
(`docs/audits/2026-12-17-phase1-release-candidate-validation.md`).

**Purpose:** give the owner, or qualified counsel the owner engages, the facts needed to review
MusicHub's use and modification of alphaTab under the Mozilla Public License 2.0. **No legal review
has been performed. This document draws no legal conclusion and does not state that any obligation
is met.** Every statement below is a technical fact with its source, or a question. The same review
also covers the other notices on `/legal/notices` (Bravura, SONiVOX), summarised in §6.

Facts were checked on 2026-12-17 against `main` at `94fd7bc` and a fresh production build of
`apps/web` made the same day (`pnpm turbo run build --filter=@musichub/web --force`;
`check:test-hooks absent` passed, so the build has no test hooks).

## 1. Upstream component and pinned artifact

| Item | Value | Source |
|---|---|---|
| Package | `@coderline/alphatab`, version **1.9.0** exactly (no range) | `pnpm-workspace.yaml` catalog; ADR-0004 |
| Registry artifact | npm tarball, `integrity: sha512-pG/Um03DdiTW7i9KR+rPTRRnzIW5oJBWs67altBXtCkxGvUG1RuvkgRTZO3GIaOD2vATjcw+5OevMZl9I2/T+Q==` | `pnpm-lock.yaml` |
| Declared licence | `"license": "MPL-2.0"`; the package ships `LICENSE` and `LICENSE.header` | the package's `package.json` |
| Upstream `dist/alphaTab.core.mjs` | SHA-256 `7d5e9412c6d0a692c569f4b8a1afda0ef76be044f2538e6f8f43e907a2cf588e` (byte-identical to the file pnpm downloaded) | `packages/music-engine/src/test-support/upstream-alphatab.ts` (`UPSTREAM_CORE_SHA256`); checked again today on the unpatched copy in pnpm's store |
| File header (upstream and modified file) | `alphaTab v1.9.0`, copyright notice, the MPL-2.0 Exhibit A notice, and an attribution paragraph about the "♪ alphaTab.net" mark | first lines of `alphaTab.core.mjs` |

## 2. The modification

- **Decision record:** ADR-0009 (Accepted 2026-12-17; owner task *Browser Render Pipeline
  Reliability — Fix D-2 and D-3*). It is the only approved modification (AGENT_RULES §4 rules 5
  and 7; PROJECT_SPEC §7).
- **Mechanism:** a pnpm dependency patch, `patches/@coderline__alphatab@1.9.0.patch` (184 lines),
  registered in `pnpm-workspace.yaml` `patchedDependencies`. Its hash is pinned in `pnpm-lock.yaml`
  (`patch_hash=38c25057a68da254699700f58da0fc20aabb508247a199aaa5dcc5f83bb7595a`, equal to the
  SHA-256 of the patch file). pnpm applies it on every install. `pnpm install --frozen-lockfile` in
  a fresh worktree reproduces the patched file (closure decision package §17.1).
- **Files modified:** `dist/alphaTab.core.mjs` (the ES module the web app uses) and
  `dist/alphaTab.js` (the CommonJS build, changed identically). No other file is changed: no
  minified file, no type declaration, no font or SoundFont.
- **Nature of the change** (three hunks per file, marked `MusicHub patch (D-2 …)` in comments):
  1. `Note.chain`: a note link (slur, tie, hammer-on/pull-off, slide) whose start note has not been
     visited yet is queued in the shared data bag (`MusicHubNoteIdPendingLinks`) and made when
     that note registers. Links whose start is already visited are made exactly as before.
  2. A static key for that queue on `Note`.
  3. `Score.finish`: after all tracks, a link still waiting throws
     `alphaTab: N note link(s) refer to notes that do not exist (ids …)`.

  The purpose is a defect fix: alphaTab 1.9.0's render worker could not rebuild a score whose slur
  ends before its start in traversal order (defect D-2, ADR-0009 *Context*). The patch changes no
  public API, file format or other behaviour.
- **Modified file:** SHA-256 `229f504deb349a55542dfae0091d525173b3911ffc44e2e6f952b781ced65d17`
  (installed and served copies identical, checked today). The upstream header is kept unchanged;
  the file does not say in its header that it was modified. The modification is marked only in
  inline comments, on `/legal/notices` and by the patch.

## 3. Where the modified source is served

The build step `musichub-copy-alphatab-assets` (`packages/music-engine/scripts/copy-alphatab-assets.mjs`,
run as `predev`/`prebuild` of `apps/web`) copies into `apps/web/public/alphatab/1.9.0/`, served by
the app at `/alphatab/1.9.0/`:

| Served path | Content | Modified? |
|---|---|---|
| `/alphatab/1.9.0/alphaTab.core.mjs` | alphaTab's core, **unminified**, upstream header kept | **yes** (patched) |
| `/alphatab/1.9.0/alphaTab.mjs` | alphaTab's ES entry module (imports the core) | no |
| `/alphatab/1.9.0/MUSICHUB-MODIFICATIONS.patch` | the patch file, byte-identical to `patches/@coderline__alphatab@1.9.0.patch` (same SHA-256) | — |
| `/alphatab/1.9.0/LICENSE`, `/alphatab/1.9.0/LICENSE.header` | alphaTab's licence files from the package root | no |
| `/alphatab/1.9.0/font/Bravura*.{woff2,woff,otf}`, `font/Bravura-OFL.txt` | music font and its licence | no |
| `/alphatab/1.9.0/soundfont/sonivox.sf2`, `soundfont/LICENSE` | SoundFont and its notice | no |

Also, the source repository (including `patches/`) is publicly readable on GitHub: the public
GitHub API answered this package's CI queries without authentication on 2026-12-17. No deployment
of the app exists (`.github/workflows/ci.yml` only builds and tests), so today the served files
reach only people who run a build themselves.

## 4. Generated artifacts that contain or load the modified implementation

Fresh production build of 2026-12-17 (`apps/web/.next`; file names carry build hashes and change
between builds):

| Artifact | What it is | alphaTab content | Licence text in it |
|---|---|---|---|
| One Turbopack chunk, `/_next/static/chunks/<hash>.js` (≈ 1.31 MB, 53 lines) | the page's alphaTab module, **minified** | the **patched** core (contains `MusicHubNoteIdPendingLinks`); no MusicHub application code | **none**: no copyright notice, no MPL notice. The minifier removed alphaTab's header comment. No source map is emitted for it |
| Turbopack worker bootstrap, `/_next/static/chunks/turbopack-worker-<hash>.js` | starts alphaTab's render worker and synthesizer worker | loads the chunk above (verified on the production build during the final review, §17.1) | — |
| Audio worklet | alphaTab's synthesizer output | loads `/alphatab/1.9.0/alphaTab.mjs` → `/alphatab/1.9.0/alphaTab.core.mjs` (the served modified file, unminified) | upstream header |
| `/_next/static/media/alphaTab.worker.<hash>.mjs`, `alphaTab.worklet.<hash>.mjs` (≈ 1.5 KB each) | alphaTab's unmodified entry stubs, copied verbatim by Turbopack | no core; they import a `./alphaTab.core.mjs` that does not exist next to them; no request for them was observed | upstream MPL header |

Only one chunk holds alphaTab's core, and it is the patched one. No unpatched core is part of the
web build. Two other chunks mention alphaTab names: MusicHub's own engine code (it reads
`slurDestination` on alphaTab objects) and a 5 KB loader.

**Not shipped by the web app:** `dist/alphaTab.js` (patched, used by Node tests and the spikes in
this repository) and the package's published minified files (`alphaTab.core.min.mjs`,
`alphaTab.min.mjs`, `alphaTab.min.js`, worker/worklet `.min.mjs`). Those minified files stay
**unmodified** in `node_modules` (the patch leaves them alone), and no MusicHub code imports them.

**Not measured:** whether builds made before the patch also lacked the header in the minified
chunk. The patch did not change the build or minifier configuration, so the stripping is not
caused by ADR-0009.

## 5. Existing licence and attribution notices

- **`/legal/notices`** (`apps/web/src/app/legal/notices/page.tsx`): it says the page is "not legal
  advice", and its texts are read at build time from the copied files. The alphaTab section:
  - says alphaTab is modified;
  - names the two functions and both files, and which one the application uses;
  - shows the full patch as "a difference from the published alphaTab 1.9.0 package";
  - names the URL of the unminified modified source;
  - says "The modified files are provided under the MPL-2.0, like the rest of alphaTab";
  - reproduces `LICENSE` and `LICENSE.header` unchanged;
  - mentions the "♪ alphaTab.net" mark.

  Checked by `apps/web/e2e/legal-notices.spec.ts` (Playwright engines).
- **Reachability:** no page links to `/legal/notices` today. It is reachable by URL, and so is
  `/studio/local`, which is also unlinked and `noindex`. ROADMAP §Phase 1 requires the page and its
  review "before any build is shown to users".
- **Attribution mark:** kept as alphaTab draws it (PROJECT_SPEC §7, Q9). Its visibility and contrast
  are checked in both app themes (`attribution.spec.ts`).
- **Repository records:** ADR-0009, `patches/README.md`, PROJECT_SPEC §7, AGENT_RULES §4.

## 6. Other third-party items on the same page (same review)

- **Bravura** (SIL OFL 1.1), served from the alphaTab package with `Bravura-OFL.txt`.
- **SONiVOX SoundFont** (Apache-2.0 notice shipped in the alphaTab package). The page follows it
  with the canonical Apache License 2.0 text, vendored with its provenance
  (`apps/web/public/licenses/SOURCES.md`).

## 7. Questions for qualified legal review

Each is open. Answers belong to the owner or counsel and should be recorded with the review (see
§8). Any engineering change an answer needs is a separate owner-approved task. In particular, this
package changes nothing in the patch, the dependency or the build.

| # | Question | Facts it rests on |
|---|---|---|
| L-1 | **Source Code Form (MPL §1.10, §3.1).** alphaTab is developed upstream in TypeScript; MusicHub changed the published, generated JavaScript (`dist/`). Is the served unminified `alphaTab.core.mjs` plus the patch an adequate Source Code Form of the modified Covered Software, or is more needed (for example the corresponding upstream source, or a public source repository)? | §2, §3 |
| L-2 | **Executable Form (MPL §3.2(a)).** The browser receives a minified chunk. Is it enough that the modified source is served from the same origin at a fixed URL, stated on `/legal/notices`, for recipients to obtain it "by reasonable means in a timely manner"? | §3, §4, §5 |
| L-3 | **Informing recipients.** Is the `/legal/notices` wording adequate? Must the notice be linked from the pages that use alphaTab (today nothing links to it) before any user sees a build? | §5 |
| L-4 | **Licence notices in the bundle (MPL §3.4; PROJECT_SPEC §7 "do not remove the license headers").** The minified chunk carries no alphaTab copyright or MPL notice. Is that acceptable given the served unminified file and the notices page, or must the build keep the header comment in the chunk (an engineering change for a separate task)? | §4 |
| L-5 | **Marking the modification.** The modified file keeps the upstream header unchanged, says "alphaTab v1.9.0", and marks the change only in inline comments, the patch and the notices page. Is an additional modification notice in the file advisable or required? | §2 |
| L-6 | **Larger Work (MPL §3.3).** MusicHub's own code is in separate chunks; the alphaTab chunk contains only alphaTab. Confirm no MPL obligation extends to MusicHub's own files. | §4 |
| L-7 | **Repository-internal and public-repository use.** `alphaTab.js` is patched but not shipped. Does keeping the patch in a publicly readable repository, and running the patched package in tests and spikes, raise any obligation beyond those for the web app? | §3, §4 |
| L-8 | **The header's attribution paragraph.** The alphaTab header asks that the "♪ alphaTab.net" mark stay visible. MusicHub keeps it regardless (Q9). Does its status as a licence term matter for MusicHub, and does the notices page describe it correctly? | §1, §5 |
| L-9 | **Future distribution forms.** Do the answers change for a public deployment, a CDN, or the Phase 8 mobile app's notation WebView, which would carry the same bundle? Only an answer in principle is needed now. | ROADMAP Phase 8; MOBILE.md |
| L-10 | **Bravura and SONiVOX notices.** Is the page's treatment adequate, including the vendored Apache License text that follows the SONiVOX notice? | §6 |

## 8. What to record after the review

- The reviewer and their capacity (owner or counsel), the date, the commit and build reviewed.
- An answer to each of L-1 to L-10, with any required change as its own task (none is implied
  here).
- Whether the review is required before the Phase 1 declaration or only before any build is shown
  to users. That gating choice is the owner's (§3 of the RC document, decision D-LEGAL).
- Record it as a dated section in the RC document, or in a dated file next to this one, and note it
  in ADR-0009's status line. ADR-0009 already says the legal review decides.
