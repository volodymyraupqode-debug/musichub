# @musichub/ui

MusicHub's web components (DESIGN_SYSTEM.md §6; owner decisions U1–U8, 2026-12-03). React components styled with Tailwind CSS v4, shipped as **compiled, plain CSS**: an app uses them without Tailwind. Colours come only from `@musichub/design-tokens`; the theme is the `data-theme` attribute of an ancestor (light by default, dark with `data-theme="dark"`).

Components: `Button` and `Alert`. Consumers: `apps/web` only (its `/studio/local` Play, Pause and Stop controls and its import error message); dependency-cruiser rule `ui-only-consumed-by-web` forbids any other package or app to import it.

## Use

```ts
// Once, in the app's root (order matters: the tokens define the variables the UI CSS reads).
import '@musichub/design-tokens/tokens.css';
import '@musichub/ui/styles.css';
```

- **Cascade layers:** `styles.css` declares the layer order `theme, base, components, utilities` and writes only `theme` and `utilities`. Put the app's baseline element rules (`a`, `:focus-visible`, …) in `@layer base` so the components win over them; unlayered app CSS overrides every layer (e.g. an unlayered `a { color }` would recolour `<Button asChild><a>`).

```tsx
import { Button } from '@musichub/ui';

<Button>Play</Button>
<Button variant="secondary" size="sm">Stop</Button>
<Button asChild variant="ghost"><a href="/legal/notices">Notices</a></Button>
```

- `variant`: `primary` (default), `secondary`, `ghost`, `danger`; `size`: `md` (default, 36 px), `sm` (32 px). No other variants or sizes.
- Defaults to `type="button"`; `asChild` renders the single child (e.g. a link) with the button styles.
- States: hover and pressed (the colour mixed 12 % / 24 % towards the page text colour), a 2 px focus ring in `focus.ring` with keyboard focus only, disabled (dimmed, not interactive).
- Server-compatible: no state, effects or browser APIs.

```tsx
import { Alert } from '@musichub/ui';

<Alert variant="danger">The file could not be imported.</Alert>
<Alert variant="warning" title="Partly imported">Some markings could not be imported.</Alert>
```

- `variant`: `info` (default), `success`, `warning`, `danger`; `title`: optional string; `children`: the message (required); `role`: optional.
- Roles: `danger` renders `role="alert"` (assertive live region), `info`, `success` and `warning` render `role="status"` (polite); a `role` passed by the caller replaces the default (e.g. `role="note"` for a static message).
- Appearance: `bg.surface` background, the message in `text.default`, a 4 px inline-start border and the title in the variant's status colour (`status.info`, `status.success`, `status.warning`, `status.danger`). The border is the boundary cue: `bg.surface` is about 1.1:1 against the page canvas.
- The meaning must be in the text (title or message); the colour is an additional cue. No icon, dismiss button or actions. Not focusable. Server-compatible.

## Exports

| Export                    | Content                                                                                                                                                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@musichub/ui`            | `Button`, `buttonVariants`, `Alert`, `alertVariants`, `cn`, and the types `ButtonProps`, `ButtonVariant`, `ButtonSize`, `AlertProps`, `AlertVariant`                                                                                                 |
| `@musichub/ui/styles.css` | Compiled CSS: the theme mapping and the utilities the components use, all prefixed `ui:` (variables `--ui-…`). No Tailwind preflight: the package never resets the page.                                                                             |
| `@musichub/ui/theme.css`  | Plain CSS: shadcn-compatible colour names (`--background`, `--primary`, `--destructive`, `--ring`, …) and the status names `--info`, `--success`, `--warning` (danger is `--destructive`) mapped onto `--mh-color-*`, declared on `:root` and every `[data-theme]` element so nested themes resolve correctly. Included in `styles.css`. |

## Files

- `src/styles.css` (Tailwind source) and `src/theme.css` → `vite build --config vite.styles.config.ts` → `dist/styles.css`, `dist/theme.css`; `tsc` → `dist/*.js`, `dist/*.d.ts`.
- `src/components/button.tsx`, `src/components/alert.tsx`: written after shadcn/ui's MIT-licensed Button and Alert, restyled with the tokens (no shadcn CLI, no generated files).
- `.storybook/`: Storybook 10.6 (React + Vite) with a light/dark toolbar that sets `data-theme`; stories sit next to their components (`*.stories.tsx`).

## Commands

```bash
pnpm --filter @musichub/ui build             # dist: JS, declarations, compiled CSS
pnpm --filter @musichub/ui test              # Vitest (needs dist: `pnpm turbo run test --filter=@musichub/ui` builds it first): stories in Chromium and WebKit, consumer check, Node checks
pnpm --filter @musichub/ui storybook         # http://localhost:6006
pnpm --filter @musichub/ui build-storybook   # static Storybook in storybook-static/ (git-ignored)
```

## Tests and their limits

- **Stories as browser tests** (Vitest Browser, Playwright Chromium and WebKit): variant colours from the tokens, sizes, light, dark and nested themes, WCAG contrast of the label on the base, hover and pressed colours (≥ 4.5:1), keyboard (Tab, Enter, Space), the focus ring (2 px, `focus.ring`, ≥ 3:1 on the canvas), disabled behaviour, `type="button"`, `asChild`, `className` overrides. Alert: every variant in both themes (background, message, border and title colours from the tokens), the title's and message's contrast on `bg.surface` (≥ 4.5:1) and the border's on the canvas and the surface (≥ 3:1), default and overridden roles, without a title, rich content, `className`.
- **Consumer check** (no Tailwind): a browser test and a Vite production build that import `dist` and `dist/styles.css` exactly as an app would.
- **Node checks**: the compiled CSS has no Tailwind directives, no colour literals (only token variables), a rule for every Button and Alert class, the layer order `theme, base, components, utilities`, only `ui:` classes and no preflight; the theme mapping uses existing token variables; the package depends on no `next`, alphaTab or music-engine.
- Hover and pressed are measured from the state colours, not by hovering (synthetic pointer events do not apply `:hover`). No automated accessibility audit (axe) is run, no screen reader is tested (live-region announcements are not verified), and no WCAG compliance is claimed. Fonts: the system font stack until Inter and JetBrains Mono are added.
