# Audit: next shared UI component (2026-12-07)

Audit and plan only: nothing in this report is implemented. Branch `audit/ui-next-component`, from `main` at `aa451a3` (merge of PR #50, the first `@musichub/ui` consumer). Sources: the repository at that commit; measurements were taken by the agent on 2026-12-07 in Playwright Chromium and Playwright WebKit (not Safari) and with the WCAG 2.x contrast formula on the token values. Nothing here is a WCAG audit or a compliance claim.

## Post-audit update (2026-12-07)

Added after the audit; everything below this section is unchanged and remains the snapshot of `aa451a3`. This note records what PR #51 (`9412a15`, merged into `main` as `60a955f` on 2026-12-07) changed. It is not a fresh audit: only the files PR #51 touched and the three status references listed below were re-checked against `main` at `60a955f`.

**Resolved by PR #51 (the cascade-layer fix):**

- The `<Button asChild><a>` link-colour defect (§0, §5.1) is fixed. In both themes the link-button's label now equals its variant's foreground token (primary 1.00:1 before, 6.16:1 light and 7.83:1 dark after; Playwright Chromium and WebKit, WCAG 2.x formula on computed colours).
- `packages/ui/src/styles.css` now declares `@layer theme, base, components, utilities;`. The compiled CSS previously declared no `base` layer, so an app rule in `@layer base` alone would have been created after `utilities` and still won; the declaration in the package was needed in addition to the app change that §5.1 option (a) describes.
- `apps/web/src/app/globals.css` now keeps its `a` and `:focus-visible` rules in `@layer base`, below the package's utilities. The global focus ring still has the same values as the Button's (§3 *Global focus ring* row), but the Button's own ring now wins where both apply. In the §2 inventory, the `globals.css` row's "unlayered" therefore applies only to the remaining rules (`color-scheme`, `body`, `.score-paper*`, `.viewer-error`).
- `apps/web/e2e/ui-cascade.spec.ts` covers what §5.2 listed as a test gap: `<Button asChild><a>` on the production build in both themes (variant colours, label and background differing, contrast, the Button's focus ring), ordinary app links keeping the global link colour and focus ring, and the layer order of the served CSS. `packages/ui/src/package.test.ts` checks the compiled layer order.
- `ARCHITECTURE.md` §4 (*Shared UI components*) and the `DESIGN_SYSTEM.md` §6 *Consumers* paragraph were updated (first consumer merged, PR #50; the layer relationship documented).
- The remediation approach (§5.1, §10 item 5) is decided and implemented as described above; §5.1's list of options is kept as written.

**Still stale on `main` at `60a955f`** (the remaining §5.3 items; not fixed in this documentation PR):

- `AGENTS.md`, status line: the first consumer is still "in progress (local: …)".
- `DESIGN_SYSTEM.md` §2, line 36: the first consumer is still "local on `phase1/web-ui-first-consumer`, not merged".
- `ROADMAP.md` §Phase 1 status, line 218: the first consumer is still "implemented locally on branch `phase1/web-ui-first-consumer`, not reviewed or merged".

**Unchanged by PR #51:** the UI inventory (§2, except the `globals.css` row as noted above), the reusable patterns and candidates (§3 except the focus-ring note above, §4), the Alert recommendation, its integration target, proposed API, styling responsibilities, tests and contrast figures (§7), the dependency and architecture impact (§8), the dependency boundaries (§1, `.dependency-cruiser.cjs` untouched by PR #51), and the open decisions §10 items 1–4 and 6.

## Post-audit update 2 (2026-12-07): Alert and the `/studio/local` accessibility pass

Added after the audit, like the update above; the original sections stay the snapshot of `aa451a3`. It reconciles the findings with PR #53 (the Alert, merged) and the `/studio/local` accessibility and interaction pass (branch `phase1/studio-local-accessibility`, not merged when this note was written). Not a fresh audit.

| Finding (section) | Status |
|---|---|
| Recommended Alert (§7) | Implemented and used for the `/studio/local` error (PR #53); danger keeps `--destructive`, the theme gained `--info`, `--success`, `--warning` |
| Clock `<output>` without a programmatic label (§2, §5.4) | Resolved: the position is a `role="timer"` labelled "Playback position" (not announced on updates); there is no `<output>` |
| Status line shows internal state words (§2, §5.4) | Resolved: plain sentences in one polite `role="status"` line; the state stays in `data-state` |
| Disabled transport has no reason (§5.4) | Resolved: a visible hint describes the labelled "Playback controls" group while no score is ready |
| File input labelled by wrapping only (§2) | Improved: `<label for>`, a visible description of the accepted formats, the error added to the description while shown |
| Loader and status line share a test id (§5.4) | Unchanged: the "Starting…" placeholder keeps `data-testid="viewer-status"` (not a live region) |
| Import diagnostics show severity as a word only (§5.4) | Unchanged |
| Stale status references (§5.3) | Corrected on the accessibility branch (AGENTS.md, DESIGN_SYSTEM.md §2, ROADMAP.md) |
| Screen readers, Safari, Firefox not tested (§5.4) | Unchanged: the new checks are DOM and accessibility-tree assertions in Playwright Chromium and WebKit only |
| Page text in the browser's default font (§5.2) | Unchanged (fonts deferred, U7) |

## 0. Summary

- The application UI is small: three routes, one client component with interactive controls (`/studio/local`), and three shared Buttons. Most patterns occur once.
- **Recommended next task (one):** a shared **`Alert`** (inline status message) in `packages/ui`, first used for the load/import error of `/studio/local` (today `<p role="alert" className="viewer-error">`). It is the only candidate with a current consumer, a stable API, existing tokens (`status.*`) and no new dependency. Its evidence is thin (one consumer today, near-term ones in the Phase 1 view mode), and it is not in the DESIGN_SYSTEM.md §6 primitive list: the owner must accept both before it is built (§10).
- **Defect found (report only, not fixed, §5.1):** unlayered app CSS in `apps/web/src/app/globals.css` overrides the package's layered utilities. Measured: a `<Button asChild><a>` in the app takes the link colour as its label colour; on the primary variant the label equals the background (1:1). No current screen renders it; the Button tests did not catch it.
- **Stale documentation (report only, §5.3):** AGENTS.md, ARCHITECTURE.md §4, DESIGN_SYSTEM.md §2 and §6 and ROADMAP.md still describe the first consumer as "local, not merged"; PR #50 merged it.

## 1. Preflight

| Item | Result |
|---|---|
| Working tree | clean before branching |
| `main` | `aa451a37f26ba764ea3b97d670c95f7177ab0c8f` (Merge PR #50) |
| Audit branch | `audit/ui-next-component` |
| `packages/ui` public API | `Button`, `buttonVariants`, `cn`, types `ButtonProps`, `ButtonVariant`, `ButtonSize`; exports `.`, `./styles.css`, `./theme.css` (dist only) |
| Boundaries (`.dependency-cruiser.cjs`) | `ui-only-depends-on-design-tokens`, `ui-no-next`, `ui-only-consumed-by-web` (only `apps/web` may import `packages/ui`; `packages/ui/dist` kept in the graph as leaf modules), `design-tokens-is-a-leaf`, `alphatab-only-in-music-engine`; consistent with ARCHITECTURE.md §3.1 |
| `apps/web` CSS | `layout.tsx` imports `tokens.css`, `@musichub/ui/styles.css`, `globals.css`; no Tailwind or PostCSS setup |

## 2. Current UI inventory (`apps/web`)

| Route / file | Element | Use | Styling | Tokens | Notes |
|---|---|---|---|---|---|
| `/` — `src/app/page.tsx` | `<h1>`, `<p data-testid="api-health">API: ok\|unavailable</p>`, schema version text | dev status page | browser defaults + `body` colours | yes (via `body`) | status as plain text, no live region; the value word carries the meaning |
| `/studio/local` — `page.tsx` | `<main><h1>` | page shell | browser defaults | — | |
| `local-viewer-loader.tsx` | `<p data-testid="viewer-status">Starting…</p>` | loading placeholder (`next/dynamic`) | defaults | — | same test id as the status line it is replaced by |
| `local-viewer.tsx` | `<label>Score file <input type="file"></label>` | open a local file | UA file control (`color-scheme` follows the theme) | partly (UA) | labelled by wrapping; only form control in the app |
| `local-viewer.tsx` | `<p role="status" data-testid="viewer-status">{status}</p>` | viewer state | defaults | via `body` | shows raw state words (`idle`, `importing`, `loading`, `ready`, `failed`) |
| `local-viewer.tsx` | `<p role="alert" className="viewer-error">` | import / start / load error | `.viewer-error { color: status.danger }` | yes | **only error message in the app**; conditional, so it is announced on insertion (screen readers not tested) |
| `local-viewer.tsx` | `Button` × 3 (Play primary; Pause, Stop secondary; `sm`) | transport | `@musichub/ui` | yes | disabled until `ready` |
| `local-viewer.tsx` | `Clock: <output data-testid="clock-state">` | clock state, written by a 4 Hz timer | defaults | via `body` | the `<output>` has no accessible name of its own (visible "Clock:" text is not associated) |
| `local-viewer.tsx` | `<ol aria-label="Tracks">` | track names | defaults | — | |
| `local-viewer.tsx` | `<details><summary>Import notes (n)</summary><ul>` | import diagnostics as text | defaults; global focus ring | — | severities are in the text (`warning …`), not visualised |
| `local-viewer.tsx` | `<div className="score-paper" data-theme="light">` | alphaTab container | paper, cursor, selection rules in `globals.css` | yes | application-specific (notation) |
| `/legal/notices` — `src/app/legal/notices/page.tsx` | `<nav aria-label="Notices">` list of in-page links; `<section>`/`<dl>`/`<article>`; `<pre style={{whiteSpace, overflowWrap}}>` | licence texts | defaults; global `a` colour | links yes | static, server-rendered; the only inline style in the app |
| `src/app/globals.css` | `body`, `a`, `:focus-visible`, `.score-paper*`, `.viewer-error` | global styles | token variables only, no colour literals | yes | unlayered (see §5.1) |

Not present: text inputs, selects, checkboxes, switches, sliders, dialogs, menus, tooltips, toasts, tabs, icons, navigation between routes (no links between `/`, `/studio/local` and `/legal/notices`), a layout shell, empty states, skeletons.

## 3. Reusable patterns found

| Pattern | Occurrences | Repeated? | Verdict |
|---|---|---|---|
| Transport buttons | 3 (one group) | yes | already the shared Button |
| Status / feedback text | error `role="alert"` (1), viewer state `role="status"` (1), loader text (1), API health (1, other route) | the responsibility repeats; only the error is a *message* | candidate (§4 A) |
| Global focus ring (`:focus-visible`) | all focusable elements | yes | already token-based in `globals.css`; duplicates the Button's ring (§5.1) |
| Link colour (`a`) | notices page, nav | yes | global rule, token-based; no component needed |
| File picker | 1 | no | app-specific for now (§4 C) |
| Disclosure (`details`) | 1 | no | keep native |
| Definition list / licence sections | 1 page | no | page-specific |

## 4. Candidates and their consumers

| | Candidate | Current consumers | Near-term consumers (ROADMAP.md Phase 1 view mode, DESIGN_SYSTEM.md §6–7) | API stability | Tokens | New dependency | Where it belongs |
|---|---|---|---|---|---|---|---|
| A | **Alert** (inline status message: info, success, warning, danger) | `/studio/local` error (1); possibly the home API status | load/import failures, import warnings (S4 findings), playback start errors, later form errors (Phase 4) | high: tone + content + role | `status.*`, `bg.surface`, `text.*` exist | none (shadcn's Alert is plain markup) | `packages/ui` |
| B | IconButton | 0 | transport, toolbar, mixer | medium: needs icon set and label rules | yes | **lucide-react** (approved in PROJECT_SPEC.md §5.1, not installed) | `packages/ui` |
| C | File picker / drop zone | 1 (`/studio/local`) | "open a local file (drag & drop)" | low: drag-and-drop behaviour, accepted types and error reporting not designed | partly | none | `apps/web` (studio feature) until a second consumer |
| D | Toggle / Switch / Checkbox | 0 | track visibility, metronome, count-in, mute/solo | medium | yes | Radix packages (not approved individually) | `packages/ui` |
| E | Slider | 0 | speed, zoom, volume, pan | medium | yes | `@radix-ui/react-slider` (new) | `packages/ui` |
| F | Input / Select | 0 | layout mode, zoom (select); text inputs only in later phases | medium | yes | Radix Select (new) | `packages/ui` |
| G | Status text of the viewer (`role="status"`) | 1 | status bar (§7) | low: it shows internal state words; copy and design undecided | via `body` | none | `apps/web` |

## 5. Findings

### 5.1 Defect: app CSS overrides the package utilities (report only)

`@musichub/ui/styles.css` puts every utility in `@layer utilities`; `apps/web/src/app/globals.css` is unlayered. By the cascade rules, unlayered declarations win over layered ones whatever the order, so the app's element rules override the Button wherever they overlap.

Measured (2026-12-07; `tokens.css` + compiled `styles.css` + `globals.css`, a page rendering `buttonVariants(...)` classes on `<a href>` and on `<button>`; Playwright Chromium and WebKit, identical results):

| Theme | Element | Label colour | Background | Expected label |
|---|---|---|---|---|
| light | primary `<a>` | `#4B4FD8` (`link.default`) | `#4B4FD8` | `#FFFFFF` (1:1 instead of 6.16:1) |
| light | secondary `<a>` | `#4B4FD8` | `#F6F7F9` | `#16191F` |
| light | danger `<a>` | `#4B4FD8` | `#C4302B` | `#FFFFFF` |
| dark | primary `<a>` | `#9A9DFF` | `#9A9DFF` | `#0E1014` (1:1) |
| light / dark | primary `<button>` | correct | correct | — |

- Affected API: `Button asChild` with an `<a>` (README example), in `apps/web` only. No screen uses it today, so no user-visible defect yet.
- The global `:focus-visible` rule also overrides the Button's ring; the values are identical today, so nothing is visible, but a future change in either place would silently lose.
- Why tests missed it: the Storybook preview has no app-level `a` rule, and the app tests use `<button>` only.
- Possible fixes (owner decision; not part of the recommended task): (a) put `globals.css` element rules in a cascade layer declared before the package's layers; (b) scope the app rules (`a:not([data-variant])`); (c) ship the package utilities unlayered. (a) keeps the package unchanged and is the smallest; it changes app CSS, so it needs approval.

### 5.2 Button integration

| Check | Result |
|---|---|
| API sufficient for `/studio/local` | yes: variant, size, `disabled`, `onClick`, `type="button"` default; no change needed |
| Compiled CSS consumption | correct: served from `dist`, no Tailwind in the app (`e2e/ui-button.spec.ts`, `src/lib/ui-package.test.ts`) |
| Theme mapping | consistent: computed colours equal the tokens in both themes (e2e) |
| Storybook | documents variants, sizes, both themes, keyboard, disabled, `asChild`, `className`; no docs page or prop table (no docs addon; adding one is out of scope) |
| Tests | keyboard, focus, disabled, themes, contrast in the package and in the app; **gap:** `asChild` under app CSS (§5.1) |
| Limitation seen in real use | `className` overrides work only with `ui:` classes already in the compiled CSS: `apps/web` has no Tailwind, so `className="ui:px-6"` has no effect there. Document it; no API change proposed |
| Limitation seen in real use | typography: the page text uses the browser default (serif) font, the Button the system sans-serif stack; `globals.css` sets no font family (DESIGN_SYSTEM.md §3 names Inter, deferred, U7) |

### 5.3 Stale documentation (report only)

PR #50 merged the first consumer, but these still say "local on `phase1/web-ui-first-consumer`, not merged" (outside changelog entries): AGENTS.md status line, ARCHITECTURE.md §4 *Shared UI components*, DESIGN_SYSTEM.md §2 (approved-architecture paragraph) and §6 *Consumers*, ROADMAP.md §Phase 1 status. Correcting them is a separate docs task.

### 5.4 Accessibility and design-system gaps

Measured (token values, WCAG 2.x formula; the computed colours equal the tokens in the e2e tests):

| Pair | Light | Dark |
|---|---|---|
| `status.danger` text on `bg.canvas` (viewer error) | 5.52 | 7.55 |
| `status.danger` / `warning` / `success` / `info` on `bg.surface` | 5.15 / 5.53 / 4.74 / 5.75 | 6.90 / 8.95 / 7.64 / 7.16 |
| `text.default` on `bg.surface` | 16.42 | 14.57 |
| `bg.surface` against `bg.canvas` | 1.07 | 1.09 |
| Button labels, borders, focus ring | see `e2e/ui-button.spec.ts` (Play 6.16 / 7.83; Pause, Stop 16.42 / 14.57; border 3.61 / 4.00; ring 6.16 / 7.83) | |

Gaps (unverified requirements unless stated):

- Keyboard and focus: every control is a native element; the global focus ring applies (measured for the file input and the Buttons). The `<output>` clock has no programmatic label.
- Disabled: Buttons are dimmed and inert (measured); there is no text explaining why they are disabled (acceptable for a dev viewer).
- Semantics: the viewer status shows internal state words; the loader and the status line share a test id; screen-reader announcements of `role="status"` / `role="alert"` are not tested in any assistive technology.
- Non-colour cues: the viewer error carries its meaning in text (colour is additional). Import diagnostics show severity as a word only.
- A surface-coloured container is not distinguishable from the canvas by colour (1.07 / 1.09): any boxed component needs a border or another cue.
- No visual-regression baselines (DESIGN_SYSTEM.md §6 asks for them; deferred), no assistive-technology test, no Safari or Firefox run.

## 6. Comparison of the strongest candidates

| Criterion | A Alert | B IconButton | C File picker | D Toggle/Switch |
|---|---|---|---|---|
| 1 Real usage now | 1 consumer | 0 | 1 | 0 |
| 2 Reuse across screens / near term | high (every error and warning path) | high (transport, toolbars) | low (one studio entry point) | high (track list, metronome) |
| 3 Stable API | yes | depends on icon decision | no (drag and drop undesigned) | yes, but variants (toggle vs switch vs checkbox) undecided |
| 4 Token fit | `status.*` ready | ready | partial (UA control) | ready |
| 5 Small scope | yes (markup + CSS + stories) | small, plus an icon dependency | medium | medium (Radix, states) |
| 6 No new dependency | yes | no (lucide-react) | yes | no (Radix) |
| 7 No premature abstraction | acceptable: one consumer, clear repeated responsibility | premature: no icons in the app | premature: one consumer, open design | premature: no consumer |

## 7. Recommendation: one next task

**Build `Alert` in `packages/ui` and use it for the `/studio/local` error message.**

Justification: it is the only candidate with a current consumer, a clear and stable responsibility (an inline message with a tone and a live-region role), existing semantic tokens with measured contrast, no new dependency, and a small test surface. It removes the app-specific `.viewer-error` rule and moves status colours behind the shared theme mapping. IconButton, toggles and sliders have more future value but no consumer yet and need new dependencies; they should wait for the Phase 1 view-mode transport and track-list work that will use them.

### 7.1 Smallest integration target

`apps/web/src/app/studio/local/local-viewer.tsx`: replace

```tsx
<p data-testid="viewer-error" role="alert" className="viewer-error">{error}</p>
```

with `<Alert variant="danger" data-testid="viewer-error">{error}</Alert>`, keeping `role="alert"`, the test id, the text and the condition; remove `.viewer-error` from `globals.css`. Nothing else on the page changes (status line, loader, API health and diagnostics stay as they are).

### 7.2 Proposed public API (for approval)

```ts
type AlertVariant = 'info' | 'success' | 'warning' | 'danger';
type AlertProps = ComponentProps<'div'> & {
  variant?: AlertVariant;   // default 'info'
  title?: ReactNode;        // optional visible heading, rendered before the body
};
```

- Renders a `<div>` with `data-variant`; `role` defaults to `alert` for `danger` and `status` for the others; a `role` passed by the caller replaces the default. Children are the message.
- No icon (no dependency), no dismiss button, no actions, no `asChild`; these are later decisions.
- Server-compatible like Button (no state, effects or browser APIs).

### 7.3 Styling responsibilities

- Package: background `bg.surface`, body text `text.default`, a 4 px inline-start border in the variant's status colour (the boundary cue, ≥ 3:1 on the canvas: 5.08–6.16 light, 7.55–9.78 dark), title text in the status colour (≥ 4.5:1 on `bg.surface`: 4.74–5.75 light, 6.90–8.95 dark), radius `md`, padding 12/16 px, system font stack, no preflight.
- Theme mapping (`theme.css`): new shadcn-style names for the status colours (`--info`, `--success`, `--warning`; `--destructive` exists) onto `--mh-color-status-*`. This extends the U4 mapping and needs approval.
- App: only placement; no colour or font rules.

### 7.4 Required tests and Storybook coverage

- Stories: each variant with and without a title, light and dark, nested theme, long text wrapping, a link inside the message.
- Story play tests (Vitest Browser, Playwright Chromium and WebKit): computed colours equal the tokens per variant and theme; title and body contrast ≥ 4.5:1 and border ≥ 3:1 measured; default roles (`alert` / `status`) and override; `data-variant`.
- Package Node checks: the new classes are in the compiled CSS, no colour literals, theme mapping uses existing token variables.
- App: `studio-local.spec.ts` keeps passing unchanged (`viewer-error` text, `role="alert"`); one e2e check in both themes that the error is the shared Alert with token colours; `ui-package.test.ts` unchanged.
- Not added: axe, Testing Library, visual-regression baselines, assistive-technology tests.

## 8. Dependency and architecture impact

- No new dependency, no lockfile change expected.
- `packages/ui` → `design-tokens` only; `apps/web` stays the only consumer; dependency-cruiser rules unchanged.
- No change to music-engine, music-model, playback or alphaTab; no change to token values; light default and explicit `data-theme` unchanged.

## 9. Exclusions

Not part of the recommended task: IconButton and any icon library, toggles, switches, checkboxes, sliders, inputs, selects, dialogs, toasts, the status bar, a file drop zone, the viewer status line and loader, the API health text, the §5.1 cascade-layer fix, the §5.3 docs corrections, fonts, visual-regression infrastructure, Storybook addons, any Phase 2 (Piano Visualizer, practice) component, any other screen.

## 10. Unresolved decisions (owner)

1. Accept `Alert` as a primitive: it is not in the DESIGN_SYSTEM.md §6 list (which names Toast, EmptyState, Badge, but no inline message). Name: `Alert` (shadcn's name) or `InlineMessage` (avoids confusion with `role="alert"`).
2. Accept one current consumer as enough evidence, or defer all new primitives until the view-mode transport and track list exist.
3. Extend the theme mapping with `--info`, `--success`, `--warning`.
4. Default roles per variant (proposed: `danger` → `alert`, others → `status`).
5. The §5.1 cascade conflict: which fix, and whether it precedes this task (it does not block Alert, but it affects any `asChild` link and any future overlap).
6. The §5.3 stale-documentation correction as its own docs task.
