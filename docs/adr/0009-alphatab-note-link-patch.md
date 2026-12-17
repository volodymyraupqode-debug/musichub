# ADR-0009: alphaTab 1.9.0 dependency patch — note links independent of traversal order (D-2)

- **Status:** Accepted (2026-12-17). The owner's task *Browser Render Pipeline Reliability — Fix D-2
  and D-3* (2026-12-17) authorised, in this order of preference, a supported configuration, a
  narrow integration change, or "a minimal, isolated, documented and tested alphaTab patch"; the
  first two are not possible (below), so this ADR records the third. Implemented on
  `phase1/closure-decisions`; merged (PR #78, `94fd7bc`). The build publishes the modification as described below,
  **intended** to meet MPL-2.0's conditions for modified files; whether it does is not established
  here — that is for the owner's legal review of `/legal/notices` (or qualified counsel), which must
  cover this modification. *Review note (final adversarial review, 2026-12-17): the patch content
  was checked by the review; the owner has not reviewed the patch text itself.* *Legal review
  (2026-12-17): not performed; the facts and open questions for it are in
  `docs/audits/2026-12-17-phase1-rc/alphatab-legal-review-package.md` (it also records that the
  minified production chunk carries no alphaTab licence header, question L-4).*
- **Date:** 2026-12-17
- **Deciders:** project owner
- **Spec sections:** AGENT_RULES.md §4 rules 5 and 7; PROJECT_SPEC.md §7 (alphaTab licence);
  MUSIC_ENGINE.md §2.3, §5 *Render readiness*; ADR-0002 A21 (slurs), A46 (GP7 export without slurs),
  A58; ADR-0004 (workers under Turbopack); `docs/audits/2026-12-16-phase1-closure-decision-package.md`
  §15–§16

## Context

**Defect D-2.** `packages/music-model/fixtures/v1/notation-semantics.mhd.json` — a valid MHD v1
document with cross-staff and cross-voice slurs (A21) — was not drawn in any browser engine.
alphaTab renders in a worker (`core.useWorkers: true`, ADR-0004); the worker rebuilds the Score
from the message it receives (binary `WorkerScoreEncoding` or `JsonConverter`) and calls
`Score.finish(settings)`. There, `Note.chain(sharedDataBag)` (alphaTab 1.9.0,
`dist/alphaTab.core.mjs` and `dist/alphaTab.js`) registers a note in a lookup only when it is the
start of a link, and makes each link **from its end**, by looking up the start among the notes
already visited — in track → staff → bar → voice → beat → note order. A link whose end is visited
before its start (an end on an earlier staff, or in an earlier voice of its bar) finds `undefined`
and throws `TypeError: Cannot set properties of undefined (setting 'slurDestination')`; the worker
reports it as `alphaTab.error` and nothing is drawn. The same code path runs for ties, hammer-ons
and slides. Node renders in-process with direct object links and never runs it, so every Node
render test passed. The same limitation is why the GP7 writer crashes on such slurs (A46: its
`_cloneScore` goes through `JsonConverter`).

**Why not a supported configuration.** The only public setting that avoids the worker rebuild is
`core.useWorkers: false`: rendering moves onto the main thread for every document (a performance and
architecture change against ADR-0004 and the S3 budget, not a fix — `JsonConverter`, used by the
GP7 export and any later worker transfer, keeps the defect). No setting changes `Note.chain`.

**Why not an integration change.** The link is created only from the end side, from ids alphaTab
writes itself; the traversal order is structural (staff before staff, voice before voice). A
MusicHub-side change would have to remove or re-route the valid slurs (the reverted prototype,
`docs/audits/2026-12-16-phase1-closure/d2-slur-order-fix.patch`), which changes the approved A21
Render Score behaviour and is excluded by the owner.

## Decision

1. **A pnpm dependency patch** (`pnpm patch` / `pnpm patch-commit`): `patches/@coderline__alphatab@1.9.0.patch`,
   registered in `pnpm-workspace.yaml` `patchedDependencies` and pinned by hash in `pnpm-lock.yaml`.
   It touches only `dist/alphaTab.core.mjs` (the ES module every MusicHub bundle and the copied
   assets use) and `dist/alphaTab.js` (the CommonJS build, kept identical); no other file, no
   minified file, no type declaration.
2. **What it changes**, in two functions:
   - `Note.chain`: a link whose start has not been visited yet is **queued** in the same shared data
     bag (`MusicHubNoteIdPendingLinks`: start id → pending links) and made when that start note
     registers. Links whose start was visited are made immediately, exactly as before. All four
     link kinds (hammer-on/pull-off, tie, slur, slide) use the same path.
   - `Score.finish`: after every track is finished, a link still waiting for its start **throws**
     `alphaTab: N note link(s) refer to notes that do not exist (ids …)`. A reference to a missing
     note therefore still refuses the Score (before: a `TypeError` while linking), and a dangling
     *destination* id is still ignored, as in 1.9.0.
   Each change is marked `MusicHub patch (D-2 …)` in the code.
3. **Scope.** The patch changes no model, no public API, no serialisation format and no rendering
   behaviour other than making the links above; MHD, its schema and serialisation, the Render Score
   adapter (`toAlphaTab`, `linkSlurs`) and every owner decision are unchanged. A46 stays in force
   (the GP7 export still removes slurs) until the owner revisits it.
4. **MPL-2.0 (AGENT_RULES §4 rules 5 and 7; PROJECT_SPEC.md §7).** The modified files keep
   alphaTab's MPL-2.0 licence header and are offered under MPL-2.0 like the rest of alphaTab. The
   application ships only `alphaTab.core.mjs` (in its script bundle and as a served asset);
   `alphaTab.js` (CommonJS) is patched identically for Node consumers in this repository but is
   not part of the web build. The asset copy (`musichub-copy-alphatab-assets`) also
   copies the patch as `/alphatab/1.9.0/MUSICHUB-MODIFICATIONS.patch`; the modified
   `alphaTab.core.mjs` is served unminified at `/alphatab/1.9.0/alphaTab.core.mjs`; `/legal/notices`
   states that alphaTab is modified, what is modified, shows the patch in full and names where the
   modified source is served. This replaces "Used unmodified". It is meant as the repository's
   "documented, published fork" in the sense of rule 5 (the published unit is the patch on top of
   the published 1.9.0 package); "published" here means served with the application, not a
   separate public repository — whether that suffices is part of the legal review. The legal review of `/legal/notices` (already required before any build is shown
   to users) must include this modification.
5. **Upstream.** The fix belongs upstream (alphaTab, MPL-2.0). Reporting it is owner work (no issue
   is filed from this repository by an agent); when an alphaTab release links note references
   independently of order, the patch is dropped with the version upgrade.

## Maintenance

- **Identifying upstream.** The unmodified package is `@coderline/alphatab@1.9.0` from the npm
  registry, pinned in `pnpm-lock.yaml` by its tarball's sha512 `integrity`; its
  `dist/alphaTab.core.mjs` has the SHA-256 `UPSTREAM_CORE_SHA256`
  (`7d5e9412…cf588e`, `src/test-support/upstream-alphatab.ts`), checked whenever the tests rebuild
  it by reversing the patch. The patched file's SHA-256 is `229f504d…ed65d17` (2026-12-17); a clean
  `pnpm install --frozen-lockfile` reproduces it (verified in a fresh worktree).
- **Where the patched code runs (verified 2026-12-17 on a production build).** alphaTab's render
  and synthesizer workers are Turbopack worker bootstraps that load the page's alphaTab chunk (the
  only chunk with alphaTab's core, patched); the audio worklet loads the served
  `/alphatab/1.9.0/alphaTab.mjs` → `alphaTab.core.mjs` (byte-identical to the installed patched
  file). Turbopack also emits verbatim copies of alphaTab's `alphaTab.worker.mjs` and
  `alphaTab.worklet.mjs` entry stubs under `/_next/static/media/` (1.5 KB, no core, they import
  a `./alphaTab.core.mjs` that is not there); no request for them was observed. No unpatched core
  is part of the build.
- **Upgrading alphaTab** (ADR-0004 pins 1.9.0): with pnpm's defaults a patch that does not apply,
  or a `patchedDependencies` entry that matches no installed package, fails the install. Before
  an upgrade, check whether `Note.chain` still links only from the end side
  (`src/render/score-transfer.test.ts` and the A46 guard show it); if it does, regenerate the patch
  with `pnpm patch @coderline/alphatab@<version>` and the same two changes; if not, remove the
  `patchedDependencies` entry, the patch file and the `MUSICHUB-MODIFICATIONS.patch` copy and
  notice, and update `UPSTREAM_CORE_SHA256`.
- **Changing the patch:** `pnpm patch @coderline/alphatab@1.9.0`, edit both files the same way,
  `pnpm patch-commit <dir>`; commit the patch, `pnpm-workspace.yaml` and `pnpm-lock.yaml` together;
  update `UPSTREAM_CORE_SHA256` only if the upstream version changes.
- **Evidence that the patch is applied and load-bearing:**
  `packages/music-engine/src/render/score-transfer.test.ts` (same-voice, cross-voice and
  cross-staff slurs whose start is visited later, mixed order, the A21 slurs document and every
  Render Score input survive the worker's reconstruction with every slur and tie link; a missing
  start refuses the Score; a dangling destination is ignored; the same documents still throw in the
  published build); `src/test-support/upstream-alphatab.ts` rebuilds the published file by
  reversing the patch and checks its SHA-256 (compared byte for byte with the file pnpm
  downloaded); the A46 guard (`src/export/gp7.test.ts`) asserts the published build still crashes
  and the patched one does not; `copy-alphatab-assets.test.ts` checks the served copy is the patched
  file and the patch is served; `apps/web/e2e/legal-notices.spec.ts` checks the notice; the browser
  specs open, draw and play `notation-semantics.mhd.json` in Chromium, Firefox and WebKit.
  Removing the patch makes seven reconstruction tests fail (checked 2026-12-17).

## Consequences

- Positive: every valid MHD slur (A21) is drawn in the browser; the fix sits where the defect is;
  nothing of MusicHub's own contracts changes; the same fix makes `JsonConverter` round trips
  (worker transfer, GP7 `_cloneScore`) safe for backward-order links.
- Negative: MusicHub ships a modified MPL-2.0 file (publication and notice obligations, legal
  review); the patch must be carried across alphaTab upgrades; pnpm installs the patched package
  for every workspace package that depends on alphaTab 1.9.0 (music-engine and the S1/S2 spikes).
- Follow-up: the owner may revisit A46 (slurs in the GP7 export) now that the writer no longer
  crashes — not done here; report the defect upstream (owner).
- Documents changed with this ADR: AGENT_RULES.md §4 (rules 5 and 7 point here), PROJECT_SPEC.md §7,
  MUSIC_ENGINE.md §2.3 and §5, the closure decision package §16, the final exit audit §12, ADR-0002
  A58, ROADMAP.md, AGENTS.md.

## Alternatives considered

- `core.useWorkers: false` — public, but a main-thread rendering architecture change without a fix
  for `JsonConverter`; needs its own owner decision; rejected.
- Leave backward-order slurs out of the Render Score (the reverted prototype) — changes A21 and the
  A46 guard; excluded by the owner.
- Monkey-patching `Note.prototype.chain` at runtime from MusicHub code — it would have to run inside
  the render worker, which Turbopack bundles from alphaTab itself, so it cannot be reached without
  replacing the worker entry; also less visible than a versioned patch. Rejected.
- A full fork of alphaTab — far larger than two functions; the patch is the minimal published
  modification.
