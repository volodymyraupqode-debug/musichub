# MusicHub — Architecture

> Status: Draft v0.2 (audited 2026‑11‑21) — awaiting approval. Consistent with PROJECT_SPEC.md v0.2.
>
> **Changelog v0.2.15:** §3 package layout: music-engine's exports named: GP7 through alphaTab's writer, MIDI through MusicHub's own SMF writer with the notes from NoteEvents (`exportMidi`, ADR-0002 Amendment 21, A50; local on `phase1/midi-export`, not merged).
>
> **Changelog v0.2.14:** §4: the GP7 export (`exportGp7` in `music-engine`, ADR-0002 A44–A48; local on `phase1/gp7-export`, not merged): the web app downloads `.gp` files through it without touching alphaTab. `/studio/local` accessibility pass merged (PR #54).
>
> **Changelog v0.2.13:** §4: `/studio/local` accessibility and interaction structure (local on `phase1/studio-local-accessibility`, not merged): the 4 Hz timer writes the playback position into a `role="timer"` and sets React state only when the playback state settles on a new value; one polite status line.
>
> **Changelog v0.2.12:** §4: CSS cascade layers: `globals.css` keeps its baseline `a` and `:focus-visible` rules in `@layer base`, below `@musichub/ui`'s utilities (local on `phase1/web-css-cascade-layers`, not merged). The first consumer of `packages/ui` merged (PR #50).
>
> **Changelog v0.2.11:** §3.1: `apps/web` is the first consumer of `packages/ui` (local on `phase1/web-ui-first-consumer`, not merged): only `/studio/local`'s Play, Pause and Stop use the shared Button; dependency-cruiser `ui-only-consumed-by-web` replaces `no-imports-of-ui-yet` and keeps `packages/ui/dist` in the graph so imports of the package are seen. §4: the root layout imports `@musichub/ui/styles.css`. `packages/ui` merged (PR #49).
>
> **Changelog v0.2.10:** §3.1: `packages/ui` exists (owner decisions U1–U8; local on `phase1/ui-foundation`, not merged): it depends on `design-tokens` only, never on `next`; no package or app imports it yet (dependency-cruiser `ui-no-next`, `no-imports-of-ui-yet`). §4: notation colours merged (PR #48).
>
> **Changelog v0.2.9:** §4: the web integration merged (PR #47); the viewer passes the light notation tokens to `createBrowserPlayback`'s `notation` option (owner decisions Q1–Q4; local on `phase1/music-engine-apply-theme`, not merged).
>
> **Changelog v0.2.8:** §4: the web app consumes `@musichub/design-tokens` (token CSS in the root layout, server-rendered `data-theme`, light notation paper context, cursor and selection CSS); local on `phase1/web-design-token-integration`, not merged.
>
> **Changelog v0.2.7:** §3.1: `design-tokens` depends on no other package (dependency-cruiser rule `design-tokens-is-a-leaf`; DESIGN_SYSTEM.md §2, T5).
>
> **Changelog v0.2.6:** §4: `/legal/notices` (owner decisions N1–N3, 2026-12-03; ADR-0004 Addendum 5): the third-party notices rendered at build time from the copied alphaTab package files, and the geometric Playwright check of the alphaTab attribution; local on `phase1/legal-notices-attribution`, not merged.
>
> **Changelog v0.2.5:** §4: the alphaTab browser integration (owner decisions O1–O6, 2026-12-03; ADR-0004 Addendum 4): assets copied by music-engine's `musichub-copy-alphatab-assets` into the versioned `public/alphatab/1.9.0/`, `createBrowserPlayback` as the only way the web app reaches alphaTab, and the unlinked local-development route `/studio/local`.
>
> **Changelog v0.2.4:** Sprint 1 reconciliation: SeaweedFS replaces MinIO for local S3 (ADR-0007); Compose `full` profile moved to Phase 4; PHP 8.4 via `php84` locally.
>
> **Changelog v0.2.3:** Q20/Q21: no Learning module or audio-analysis component in v1; extension points documented (Practice module, `practice-core` input-agnostic).
>
> **Changelog v0.2.2:** Q16: new Laravel module Practice and practice sync (§6a).
>
> **Changelog v0.2.1:** mobile is native-first per the Q11 guidance. `apps/mobile/score-view` (WebView, notation only) replaces `engine-web`. Native modules live in `apps/mobile/modules/*`. The editor is not ported to mobile.
>
> **Changelog v0.2:**
> - `apps/api` (Laravel) is excluded from the pnpm workspace. It is a pure Composer project, and Turborepo does not orchestrate it (§3.3).
> - New packages: `midi-engine` (MIDI devices, no alphaTab) and `practice-core` (practice logic). Shared runtime contracts (`PlaybackClock`, `NoteEvent`, `LiveNoteSource`) move into `music-model` so that consumers do not depend on alphaTab.
> - A generated MHD JSON Schema serves as the language-neutral contract.
> - The Node `music-worker` is deferred from Phase 4 to Phase 8 (mobile). Web import is client-side; the server stores the original file.
> - Sync: autosave cadence, revision kinds, single editing tab, client-supplied derived metadata.
> - Package naming compared with alternative proposals (§3.2).

## 1. Principles

1. **Modular monolith on the backend.** One Laravel API with internal modules plus queue workers from the same codebase. Web, mobile and API are separate applications, deployed independently. No microservices until a measured need exists.
2. **The music document is the product.** A versioned, platform-neutral JSON document (MusicHub Document, MHD; MUSIC_ENGINE.md §3) is the single source of truth. alphaTab is a rendering/playback/IO adapter, never the storage format.
3. **Pure core, thin shells.** Model, editing commands, timeline maths, practice evaluation and serialization are framework-free TypeScript. Web, the React Native JS runtime and Node can all use them; the mobile `ScoreView` WebView uses `music-engine`.
4. **The server does not understand music.** Laravel stores, versions, authorises and indexes documents. It validates the envelope (JSON Schema), size and limits, not musical semantics. Derived metadata (duration, track summary) is computed by the client with `music-model` and sent with the document.
5. **Contract first.** OpenAPI 3.1 is the API contract (`openapi/openapi.yaml`); the TS client is generated from it. The MHD JSON Schema is generated from the Zod schema.

## 2. Runtime overview

```
            ┌──────────────────────────────── Browser ─────────────────────────────────┐
            │ apps/web (Next.js, React)                                                 │
            │  ├─ UI shell + studio feature (React)  ── packages/ui, design-tokens      │
            │  ├─ editor-core (commands, undo/redo, selection) ◀──▶ music-model (MHD)   │
            │  ├─ music-engine ──▶ alphaTab (render worker + audio worklet)            │
            │  │      └─ PlaybackClock (audio-anchored)                                 │
            │  ├─ piano-visualizer (Canvas, own rAF loop) ◀── clock + timeline          │
            │  ├─ practice-core (wait mode, evaluation) ◀── midi-engine (Web MIDI)      │
            │  └─ IndexedDB drafts (+ Web Locks: one editing tab per composition)       │
            └───────────────┬───────────────────────────────────────────────────────────┘
                            │ HTTPS JSON /api/v1 (Sanctum SPA cookie)
 ┌────────────────────┐  ┌──▼──────────────────────────────┐   ┌──────────────┐
 │ apps/mobile (P8)   │─▶│ apps/api — Laravel 13 (Composer) │──▶│ PostgreSQL 18│
 │ RN UI + native mods │  │ Identity · Library · Documents · │   ├──────────────┤
 │ engine; bearer token│  │ Community · Moderation · Notif.  │──▶│ Redis        │ cache, queues, rate limits, sessions
 └────────────────────┘  └──┬───────────────────────────────┘──▶│ Object store │ S3 / SeaweedFS (dev): documents, uploads, avatars
                            │ Redis queues                       └──────────────┘
                    ┌───────▼──────────────────────────────┐
                    │ Laravel queue workers (Horizon):      │
                    │ emails, notifications, counters,      │
                    │ revision thinning, purge jobs         │
                    │ (P8) apps/music-worker (Node):        │
                    │ server-side import for mobile         │
                    └───────────────────────────────────────┘
```

`apps/music-worker` (Phase 8) consumes jobs that Laravel pushes to the Redis list `music-jobs` and reports back through an internal endpoint (API.md §9). It is a worker process with no database of its own. It runs alphaTab headless in Node: `ScoreLoader` works without a DOM per the alphaTab docs, and running the exporters in Node must be verified when the worker is built.

## 3. Monorepo layout

```
musichub/
├─ apps/
│  ├─ web/               Next.js 16 (App Router, Turbopack)                   [pnpm]
│  ├─ api/               Laravel 13 — standalone Composer project             [composer, NOT in pnpm workspace]
│  ├─ mobile/            Expo app (Phase 8; Q11 resolved: Expo)             [pnpm]
│  │   ├─ modules/       Expo native modules (midi, audio session; native audio if the prototype requires)
│  │   └─ score-view/    Vite build of music-engine (render/playback only) for the ScoreView WebView component
│  └─ music-worker/      Node worker for server-side import (Phase 8)        [pnpm]
├─ packages/
│  ├─ config/            Shared tsconfig, ESLint, Prettier, Vitest presets   (exists, T0.1)
│  ├─ music-model/       MHD types, Zod schema, JSON Schema export, migrations, invariants, IDs,
│  │                     tempo map, timeline (playback order, NoteEvent), shared contracts
│  │                     (PlaybackClock, LiveNoteSource), fixtures. Pure TS.
│  ├─ editor-core/       Commands + inverses, undo/redo, selection, caret, input mapping
│  │                     (tab, notation, piano-roll, MIDI step entry), fret assignment. Pure TS.
│  ├─ music-engine/      alphaTab adapter: import/export, MHD ⇄ Score, render controller,
│  │                     playback controller, audio-anchored clock, WebView bridge protocol.
│  │                     Exports: GP7 (alphaTab's writer); MIDI (own SMF writer, notes
│  │                     from NoteEvents). The ONLY package that imports alphaTab.
│  ├─ midi-engine/       MIDI device access (Web MIDI impl + interface for native impls),
│  │                     input normalisation (chords, sustain), MIDI-out scheduler. No alphaTab.
│  ├─ practice-core/     Practice session state machine (wait mode, loop, hands), performance
│  │                     evaluation (expected vs played, timing windows), scoring, session summaries.
│  │                     Pure TS, input-source agnostic. No courses/lessons in v1 (Q20).
│  ├─ piano-visualizer/  Keyboard geometry + culling (pure) and Canvas 2D painter. No React.
│  ├─ design-tokens/     Token source → CSS variables + TS.
│  ├─ ui/                Web design system: shadcn/ui components (owned source) + Tailwind v4 theme from tokens.
│  └─ api-client/        Generated TS client + types from OpenAPI.
├─ openapi/              openapi.yaml (API contract)
├─ docs/                 adr/, glossary.md, ops/
├─ infra/                docker-compose.yml, Dockerfiles, Caddy/nginx config
├─ spikes/               Throw-away Phase 0 experiments (never imported)
├─ *.md                  Root specification documents
└─ package.json, pnpm-workspace.yaml, turbo.json
```

### 3.1 Dependency rules (enforced by dependency-cruiser in CI from Sprint 1, plus the ESLint alphaTab import ban)

```
music-model        ← every TS package and app
editor-core        → music-model, zustand (vanilla only, no React)
music-engine       → music-model, @coderline/alphatab
midi-engine        → music-model
practice-core      → music-model
piano-visualizer   → music-model
ui                 → design-tokens (no next, no alphaTab, no music-engine; only apps/web imports ui)
design-tokens      → (none: pure, no alphaTab, no music-engine)
apps/web           → all packages above, api-client
apps/mobile        → music-model, practice-core, piano-visualizer (geometry), midi-engine (interfaces; native impl in apps/mobile/modules), design-tokens, api-client
apps/mobile/score-view → music-engine (+ piano-visualizer painter only if MOBILE.md option V1 is chosen)
apps/music-worker  → music-model, music-engine
```

- `music-model`, `editor-core`, `practice-core` and the geometry part of `piano-visualizer` run in Node without a DOM. They are unit-testable and usable in workers and in the React Native JS runtime.
- Packages never import apps; apps never import each other.
- Packages depend on interfaces from `music-model` (`PlaybackClock`, `LiveNoteSource`), not on each other's implementations. `apps/web` wires concrete implementations together.

### 3.2 Why this package split (comparison with alternative names)

An alternative split was proposed: `music-core`, `music-types`, `music-serialization`, `editor-ui`, `editor-commands`, `audio-engine`, `midi-engine`. Decision:

| Proposed | Decision | Reason |
|---|---|---|
| `music-types` + `music-core` + `music-serialization` | **Merged as `music-model`**; subpath exports (`/schema`, `/timeline`, `/migrations`) are planned and decided together later (ADR-0002 A25), and today everything is exported from the package root | Types, schema and migrations change together in every schema version. Separate packages would force lock-step releases with no consumer that needs only one part. Non-TS consumers (Laravel, a possible Swift app) use the generated JSON Schema. |
| `editor-commands` | **`editor-core`** (commands + undo + selection + input mapping) | Selection and input mapping are needed by every command; splitting them gains nothing. |
| `editor-ui` | **Not a package yet.** The studio UI lives in `apps/web/src/features/studio` | It has a single consumer. Mobile will not embed the web editor (MOBILE.md §2). Extract it only if a second web consumer appears. |
| `audio-engine` | **Part of `music-engine`** | In alphaTab, audio (alphaSynth) and rendering share the same API object, Score and MIDI generation. They cannot be separated without re-implementing either side. |
| `midi-engine` | **Adopted** | MIDI devices have nothing to do with alphaTab. The mobile platforms need native implementations behind the same interface. |
| — | **`practice-core` added** | Practice evaluation is a sizeable pure-logic domain (PIANO_VISUALIZER §6) shared by web and mobile. |
| `piano-visualizer`, `api-client` | Adopted as named | — |

### 3.3 Laravel and the JS toolchain

- `apps/api` has `composer.json` / `composer.lock` / `vendor/`. It must **not** have a pnpm-managed `package.json`. Laravel's default Vite/Tailwind frontend scaffold is removed because the API is API-only.
- `pnpm-workspace.yaml` must list `apps/web`, `apps/mobile`, `apps/music-worker` and `packages/*` explicitly, or use `!apps/api`. Done in Sprint 1 (S1-02): the workspace lists members explicitly.
- Turborepo orchestrates JS/TS only. PHP commands run through Composer scripts (`composer lint`, `composer test`) locally and in a separate CI job.
- Shared artefacts that cross the language boundary:
  - `openapi/openapi.yaml`: hand-written contract. Laravel feature tests check response shapes now and validate responses against it from Phase 4; TS codegen consumes it.
  - `packages/music-model/json-schema/mhd-v1.schema.json`: the full MHD v1 JSON Schema, generated from Zod (`createMhdJsonSchema()`) and kept in sync by a `music-model` test (file snapshot; `pnpm --filter @musichub/music-model test -u` regenerates it). Structure only; the invariants are runtime-only. From Phase 4 Laravel validates the envelope against a schema derived from it (`mhd-envelope.schema.json` in `apps/api/resources/schemas/`), and CI fails on drift.

### 3.4 Turborepo pipeline

Tasks `build`, `lint`, `typecheck`, `test`, `test:e2e`, `codegen` (OpenAPI → api-client). The MHD JSON Schema is produced by the `music-model` tests, not by `codegen` (§3.3). `codegen` inputs include `openapi/openapi.yaml`. The configuration already exists from T0.1 (`turbo.json`).

## 4. Web application (apps/web)

- **Rendering strategy:** marketing, community and public composition pages are Server Components (SEO). The studio (`/studio/...`) and the player on public pages are client-only islands. alphaTab is created only in the browser (`useEffect`) and destroyed with `api.destroy()`.
- **Per-frame work never goes through React.** The score cursor (alphaTab), the visualizer and the piano-roll playhead run their own `requestAnimationFrame` loops and read `PlaybackClock`. React state holds only coarse state (playing/paused, bar number at ≤ 10 Hz).
- **alphaTab under Turbopack (Next.js 16 default)**, per the alphaTab docs section "Next.js with Turbopack" (since 1.9.0). ADR‑0004 accepted with documented limitations after spike S1 ([docs/spikes/s1-turbopack.md](docs/spikes/s1-turbopack.md)):
  - Do **not** use `@coderline/alphatab-webpack`; Turbopack runs no webpack plugins. `next build --webpack` stays a documented fallback only.
  - `predev`/`prebuild` run music-engine's `musichub-copy-alphatab-assets public/alphatab`, which copies the files the browser loads by URL (`alphaTab.mjs`, `alphaTab.core.mjs`, the Bravura woff2/woff/otf, `sonivox.sf2`, their licence texts, and alphaTab's `LICENSE` and `LICENSE.header` for `/legal/notices`) from the pinned alphaTab into the versioned, git-ignored `public/alphatab/1.9.0/` (ADR-0004 Addendum 4). `apps/web` has no alphaTab dependency of its own.
  - Settings (set by `createBrowserPlayback` from its `assetBaseUrl`, `/alphatab/1.9.0/`): `core.scriptFile: '/alphatab/1.9.0/alphaTab.mjs'`, `core.fontDirectory: '/alphatab/1.9.0/font/'`, `player.soundFont: '/alphatab/1.9.0/soundfont/sonivox.sf2'` (prefix with `basePath` if used).
  - Confirmed by spike S1: Turbopack bundles and starts the alphaTab workers; the audio worklet loads the core from `public/alphatab/` via `core.scriptFile`. Chromium and Playwright WebKit pass automated checks; Safari and Firefox pass manual checks.
  - Cost: alphaTab ships twice, in the bundle and as `public/alphatab/alphaTab.core.mjs` for the worklet (≈ 2.6 MB, ≈ 0.53 MB gzip for 1.9.0 in the spike build), loaded on the first Play. Cache it long only with versioned URLs or revalidation (ADR‑0004).
  - Production integration (Phase 1, merged, PR #42): `apps/web` imports only `@musichub/music-engine`; `createBrowserPlayback({ container, assetBaseUrl })` creates the alphaTab API and the PlaybackController in a client component loaded with `next/dynamic` and `ssr: false`, and `dispose()` runs on unmount (MUSIC_ENGINE.md §5 *Browser playback*). Turbopack bundles alphaTab's workers also through the workspace package (production build, Playwright Chromium and WebKit).
- **Design tokens** (DESIGN_SYSTEM.md §2, §4; merged, PR #47): the root layout imports `@musichub/design-tokens/tokens.css` and `src/app/globals.css`, which uses only token variables (`--mh-color-…`). `<html data-theme>` is rendered on the server from `src/lib/theme.ts` (light by default, owner decision 2026-12-03: no `prefers-color-scheme`, no stored choice, no toggle; the dark theme through `data-theme="dark"` for explicit use and testing; no flash, no hydration difference). The score container in `/studio/local` is `.score-paper` with `data-theme="light"`: the notation paper is light in both themes (T4), so the paper, the cursor and the selection use light token values. The viewer passes the light notation tokens (`notation.ink`, `notation.inkMuted`, `notation.staffLine`) to `createBrowserPlayback({ notation })`, which sets alphaTab's `display.resources` once at creation (owner decisions Q1–Q4; merged, PR #48); music-engine stays independent of the token package. No runtime re-theming yet; no CSS touches alphaTab's SVG.
- **Shared UI components** (DESIGN_SYSTEM.md §6; `packages/ui` merged, PR #49; first consumer merged, PR #50): `apps/web` → `@musichub/ui` → `@musichub/design-tokens`. The root layout imports, in this order, `@musichub/design-tokens/tokens.css`, `@musichub/ui/styles.css` (the package's compiled, plain CSS from `dist`, which includes its theme mapping and declares the layer order `theme, base, components, utilities`) and `src/app/globals.css`, whose baseline element rules (`a`, `:focus-visible`) are in `@layer base` so the shared components' styles win over them (DESIGN_SYSTEM.md §6 *CSS cascade layers*). The app consumes the built package: no Tailwind or PostCSS setup in `apps/web`, no `transpilePackages`, no import of the package's sources. Only `/studio/local` uses it so far (Play primary, Pause and Stop secondary, size sm); every other control is unchanged. dependency-cruiser `ui-only-consumed-by-web` forbids any other package or app to import `packages/ui` (it needs the package built: `@musichub/ui` resolves to `packages/ui/dist`).
- **State:**
  - Server state: TanStack Query (generated client).
  - Studio/editor state: a **Zustand** store created in `editor-core` with `zustand/vanilla`, so it works without React in tests and in React Native. It holds the document, selection, undo/redo stacks and panel state. `apps/web` binds it with `useStore(store, selector)`. Every document mutation goes through `editor-core` commands; components never `set()` document data directly.
  - Per-frame playback data (clock time, active notes) is **not** stored in Zustand or React state (§4, second bullet).
  - Forms: React Hook Form + Zod resolver.
- **Local persistence:** IndexedDB stores the working document and the unsynced command log per composition. A Web Lock (`navigator.locks`) per composition allows one editing tab; other tabs open read-only.
- **Routes (initial):** `/` · `/explore` · `/c/[slug]` · `/u/[username]` · `/library` · `/studio/new` · `/studio/[compositionId]` · `/practice/[compositionId]` · `/settings` · `/auth/*`.
- **`/studio/local`** (owner decision O5, 2026-12-03): an unlinked local-development viewer (`noindex`): open a local file, `importScore` with a client UUIDv7 (`generateDocumentId`), render every track, Play/Pause/Stop, import diagnostics as text. React state holds coarse state only; a 4 Hz timer writes the playback position (and the raw clock state, as `data-*` attributes) into the DOM and sets React state only when the playback state settles on a new value (rare, never per tick), for the status line. Accessibility structure: DESIGN_SYSTEM.md §6 *Studio Local interaction structure* (merged, PR #54). **Guitar Pro download** (ADR-0002 A48; local on `phase1/gp7-export`, not merged): the button calls `exportGp7` of `@musichub/music-engine` on the opened MHD document in the browser (synchronously, one export at a time) and downloads the bytes through a `Blob` object URL that is revoked 30 s after the click or on unmount; nothing is uploaded or stored, and the app imports no alphaTab. The export pipeline (MUSIC_ENGINE.md §4.4) stays inside `music-engine`: the Render Score is its only music source, the Playback Score's channel policy is metadata, and `toAlphaTab` and the serializer stay internal. Not a public release: `/legal/notices` and the attribution test must exist before any build is shown to users.
- **`/legal/notices`** (owner decisions N1–N3, 2026-12-03; merged, PR #44): a static server page with the third-party notices for alphaTab 1.9.0 (MPL-2.0: its `LICENSE` and, separately, `LICENSE.header`), Bravura (SIL OFL 1.1: `Bravura-OFL.txt`) and the SONiVOX SoundFont (Apache-2.0: the notice file `soundfont/LICENSE`, then the full Apache License 2.0 text). **Source of truth:** the files music-engine's asset copy takes from the pinned alphaTab package (`public/alphatab/1.9.0/`); the page reads them at build time and fails the build when one is missing; nothing is retyped. The pinned package ships the SONiVOX Apache-2.0 *notice*, not the full Apache License text, so the canonical text published by the Apache Software Foundation (<https://www.apache.org/licenses/LICENSE-2.0.txt>, retrieved 2026-12-02 UTC) is vendored unchanged at `apps/web/public/licenses/LICENSE-2.0.txt` (served at `/licenses/LICENSE-2.0.txt`, provenance and SHA-256 in `public/licenses/SOURCES.md`, owner decision 2026-12-03) and shown as its own block after the SONiVOX notice; nothing is fetched at build or run time. Not linked from `/studio/local` yet; not legal advice or a legal sign-off. Plain English (N2): DESIGN_SYSTEM.md §8 asks for every string through `next-intl`, while ROADMAP.md schedules the Ukrainian translation for Phase 7 and no i18n framework is set up yet; this page, like `/` and `/studio/local`, does not follow §8 yet.
- **Attribution check** (N3): `apps/web/e2e/support/attribution.ts` finds alphaTab's "♪ alphaTab.net" outlines in the rendered SVG (the closed sub-paths of a staff-line path that are not staff lines), maps them to page coordinates and requires them to be displayed, inside every clipping box (the SVG viewport and every `overflow` ancestor), inside the viewer and not covered (`elementFromPoint`). `apps/web/e2e/attribution.spec.ts` runs it on an original 12-bar fixture in Playwright Chromium, Firefox and WebKit, attaches screenshots, and has negative controls (a clipping viewer, a covering element). Both app themes: the dark run sets the app's dark theme before the score opens and checks the mark on the light notation paper of T4 (staff-line token, ≥ 3:1; owner decision 2026-12-17, ADR-0002 A58).

## 5. API application (apps/api)

Laravel modular structure (`app/Modules/<Module>/{Http,Models,Actions,Policies,Jobs,Events}`):

| Module | Responsibility |
|---|---|
| Identity | Registration, login, Sanctum (SPA cookie for web, bearer tokens for mobile), password reset, email verification, profile, avatar, blocks |
| Library | Composition metadata, folders, tags, search, trash |
| Documents | Revisions, blob storage, sync/conflicts, uploads (original files), import jobs (P8) |
| Community | Publishing, explore/feed, likes, comments, follows |
| Moderation | Reports, hide/remove, suspensions |
| Practice | Private practice sessions, progress, goals; idempotent batch upload; export/delete (API.md §7a). A future Learning module (courses/lessons, post‑v1, Q20) will reference practice data via `source`/`source_ref`; it is not created in v1 |
| Notifications | Database + email notifications |

Rules:
- Thin controllers → Action classes. Form Requests for validation, Policies for authorisation, API Resources for output (camelCase).
- Counters (likes, comments, followers) are denormalised and updated in the same transaction as the source row.
- The API never computes musical data. It reads `meta.title`/`meta.artist` from the document JSON and accepts client-computed `derived` metadata (API.md §5).

## 6. Cloud synchronization

**Model:** each composition has a linear revision history of full document snapshots.

1. Load: `GET /compositions/{id}/document` returns the document, the `revision` number and an `ETag`.
2. Edit locally. Every change is persisted to IndexedDB within ≤ 2 s (draft + command log). Undo/redo history is kept in memory and in the local command log; it is not synced.
3. Save: `PUT /compositions/{id}/document` with `If-Match: "<baseRevision>"` and body `{ document, derived, kind }`.
4. The server stores revision n+1 if head == base (`201`). Otherwise it returns `409 Conflict` with head metadata. A body identical to the head (same SHA‑256) returns `200` without a new revision.
5. On conflict the client offers *Reload theirs* · *Overwrite (`?force=true`)* · *Save mine as a copy*. No automatic merge in v1.
6. **Autosave to server:** after 30 s without changes, at most every 2 min during continuous editing, on explicit save (Ctrl/Cmd+S → `kind: manual`) and on page hide (`visibilitychange`, best effort). Offline: queue locally and retry with backoff. On reconnect, push with the stored base revision, so conflicts surface normally.
7. **Revision kinds:** `autosave`, `manual`, `restore`, `import`, `create`. Thinning job: keep all for 24 h; then one autosave per hour for 30 days; then one per day. `manual`, `restore`, `import`, `create` and named revisions are never thinned.
8. Snapshots are stored gzip-compressed in object storage. PostgreSQL keeps metadata and the SHA‑256.

Rationale: full snapshots are simple, debuggable and sufficient for single-author editing. Command-log or CRDT sync is a later option and requires an ADR.

## 6a. Practice data synchronization (Q16)

1. `practice-core` produces a `PracticeSession` summary when a session ends (or after 30 min of activity, or on page hide). The summary contains aggregates only: no audio and no MIDI event stream.
2. The client writes it to a local outbox: IndexedDB on web, SQLite on mobile. This works offline and before the user has an account. Local progress is computed from the outbox for instant display.
3. When signed in, online and `syncEnabled`, the outbox is flushed via `POST /me/practice/sessions:batch`, with retry and backoff. Client-generated UUIDv7 ids make this idempotent.
4. The server appends sessions and updates `practice_progress` in one transaction. Goals sync with last-write-wins plus tombstones; the resume position is last-write-wins.
5. On another device, the client fetches progress, goals and the resume position. The result is "practised on desktop yesterday, continue on the phone today".
6. Sync off: nothing is uploaded and local data stays. The user can separately delete server data (`DELETE /me/practice`) and export it (`GET /me/practice/export`).
7. Local sessions recorded before sign-in are offered for upload after the first sign-in (opt-in prompt).

## 7. Security

- Sanctum SPA auth (HttpOnly cookie + CSRF) for web: web and API must share a registrable domain (e.g. `app.example.com` + `api.example.com`) or `/api` is proxied through the web host (risk R19). Personal access tokens with abilities for mobile.
- Rate limits in Redis (API.md §10). Access levels guest / signed-in / verified email follow API.md §1.1, implemented as a `verified` middleware on content-creating routes plus Policies. Anti-spam rules follow API.md §10.1.
- Uploads: size limit (20 MB), extension + magic-byte check, stored as opaque blobs. In v1 the server never parses them; parsing happens client-side. From Phase 8 they are parsed only in `music-worker` with timeouts and memory limits.
- Private compositions are never exposed via public endpoints; policy tests cover every endpoint. `404` is returned for resources the caller may not see.
- Comments are plain text. No user HTML is rendered.
- Practice data is private (owner-only `/me/practice/*` endpoints, Policies) and is never joined into community queries.
- Secrets only via environment variables; `.env` is never committed.

## 8. Environments & deployment

| Env | Composition |
|---|---|
| Local | `infra/docker-compose.yml`: postgres 18 (host port 54320), redis 8, mailpit; SeaweedFS single node (S3 on 8333, ADR-0007) with an idempotent bucket bootstrap (`seaweedfs-init`). An optional `full` profile with `api` (php-fpm + Caddy) and `horizon` containers is deferred to Phase 4. Laravel runs on the host with PHP 8.4 (`php84` on Herd). Developers may run Laravel via Herd/`php artisan serve` instead. `pnpm dev` runs Next.js on the host. |
| CI | GitHub Actions. JS job: pnpm + turbo lint/typecheck/test/build. PHP job: Composer, Pint, Larastan, Pest with postgres + redis services. Playwright e2e after the JS job: one job per browser (Chromium, Firefox, WebKit), each running every spec, and one job for the UI component tests and spike S1. |
| Staging/Prod | Same images. Single host with Docker Compose or managed services (Q7). CDN for `/alphatab/*` and the SoundFont. Managed S3 in prod; SeaweedFS (Apache-2.0) only for local development and CI (ADR-0007). |

Observability: structured JSON logs, Sentry (web + api), basic metrics (queue depth, failed jobs, client-reported render/playback errors).

## 9. Architecture decision records

Record decisions and deviations as `docs/adr/NNNN-title.md` (context, decision, consequences). Initial ADRs (Sprint 1 task S1-13):

1. ADR‑0001 Modular monolith; Laravel as a standalone Composer project; Node worker only for music processing.
2. ADR‑0002 Own canonical document model (MHD) instead of alphaTab `Score`/JSON.
3. ADR‑0003 Snapshot revisions + optimistic concurrency for sync.
4. ADR‑0004 alphaTab integration under Turbopack (accepted with documented limitations after spike S1).
5. ADR‑0005 Mobile: Expo + React Native, native-first. WebView only for notation (`ScoreView`). Audio/visualizer placement is decided by the mobile prototype (MOBILE.md §6, ROADMAP Phase 2M).
