# MusicHub — Design System

> Status: Draft v0.2 (audited 2026‑11‑21) — awaiting approval. Packages: `design-tokens` (source of truth), `ui` (web React components). Mobile consumes tokens (MOBILE.md §7).
> **Changelog v0.2:** added practice feedback tokens, the Practice view and the license column reference (PROJECT_SPEC §5.1).
>
> **Changelog v0.2.19:** §6 *Studio Local*: the status line shows a playback state only after Play on the open score (F-2: a replacement right after Stop could read "Stopped <new file>."); §4.1: the provisional app icon (`favicon.ico`) drawn from the accent token. Branch `phase1/studio-favicon-status`, not merged.
>
> **Changelog v0.2.18:** §6 *Studio Local*: overlapping file opens follow "latest request wins": the newest file decides, an older result never changes the Studio, and a failure brings the last committed score back; while no score is committed or loading the score area is hidden (local on `phase1/studio-replacement-race`, not merged).
>
> **Changelog v0.2.17:** §6 *Studio Local*: the "MusicHub file" group (*Download MusicHub file*, *Save as copy*) with its visible description, the file hint names MusicHub files, a file that cannot be opened (any format) keeps an open score and its session state, and the download buttons are `aria-disabled` (not `disabled`) while a download runs so focus stays on the pressed button (local on `phase1/studio-mhd-integration`, not merged).
>
> **Changelog v0.2.16:** §6 *Studio Local*: "New composition…" on the "Score file" label line, with its template dialog (local on `phase1/composition-templates`, not merged).
>
> **Changelog v0.2.15:** §6 *Studio Local*: the "Download alphaTex file" action beside the Guitar Pro download, in one labelled group (local on `phase1/alphatex-export`, not merged).
>
> **Changelog v0.2.14:** §6 *Studio view mode*: the Studio layout of `/studio/local` (transport with speed, volume, metronome, count-in; position, seek and bar navigation; tracks with visibility, order, selection and mixer; view with layout and zoom; A-B loop; drop to open), its keyboard and theme rules (branch `phase1/studio-view-mode`, not merged).
>
> **Changelog v0.2.13:** §6 *Studio Local*: the playback Alert (no sound after Play, the sound stopped, the player refused), the status line never says "Playing" while no sound comes, and fixed texts for a player that cannot be prepared and a browser without Web Audio (local on `phase1/playback-readiness`, not merged).
>
> **Changelog v0.2.12:** §6 *Studio Local*: the "Download Guitar Pro file" action and its result Alert (local on `phase1/gp7-export`, not merged); the accessibility pass merged (PR #54).
>
> **Changelog v0.2.11:** §6: *Studio Local interaction structure*: the labelled and described file input, one polite status line in plain sentences, the danger Alert for errors, the labelled playback group with a visible disabled reason, the playback position as a `role="timer"` (local on `phase1/studio-local-accessibility`, not merged). Status corrections: the first consumer (PR #50) and the Alert (PR #53) merged.
>
> **Changelog v0.2.10:** §6: the **Alert** primitive (info, success, warning, danger; optional title; roles `alert` for danger, `status` otherwise, overridable), following the UI audit of 2026-12-07; the status names `--info`, `--success`, `--warning` in the theme mapping (danger stays `--destructive`); first consumer: the `/studio/local` import error (local on `phase1/ui-alert`, not merged). The cascade-layer fix merged (PR #51).
>
> **Changelog v0.2.9:** §6: CSS cascade layers between the app and `packages/ui` (local on `phase1/web-css-cascade-layers`, not merged): the package declares `theme, base, components, utilities`; the app's baseline `a` and `:focus-visible` rules move into `@layer base`, so the shared components win over them (fixes `<Button asChild><a>` taking the link colour). The first consumer merged (PR #50).
>
> **Changelog v0.2.8:** §6: the first consumer of `packages/ui` (local on `phase1/web-ui-first-consumer`, not merged): `apps/web` imports `@musichub/ui/styles.css` after `tokens.css`, and `/studio/local`'s Play, Pause and Stop are the shared Button; no other screen migrated. §2: `packages/ui` merged (PR #49).
>
> **Changelog v0.2.7:** §6: `packages/ui` foundation with the Button and Storybook (owner decisions U1–U8; local on `phase1/ui-foundation`, not merged). §2, §5: the notation colours merged (PR #48).
>
> **Changelog v0.2.6:** §5: the notation colours are applied once, when alphaTab is created, through `createBrowserPlayback`'s `notation` option (owner decisions Q1–Q4, 2026-12-03; local on `phase1/music-engine-apply-theme`, not merged): bar numbers in muted ink, score information in ink, fonts deferred; runtime re-theming (`applyTheme`) is future work. §2 and §4.4: the web integration merged (PR #47).
>
> **Changelog v0.2.5:** §2: the token package merged (PR #46); the web app consumes its CSS (local, `phase1/web-design-token-integration`, not merged). §1.2: light theme by default (owner decision 2026-12-03); no system-preference following, persistence or toggle. §4.4: the cursor and selection opacities set and measured in the web implementation, confirmed by the owner as implementation values (not tokens). §5: the notation paper is a light token context.
>
> **Changelog v0.2.4:** §2: `packages/design-tokens` implemented locally on `phase1/design-tokens-package` (not merged): `tokens.json`, generated `generated/tokens.css` and `src/generated/tokens.ts`, tests; output paths corrected (they were given as `dist/`). No consumer yet.
>
> **Changelog v0.2.3:** §4.4 and §5: how alphaTab 1.9.0 colours the attribution (one path with its bar's staff lines), the global-only use of `display.resources.staffLineColor`, and the PROJECT_SPEC §7 colour exception (owner decision 2026-12-03, Option D). T1–T5 values unchanged.
>
> **Changelog v0.2.2:** Owner decisions T1–T5 (2026-12-03) recorded: provisional accent (§4.1), the 12-slot track palette with one shade per theme and non-colour track identity (§4.2), neutrals (§4.3), status and notation colours (§4.4), the token architecture (§2), accessibility requirements (§4.5); §5 maps staff lines to their own `color.notation.staffLine`. Decisions only: no token package exists yet.
>
> **Changelog v0.2.1:** Q2 resolved. **shadcn/ui** (Tailwind CSS v4 + Radix primitives) is the web component base; React Hook Form for forms; Canvas 2D for visualisations; Three.js not used.
>
> **Approved stack (PROJECT_SPEC §5.1):** shadcn/ui components are generated into `packages/ui` and owned by us (MIT). Tailwind CSS v4 reads the token CSS variables, and Radix supplies accessible behaviour. Mobile uses separate RN components (shadcn/ui is web-only).

## 1. Principles

1. **Tool, not toy.** Dense, calm, professional studio UI; the score and visualizer are the hero, chrome recedes.
2. **Dark-first, light equal.** shadcn/ui theming is mapped to the semantic tokens below (`--background`, `--foreground`, `--primary`… → `color.bg.*`, `color.text.*`, `color.accent.*`). Both themes are first-class; notation paper can stay light inside dark chrome (user setting). **Theme selection (owner decision 2026-12-03): light by default.** The web app renders `<html data-theme="light">` on the server (`apps/web/src/lib/theme.ts`), also without JavaScript; it does not follow `prefers-color-scheme`, stores no choice and has no toggle (the theme becomes a user setting with accounts, DATABASE.md §3, Phase 4). The dark theme is complete in the token CSS and available through `data-theme="dark"` for explicit use and testing.
3. **Keyboard-first in the studio.** Every editor action has a shortcut and a visible focus state.
4. **Original identity.** Do not imitate Guitar Pro's layout, icons or colors.
5. **Tokens only.** Components never hard-code colors, spacing, radii or fonts.

## 2. Token structure

**Approved architecture (owner decision T5, 2026-12-03; merged, PR #46; see `packages/design-tokens/README.md`. Consumers: the web app imports `tokens.css` in its root layout (merged, PR #47) and passes the notation colours to music-engine (merged, PR #48); `packages/ui` uses the tokens through its CSS theme mapping (merged, PR #49; consumed by the web app's `/studio/local` only, merged, PR #50); a runtime `applyTheme` and the Piano Visualizer do not exist yet):** a pure package `packages/design-tokens` with `tokens.json` (W3C Design Tokens format) as the single source → build script emits:

- `generated/tokens.css` (package export `@musichub/design-tokens/tokens.css`) — CSS custom properties with the prefix `--mh-color-` (e.g. `--mh-color-bg-surface`) for `:root`, `[data-theme="dark"]`, `[data-theme="light"]`.
- `src/generated/tokens.ts` (package export `@musichub/design-tokens`, built to `dist/`) — typed object of plain values for React Native and canvas renderers (visualizer, piano roll) and for music-engine's theme adapter.

Consumers: the web app (CSS variables), the future `packages/ui`, music-engine's `applyTheme` (plain values from `tokens.ts`) and the future Piano Visualizer. The token package imports neither alphaTab nor music-engine; only music-engine maps token values to alphaTab. Tailwind v4, shadcn/ui, `packages/ui` and Storybook are separate later tasks.

Tiers:

| Tier | Example | Used by |
|---|---|---|
| Primitive | `color.gray.900`, `space.4`, `radius.md` | tokens only |
| Semantic | `color.bg.surface`, `color.text.muted`, `color.accent.default`, `color.border.subtle`, `color.status.danger` | components |
| Music (domain) | `color.track.1…12`, `color.notation.ink`, `color.notation.paper`, `color.notation.staffLine`, `color.cursor.beat`, `color.selection`; Phase 2: `color.hand.left/right`, `color.key.pressed`, `color.key.live`, `color.practice.correct/early/late/wrong/missed` | studio, visualizer, practice, alphaTab |
| Component | e.g. `color.button.primary.bg` → semantic tokens | `packages/ui` |

## 3. Foundations

| Foundation | Values |
|---|---|
| Spacing | 4 px base: 0, 2, 4, 8, 12, 16, 24, 32, 48, 64 |
| Radius | `sm 4`, `md 8`, `lg 12`, `full` |
| Typography | UI: Inter (variable, OFL); mono (fret entry, timecodes): JetBrains Mono (OFL). Scale 12/13/14/16/20/24/32. Studio default 13 px. |
| Notation font | Bravura (SMuFL, OFL) bundled by alphaTab — do not replace |
| Elevation | 3 levels via shadow + surface tint |
| Motion | 120 ms (micro), 200 ms (panels); `prefers-reduced-motion` respected |
| Breakpoints | `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`. Studio requires ≥ `lg` for editing; below → viewer/player mode |
| Icons | Lucide (ISC) for UI; custom SVG set for music techniques (bend, slide, palm mute…), drawn in-house |

## 4. Color

Owner decisions T1–T4 (2026-12-03). Values are decided; the token package that implements them does not exist yet. Contrast and ΔE figures below are **provisional measurements** from the design-token audit's own script (WCAG 2.x relative luminance; Machado 2009 colour-vision simulation at full severity; CIEDE2000); the implementation's tests must reproduce them before they count as evidence.

### 4.1 Accent (T1, provisional)

| Token | Light | Dark |
|---|---|---|
| `color.accent.default` | `#4B4FD8` | `#9A9DFF` |

Provisional until the brand and logo are final. The provisional app icon (`apps/web/src/app/favicon.ico`, 16/32/48 px; generated by `apps/web/scripts/generate-favicon.mjs` from these tokens) is a rounded square in `accent.default` (light) with an "M" in the light canvas colour; it is replaced when the logo is decided. Used for primary actions, links, the focus ring, the selection and cursor tints and the `info` status. Audit: 6.16:1 on `#FFFFFF` (white text on it 6.16:1); 7.83:1 on `#0E1014` (`#0E1014` text on it 7.83:1).

### 4.2 Track palette (T2)

| Slot | Name | Light | Dark |
|---|---|---|---|
| `track.1` | Bluish green | `#007A5E` | `#3CC9A0` |
| `track.2` | Purple | `#A43C8C` | `#E08AC8` |
| `track.3` | Gold | `#7A6200` | `#E8D44D` |
| `track.4` | Navy | `#23306B` | `#A9B6FF` |
| `track.5` | Slate | `#4A5568` | `#C7CEDB` |
| `track.6` | Brown | `#6E4320` | `#D2A37A` |
| `track.7` | Blue | `#0B5FB0` | `#5AA9F0` |
| `track.8` | Vermillion | `#C23B0E` | `#FF7F5C` |
| `track.9` | Teal | `#00646E` | `#8FE3EE` |
| `track.10` | Orange | `#B35900` | `#F2A33A` |
| `track.11` | Violet | `#6440B8` | `#B79CFF` |
| `track.12` | Olive | `#4C6B12` | `#B5D76A` |

- **Stable slot order.** MHD stores the palette id (`track.color` = `track.1` … `track.12`), never a hex value, and the importer assigns slots by track index (`TRACK_COLORS[index % 12]`). A slot's meaning and order are therefore stable; changing a value changes how existing documents look.
- **One shade per theme.** A single shade cannot be ≥ 3:1 against both a white and a near-black background and still stay apart under colour-vision deficiencies, so each slot has a light-theme and a dark-theme value. Audit: every value ≥ 4.5:1 against its own theme's canvas and surface.
- **Not fully distinguishable.** The 12 colours are not claimed to be distinguishable under every colour-vision deficiency. Audit (smallest CIEDE2000 distance among the first *n* slots, over normal vision and simulated deutan, protan and tritan vision, both themes): 2 → 17.5, 3 → 13.9, 4 → 10.1, 5 → 9.3, 6 → 7.2, 8 → 3.5, 10 → 1.5, 12 → 0.9. The order puts the most separable colours first.
- **Never colour alone.** Track identity always has a non-colour cue: the track name, number or label stays available wherever a track colour identifies a track.
- **Not status colours.** Track colours are never used for success, warning, danger or info.

### 4.3 Neutrals (T3)

Slightly cool greys.

| Token | Light | Dark |
|---|---|---|
| `color.bg.canvas` | `#FFFFFF` | `#0E1014` |
| `color.bg.surface` | `#F6F7F9` | `#171A21` |
| `color.bg.raised` | `#FFFFFF` | `#1F232C` |
| `color.border.subtle` | `#E1E4EA` | `#2B303B` |
| `color.border.strong` | `#7F8797` | `#6B7385` |
| `color.text.default` | `#16191F` | `#E8EBF0` |
| `color.text.muted` | `#5A6272` | `#9AA3B2` |

`border.subtle` is decorative only; input and component boundaries use `border.strong` (audit: 3.37:1 light, 3.66:1 dark on `bg.surface`). Audit text contrast on `bg.surface`: default 16.42 / 14.57, muted 5.72 / 6.84.

### 4.4 Status and notation colours (T4)

| Token | Light | Dark |
|---|---|---|
| `color.status.success` | `#1A7F37` | `#4AC26B` |
| `color.status.warning` | `#8A5A00` | `#E3B341` |
| `color.status.danger` | `#C4302B` | `#FF7B72` |
| `color.status.info` | `color.accent.default` | `color.accent.default` |

| Token | Value |
|---|---|
| `color.notation.paper` | `#FFFFFF` |
| `color.notation.ink` | `#16191F` |
| `color.notation.inkMuted` | `#5A6272` |
| `color.notation.staffLine` | `#8C929C` |

- **Light paper in both themes** for the first implementation (§1.2 allows light paper inside dark chrome); a dark paper option is later work with `applyTheme`.
- **Staff lines and the attribution.** alphaTab 1.9.0 paints the "♪ alphaTab.net" attribution and the staff lines of the bar that carries it as **one path** in that bar's staff-line colour: `display.resources.staffLineColor`, unless a per-bar `BarStyle` staff-line colour overrides it. There is no independent attribution-colour setting. MusicHub sets `notation.staffLine` only through the global `display.resources.staffLineColor` and never uses per-bar `BarStyle` staff-line colours, so the attribution takes `notation.staffLine`. This is permitted by the colour exception in PROJECT_SPEC §7 (owner decision 2026-12-03, Option D): the attribution's shape, size, geometry and placement stay alphaTab's, and `notation.staffLine` must keep **at least 3:1** against `notation.paper` (audit: `#8C929C` 3.13:1; alphaTab's default `#A5A5A5` 2.46:1).
- **Cursor and selection** (`color.cursor.beat`, `color.cursor.bar`, `color.selection`) derive from `color.accent.default` with controlled opacity; their exact opacities are set and measured in the implementation. **Web implementation (merged, PR #47; values confirmed by the owner on 2026-12-03 as implementation values, not approved tokens):** in `apps/web/src/app/globals.css`, on the light paper (light accent in both app themes): beat cursor 75 % (≥ 3:1 on the paper and on the bar band; a notehead under it stays visible), bar cursor 15 %, selection 25 % (ink on both ≥ 4.5:1); measured by `apps/web/e2e/theme.spec.ts`. They are web CSS variables (`--mh-web-…`), not yet tokens in `tokens.json`; promoting them to `color.cursor.*` and `color.selection` is a later token change. The beat line is the position cue; the band and the selection are tints only (no non-colour cue for a selected range yet; no range selection feature exists).
- **No extra colours** for percussion, instrument families or the selected track (they use the track colour plus a non-colour indicator) unless a later documented need justifies one.
- **Deferred to Phase 2:** `color.hand.*`, `color.key.*`, `color.practice.*` (names reserved, no values).

### 4.5 Accessibility requirements

Requirements, not claims of compliance:

- WCAG 2.x contrast: text ≥ 4.5:1 (large text ≥ 3:1); component boundaries and UI glyphs ≥ 3:1.
- Visible focus indicators on every interactive element (accent-coloured, ≥ 3:1 against the adjacent colours).
- Track identity has non-colour cues (§4.2).
- Automated tests in the token package: contrast of every text, boundary and surface pair; the track palette's contrast and CIEDE2000 / colour-vision baselines (the audit figures above, reproduced); `notation.staffLine` ≥ 3:1 on `notation.paper`.
- Visual review of the light and dark themes.
- No blanket WCAG-compliance claim until the implemented UI is measured and reviewed.

## 5. alphaTab theming

alphaTab colors/fonts are set through `display.resources` (and per-element styling since 1.5). **Initial notation configuration (owner decisions Q1–Q4, 2026-12-03; merged, PR #48):** the web app passes the light notation tokens as plain `#RRGGBB` values to `createBrowserPlayback({ …, notation: { ink, inkMuted, staffLine } })`, which sets them in `display.resources` once, when alphaTab is created (music-engine does not depend on the token package). Because the paper is light in both app themes, the notation colours are the same in both. **Runtime theme switching** (an `applyTheme` that changes `display.resources` and re-renders) is future work, for theme-dependent notation colours or a dark paper. Mapping:

| alphaTab resource (verify exact names in spike S1) | Token |
|---|---|
| staff lines (global `staffLineColor` only, no per-bar `BarStyle`; also colours the attribution, §4.4) | `color.notation.staffLine` |
| bar separators, main glyphs (`barSeparatorColor`, `mainGlyphColor`) | `color.notation.ink` |
| score information: title, subtitle, copyright (`scoreInfoColor`) | `color.notation.ink` |
| secondary glyphs (fingering, annotations; `secondaryGlyphColor`) | `color.notation.inkMuted` |
| bar numbers (`barNumberColor`; alphaTab's default red is not kept, so bar numbers are not mistaken for a status) | `color.notation.inkMuted` |
| score title/subtitle fonts | UI font family (deferred: no typography tokens yet) |
| background (container CSS; the container is `data-theme="light"`, so every token inside it takes its light value) | `color.notation.paper` |

Cursor and editor selection are our overlay (`color.cursor.beat`, `color.cursor.bar`, `color.selection`, derived from the accent, §4.4). Loop-range highlighting uses alphaTab's Selection API (`highlightPlaybackRange`), styled via CSS where possible. A future runtime theme switch would change `display.resources` and re-render (alphaTab 1.9.0's `render()` re-lays out the score without reloading its MIDI). The "♪ alphaTab.net" attribution stays exactly as alphaTab renders it in both themes (PROJECT_SPEC §7, Q9); its colour follows `notation.staffLine` through `display.resources.staffLineColor` only, at least 3:1 against the paper (PROJECT_SPEC §7 colour exception, §4.4). Score containers reserve space for it; padding, overflow and scroll containers must not clip it. Any other restyling or relocation needs written maintainer permission.

## 6. Components (packages/ui)

**Primitives** (shadcn/ui based, restyled with MusicHub tokens; never imported from a CDN or left as unthemed defaults): Button (primary/secondary/ghost/danger, sizes sm/md), Alert (inline status message: info/success/warning/danger), IconButton, Toggle, ToggleGroup, Input, Textarea, Select, Combobox, Slider (volume/pan/speed), Checkbox, Switch, Tabs, Tooltip (with shortcut hint), Popover, Menu/ContextMenu, Dialog, Sheet/Drawer, Toast, Avatar, Badge, Skeleton, EmptyState, Pagination ("Load more").

**Studio components:** Transport bar (play/pause/stop, position, tempo, speed, loop, metronome, count-in), Track list + mixer strip (mute/solo/volume/pan/instrument), Toolbar/Palette for durations and techniques, Inspector panel (bar/beat/note properties), Fretboard input widget (optional), Bottom panel tabs (Visualizer / Piano Roll / Mixer), Status bar (selection, bar:beat, warnings), Keyboard-shortcut sheet.

**Practice components:** PracticeToolbar (hand, mode, speed, loop, count-in), FeedbackLegend, LoopStatsPanel, MidiDeviceSelect, CalibrationDialog.

**Community components:** CompositionCard, CompositionHeader, ProfileHeader, FollowButton, LikeButton, CommentThread, CommentComposer, TagChips, FeedList, ReportDialog.

Forms (sign-in, settings, composition metadata, comments) use React Hook Form with Zod schemas shared with API validation messages.

Each component: typed props, `forwardRef` (or React 19 `ref` prop), keyboard behaviour per WAI-ARIA, light/dark stories, visual regression test (Storybook + Playwright, introduced in Phase 1).

**Implementation status (owner decisions U1–U8, 2026-12-03; merged, PR #49):** `packages/ui` with the **Button** (primary, secondary, ghost, danger; sm, md); the **Alert** followed (below). Tailwind CSS v4 compiles the package CSS: `@musichub/ui/styles.css` is plain CSS (utilities prefixed `ui:`, no preflight), so an app needs no Tailwind; `@musichub/ui/theme.css` maps shadcn-compatible names (`--background`, `--primary`, `--destructive`, `--ring`, …) onto `--mh-color-*` on `:root` and every `[data-theme]`. Variant colours: primary `button.primary.*`; secondary `bg.surface` with `border.strong` and `text.default`; ghost transparent with `text.default`; danger `status.danger` with `bg.canvas` text; hover and pressed mix the colour 12 % / 24 % towards the page text colour. Storybook 10.6 lives in `packages/ui/.storybook/` (light/dark toolbar on `data-theme`); the stories run as Vitest Browser tests in Playwright Chromium and WebKit (contrast, keyboard, focus, disabled). No axe audit, no visual-regression baselines yet, no fonts (system stack); see `packages/ui/README.md`.

**Consumers (merged, PR #50):** `apps/web` only, as a built package. Its root layout imports `@musichub/design-tokens/tokens.css`, then `@musichub/ui/styles.css`, then its own `globals.css` (baseline element rules in `@layer base`, below); it has no Tailwind and does not compile the package's sources. Migrated so far: the Play (primary), Pause and Stop (secondary) controls of `/studio/local`, size sm; every other control of the app is unchanged, and the UI migration is not complete. Playwright Chromium and WebKit check the served CSS, the token colours and label contrast in both themes, keyboard focus and activation, and the disabled state (`apps/web/e2e/ui-button.spec.ts`); WebKit is not Safari, and no WCAG compliance is claimed.

**CSS cascade layers (merged, PR #51):** the package's compiled CSS declares Tailwind's layer order `theme, base, components, utilities` (the package itself writes only `theme` and `utilities`, never `base`, so it never styles a consumer's elements). Precedence, lowest to highest: the **application baseline** (element-level rules such as `a` and `:focus-visible`, in the app's `@layer base`), then the **shared component styles** (`components`, reserved; the Button's styles are utilities), then the **utilities** (`utilities`), then any **unlayered** CSS. A consumer therefore keeps its baseline element rules in `@layer base`; unlayered app rules would override the shared components (the defect this fixed: the app's unlayered `a { color }` gave `<Button asChild><a>` the link colour as its label, 1:1 on primary). The app's root and app-specific rules (`color-scheme`, `body` colours, `.score-paper`) stay unlayered: they match no shared component element, and components override inherited colours by declaring their own. Checked in Playwright Chromium and WebKit on the production build (`apps/web/e2e/ui-cascade.spec.ts`) and in the package's Node checks (layer order).

**Alert (merged, PR #53; UI audit of 2026-12-07, `docs/audits/2026-12-07-ui-next-component.md` §7):** an inline status message, `<Alert variant title? role?>message</Alert>`. Variants `info` (default), `success`, `warning`, `danger`. Semantic styling rules: background `bg.surface`; message `text.default`; a 4 px inline-start border and the optional title in the variant's status colour (`status.info`, `status.success`, `status.warning`, `status.danger`, through the theme names `--info`, `--success`, `--warning` and the existing `--destructive`). The surface is about 1.1:1 against the canvas, so the border is the boundary cue; the meaning is always in the text, the colour is additional. Roles: `danger` → `role="alert"` (assertive), the others → `role="status"` (polite); a caller's `role` replaces the default. No icon, dismiss button or actions; not focusable; styles in the package's `utilities` layer like the Button. Measured (WCAG 2.x formula on computed colours, Playwright Chromium and WebKit; not a WCAG audit, no screen reader tested): title on `bg.surface` light 4.74–5.75, dark 6.90–8.95; message on `bg.surface` 16.42 / 14.57; border on the canvas light 5.08–6.16, dark 7.55–9.78. First consumer: the import error of `/studio/local` (`apps/web/e2e/ui-alert.spec.ts`); no other screen migrated.

**Studio Local interaction structure (merged, PR #54; the download below merged, PR #55):** `/studio/local` composes the shared Button and Alert; its layout uses app classes in `globals.css` (tokens and the 4 px spacing scale only). Structure, in order:

- **File field:** a visible `<label for>` "Score file" on the native `<input type="file">` (keyboard: Tab to it, Space or Enter opens the system file chooser), described by a visible hint (`aria-describedby`) naming the formats it opens (a MusicHub file `.mhd.json`, then the formats `importScore` accepts: Guitar Pro 3–8, MusicXML including `.mxl`, Capella, alphaTex) and that the file is not uploaded. No `accept` filter (validation stays by content), so `.mhd.json`, `.mhd` and `.json` files are offered like every other file. While an error is shown, the input's description also includes it.
- **Status line:** the viewer's only polite live region (`role="status"`), plain sentences instead of internal state names (the state stays in `data-state` for code and tests). It changes only on discrete events: opening (one sentence for reading and loading), ready ("*file* is ready to play: *n* tracks."), and each settled playback state ("Playing / Paused / Stopped *file*."; the transient `waiting` is not announced). A score shows a playback state only once Play has been pressed on it and its playback has started (the clock read `waiting` or `playing`): a newly opened, replaced or restored score says it is ready to play, the load's own transitions of the player are never announced, even when the previous score's Stop reaches the player only after the new score is ready (F-2, fixed 2026-12-19; `trackerPoll` in `apps/web/src/lib/studio-status.ts`). On failure it says only "No score is ready to play." and leaves the error to the Alert.
- **Errors:** the danger Alert (`role="alert"`), with the existing messages; focus stays on the input, which stays usable for another file. Playback that cannot be prepared has fixed texts (the engine's own message is never shown): "Playback is not available: the player could not be prepared (its sound bank or the score’s MIDI did not load). Reload the page to try again." and, without Web Audio, "Playback is not available in this browser: its audio engine could not be created."
- **Playback Alert** (MUSIC_ENGINE.md §5 *Audio start*; `apps/web/src/lib/playback-problem.ts`): shown only while the latest Play produces no sound. No sound within 5 s of Play, or the sound stopped: a warning Alert (`role="status"`: it may resolve by itself) titled "No sound yet" or "The sound stopped", naming both possible causes (no working audio output, or the page may not play sound) and the next step (Play to try again, or Stop); it never claims that a device is missing. The player refused: a danger Alert. It goes when sound comes, on Pause, Stop or a new file. The status line then says "No sound from *file*." or "*file* could not start playing." instead of a transport state, so it never says "Playing" while nothing sounds; with working audio the sequence stays Playing, Paused, Stopped.
- **Transport:** `role="group"` named "Playback controls" around the three native Buttons (Play primary, Pause and Stop secondary): one tab stop per enabled button, Enter and Space activate, no roving focus and no shortcuts (none specified). While no score is ready the buttons are disabled and the group is described by a visible hint ("Playback controls are available when a score is ready.").
- **Playback position:** `m:ss` in a `role="timer"` labelled by the visible "Playback position". A timer is a live region that is off by default, so the 4 Hz updates are not announced; there is no `<output>` (implicitly a polite live region) any more.
- **Guitar Pro download** (ADR-0002 A48): a secondary Button "Download Guitar Pro file" after the transport, disabled (with the same visible reason) until a score is ready and while an export runs; one export at a time. Its result is one shared Alert under it, separate from the playback error: success (`role="status"`) names the downloaded file; a written file with losses is a warning Alert (`role="status"`) with the count and one line per distinct reason (repeats counted); a failure is a danger Alert (`role="alert"`) with the errors and the warnings that explain them. `info` diagnostics (e.g. a track colour) are not listed. The status line does not repeat the export result. Checked by `apps/web/e2e/studio-local-export.spec.ts` (Chromium and WebKit; the downloaded file is unzipped and inspected).
- **alphaTex download** (MUSIC_ENGINE.md §4.6): a second secondary Button "Download alphaTex file" right after the Guitar Pro one; both sit in one group labelled "Download the score" (a wrapping row). Same rules: disabled with the visible reason until a score is ready, one export at a time (since the MusicHub file group, the buttons are `aria-disabled` rather than `disabled` while a download runs, so focus stays on the pressed button), the same shared result Alert (titles name the format: "The alphaTex file could not be written."). Checked by `apps/web/e2e/studio-local-alphatex.spec.ts` (Chromium, Firefox and WebKit; the downloaded text is read and opened again).
- **MusicHub file** (MUSIC_ENGINE.md §3.4b *Studio*; merged, PR #75; overlapping opens PR #76): a second group after "Download the score", labelled "MusicHub file" and described by a visible sentence under it ("A MusicHub file (.mhd.json) is this score as MusicHub stores it. Download MusicHub file keeps the score’s document id; Save as copy downloads it with a new document id and leaves the open score as it is. Both go to your downloads: nothing is saved in MusicHub."). Two secondary Buttons, "Download MusicHub file" and "Save as copy" (not "Save": nothing is stored). Same rules as the other downloads: disabled with the visible reason until a score is ready, one download at a time across all four buttons, the shared result Alert ("Downloaded *file*." / "Downloaded a copy as *file*." with what happened to the document id; "The MusicHub file could not be written." / "The copy could not be written." with the reason). Keyboard: one tab stop each after the alphaTex button, Enter and Space activate, focus stays on the button. Any file that cannot be opened while a score is open (a refused MusicHub file, a broken Guitar Pro or MusicXML file, a file that is no score) keeps that score, its transport position and session state: the danger Alert names the problem and adds "The open score was not changed." (`apps/web/e2e/studio-local-failed-open.spec.ts`). A valid file whose player load fails shows "Opening …" (controls disabled) and then the previous score again with its session; the Alert names the failure and adds "The previous score was restored." (`studio-local-load-rollback.spec.ts`). Opening several files in quick succession: the newest one decides; an older one finishing later changes nothing; if the newest fails, the last committed score comes back (`studio-local-replacement.spec.ts`). While no score is committed or loading (no score yet, the failed state), the score area is hidden, so the page never shows notation the status line says is not open. Checked by `apps/web/e2e/studio-local-mhd.spec.ts` (Chromium, Firefox and WebKit).
- **New composition** (MUSIC_ENGINE.md §3.4a): on the "Score file" label line, at its end, a compact text button "New composition…" (`aria-haspopup="dialog"`, 0.875 rem, no vertical padding) described by a visually hidden sentence ("Start from a blank score or an arrangement template. It opens here and is not saved."; the dialog's introduction says it visibly). The label is short, so the line has room at every width and the button fits inside its height: the header is exactly as tall as without it, and the score keeps its place on the screen (a taller header pushed the first system below a 600 px window and the end of the score out of the rendered area at 390 px; both are checked by `studio-local-scroll.spec.ts` and `theme.spec.ts`). It is the studio's first tab stop, before the file input; the transport follows the file input. The page heading is "Open or start a score". The Button opens a native modal `<dialog>` named "New composition": a short introduction (no notes yet, opens in this Studio, not saved — download to keep), the fieldset "Starting point" with the blank composition first under "Blank", then the arrangement templates under one heading per category, all in **one radio group** (arrow keys move between them; the blank composition is chosen at first). Each template is a card: the radio named by the template name, described by its description, one line per track (instrument, tuning with the open strings from the lowest, or "grand staff") and its defaults ("120 bpm · 4/4 · D major · 8 bars"); the chosen card has a 2 px accent border besides its checked radio. The fieldset "Details": Title (placeholder "Untitled composition"), Tempo (bpm), Time signature, Key (name and accidentals) and Bars, each with a visible `<label for>`; choosing a template puts its own defaults in the fields, the title is kept. "Create composition" (primary, the form's submit, so Enter in a field creates) and "Cancel". An invalid detail shows a danger Alert ("The composition could not be created.") with the model's sentence, `aria-invalid` and the Alert in the field's description; the dialog stays open and nothing is created. On success the dialog closes, focus returns to the opener, and the status line says "Opening <title>…", then "<title> is ready to play". Escape closes the dialog. The dialog uses `bg.surface`, `text.default` and `border.strong`, fits the viewport with a 16 px margin (border-box) and scrolls inside itself; cards wrap into as many 240 px columns as fit. Checked by `apps/web/e2e/studio-new-composition.spec.ts` (Chromium, Firefox, WebKit; light and dark; 375 px).

**Studio view mode (Phase 1; branch `phase1/studio-view-mode`; merged, PR #70; MUSIC_ENGINE.md §5 *Studio view mode*):** the structure above, extended. DOM order equals visual order (the score column, then the side panels to its right; one column below 56 rem), so Tab reaches Play right after the file input.
- **Main column:** the transport (sticky at the top of the window from 56 rem, so Play and Pause stay reachable while the page follows the cursor; it wraps and scrolls with the page on narrow screens) with Speed (select), Volume (range), Metronome and Count-in (checkboxes); the readiness hint under it; the position panel (`role="timer"` position, the duration, the current bar, a seek slider labelled "Seek" that commits on release or key-up, Back to start, Go to bar); the score (light paper in both themes; generous room below it so cursor following can bring the last systems to the top); the Guitar Pro download and the import notes below the score.
- **Side column:** Tracks (one list item per track in display order: the track name as a toggle button whose `aria-pressed` marks the selected track; the instrument in words; "Show <name>" checkbox; Move up / Move down buttons with names, and drag and drop of the list items; a mixer group per playable track with Mute/Muted and Solo/Solo on toggles (`aria-pressed`, the label changes too) and a named volume slider; a sentence for tracks sharing a channel or not played; "n of m shown", Show all tracks, Score order; refusing to hide the last track is said in a status sentence), View (Layout radio group "Page (fit to width)" / "Horizontal (one line)", Zoom out / level / Zoom in with names and tooltips, Fit to width), A-B loop (two selects, "A at current bar" / "B at current bar", a Loop on/off checkbox whose label says the state, Clear loop, and a status sentence for invalid or incomplete ranges).
- **Files:** a file can also be dropped anywhere on the studio (a dashed accent outline while dragging).
- **No colour-only states:** pressed toggles and the selected track also change border width and weight; hidden tracks are struck through and their checkbox is cleared.
- **Live regions:** the status line; the track and loop status sentences only while shown. No `<output>` (the zoom level is plain text).

Checked by `apps/web/e2e/studio-local-a11y.spec.ts` (Playwright Chromium, Firefox and WebKit; DOM and accessibility-tree assertions: names, descriptions, roles, live regions and the status texts recorded while opening and playing, keyboard operation, both themes, 390 px and 1280 px layouts). Measured: status text on the canvas 17.60 (light) / 15.93 (dark), hints (`text.muted`) 6.13 / 7.49. Not verified: announcements in a real screen reader (VoiceOver, NVDA, JAWS), Safari and Firefox, the operating system's file chooser beyond its opening; no WCAG compliance is claimed. The page text still uses the browser's default font (fonts deferred, U7).

## 7. Studio layout

```
┌───────────────────────────────────────────────────────────────┐
│ Top bar: file / title / save state / share │ transport         │
├──────────┬──────────────────────────────────────────┬─────────┤
│ Tracks + │  Score canvas (alphaTab) + overlay       │Inspector│
│ mixer    │                                          │         │
├──────────┴──────────────────────────────────────────┴─────────┤
│ Bottom panel: Piano Visualizer | Piano Roll | (Mixer)         │
├───────────────────────────────────────────────────────────────┤
│ Status bar                                                    │
└───────────────────────────────────────────────────────────────┘
```

Panels are collapsible and resizable; the layout is persisted in user settings.

**Practice view** (`/practice/[id]`): the visualizer fills the main area, an optional single-system score strip sits on top, and the practice toolbar sits at the bottom. It is designed for desktop and tablet widths.

## 8. Content & i18n

- Product name "MusicHub" comes from a single i18n constant (`app.name`) and is never translated or abbreviated. Page titles follow `<Page> · MusicHub`.
- All strings via i18n keys (`next-intl`, approved); EN source, UK translation. No string concatenation for sentences.
- Musical terminology glossary maintained in `docs/glossary.md` (EN/UK) — e.g. "bar" (not "measure") in UI copy.
