# Dependency patches

`@coderline__alphatab@1.9.0.patch` — MusicHub's one approved modification of alphaTab (MPL-2.0),
recorded in [ADR-0009](../docs/adr/0009-alphatab-note-link-patch.md): `Note.chain` and
`Score.finish` in `dist/alphaTab.core.mjs` and `dist/alphaTab.js` link a note reference (slur, tie,
hammer-on, slide) whichever of its two notes is visited first (defect D-2). pnpm applies it on
install (`pnpm-workspace.yaml` `patchedDependencies`; hash pinned in `pnpm-lock.yaml`).

The patch is published with the app: `musichub-copy-alphatab-assets` serves it as
`/alphatab/1.9.0/MUSICHUB-MODIFICATIONS.patch`, `/legal/notices` states the modification and shows
it in full, and the modified `alphaTab.core.mjs` is served unminified next to it.

Change it only as ADR-0009 *Maintenance* describes (`pnpm patch` → edit both files the same way →
`pnpm patch-commit`; commit the patch, `pnpm-workspace.yaml` and `pnpm-lock.yaml` together). No other
dependency may be patched without its own ADR (AGENT_RULES.md §4).
