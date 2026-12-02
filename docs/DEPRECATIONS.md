# DEPRECATIONS.md — props scheduled for eventual removal

**This document exists to track a specific, narrow category: discoverable
props that have been renamed for clarity, where the OLD name is kept working
as a compatibility shim only until someone manually migrates the live wiki
content that still uses it - after which the shim should actually be
deleted.**

This is deliberately different from, and much narrower than, this project's
other backward-compatibility layers - the `wiki-figure`/`wiki-figure-grid`/
`wiki-math` tag aliases, the `<wc ...>` DokuWiki shorthand, and the
`modifiers="..."` string syntax are all kept **permanently**, by explicit
project policy (see ARCHITECTURE.md §8, "Backward-compatibility
philosophy") - those are not listed here, and nothing below should be
read as calling that policy into question. What's tracked here is narrower
and newer: a prop got a better name, the old one still works, and - unlike
the tag aliases - there's a genuine intent to remove the old name once it's
safe to.

## How to use this document

- When adding a new entry: explain what changed, why, and exactly what the
  removal condition is (usually "once no published wiki page uses the old
  attribute anymore").
- When removing something listed here: actually delete the deprecated
  prop/branch from the code (not just this entry) - confirm first, by
  searching the real wiki content (not just this repo), that nothing still
  uses the old name.
- Until that check has been done, do NOT remove anything below, no matter
  how old the entry is.

---

## Active deprecations

### Value and attribute aliases registered in the contracts

**Applies to:** `<met-figure-grid>` (`layout="column"` -> `"grid"`,
`row-height` -> `target-row-height`), `<met-figure>` (`fit="fit"` /
`fit="natural"` -> `"responsive"`), and `shadow="subtle"` <-> `"soft"`
across figure, figure grid, card, table and project.

**Why:** `layout="column"` (6 grids) and `fit="fit"`/`"natural"` (22
figures) are on published spp2115 pages; before, `column` silently fell
back to the grid default and `row-height` was ignored. They are now
declared once as `aliases` / `attributeAliases` on the contract entry
(`src/contracts/componentContract.ts`) and resolved in the custom-element
adapter (`custom-elements/contractAttributes.ts`). Any other unknown enum
value passes through unchanged (each component keeps its own fallback)
but logs one console warning per tag/attribute/value.

**Removal condition:** once no published page uses the alias spelling,
delete the alias from its contract entry; the one-time warning then
reports any straggler.

### `clickAction="lightbox"` → `lightbox` (boolean prop)

**Applies to:** `<met-figure>`, `<met-figure-grid>` (shared via
`shared/frameProps.ts`'s `FrameProps`).

`clickAction` only ever had two meaningful values (`"none"`/`"lightbox"`),
which reads as a string-enum prop for something that's really just a toggle

- `<met-figure lightbox>` is more discoverable and more consistent with
the existing `zoomable` boolean than `<met-figure click-action="lightbox">`
ever was.

- **Old:** `clickAction?: "none" | "lightbox"` (default `"none"`).
- **New:** `lightbox?: boolean`. `<met-figure-grid>` still defaults this
  to `false`/absent, unchanged; `<met-figure>` adopted design.md §19's
  redesigned baseline (architecture overhaul phase 4b) and now defaults
  it to `true` unless an `href` is also given with no explicit lightbox
  intent either way, in which case the link wins (design.md §20's
  explicit-intent-vs-default provenance - see Figure.tsx's own
  `explicitLightbox`/`isLightbox` comments for the exact resolution).
- **Resolution when both are set:** `lightbox` (or an explicit
  `clickAction`, including `clickAction="none"` as a deliberate "off")
  always wins over both `href` and the default. In `FigureGrid.tsx`
  (default unchanged) this is still exactly `isLightbox = lightbox ??
  clickAction === "lightbox"`; in `Figure.tsx` it's the href-aware
  `explicitLightbox ?? runtimeDefaults?.lightbox ?? !href` (a site's own
  `runtime.components.figure.defaults.lightbox`, when set, slots in
  between explicit intent and the href-conditional builtin default - see
  `docs/ARCHITECTURE.md` §12) - `clickAction` is only ever consulted when
  `lightbox` is entirely absent, same as before, in both components.
- **Removal condition:** once no published wiki page sets `clickAction`
  directly (via `modifiers`-adjacent authoring or raw `<met-figure
  click-action="lightbox">` HTML) - at that point, delete the `clickAction`
  field from `FrameProps`/`FRAME_PROP_SCHEMA` and simplify `isLightbox` in
  each component to drop the `clickAction` fallback (`lightbox ?? false`
  in FigureGrid.tsx, `lightbox ?? !href` in Figure.tsx).

### `zoomPan` → `zoomable` (boolean prop)

**Applies to:** `<met-figure>`, `<met-figure-grid>` (shared via
`shared/frameProps.ts`'s `FrameProps`).

Same rename rationale as above: `zoomable` reads as a plain adjective
describing the image, the same way `hideLightboxCaption` or any other
boolean prop here does - `zoomPan` read more like a setting/mode than a
toggle.

- **Old:** `zoomPan?: boolean` (default `false`).
- **New:** `zoomable?: boolean`. `<met-figure-grid>` still defaults this
  to `false`, unchanged; `<met-figure>` adopted design.md §19's
  redesigned baseline (architecture overhaul phase 4b) and now defaults
  it to `true` - no `href`-style special case here, unlike `lightbox`,
  since `zoomable` has no relationship to any other prop.
- **Resolution when both are set:** same pattern as `lightbox` above -
  `const isZoomable = zoomable ?? zoomPan ?? false;` in `FigureGrid.tsx`
  (default unchanged), `zoomable ?? zoomPan ?? true` in `Figure.tsx`.
  `shared/Lightbox.tsx`'s own internal prop was also renamed `zoomPan` →
  `zoomable` as part of this (a private implementation detail of a
  shared internal component, not part of the public API - listed here
  only for completeness, not itself a compatibility concern).
- **Removal condition:** once no published wiki page sets `zoom-pan`
  directly - at that point, delete the `zoomPan` field from
  `FrameProps`/`FRAME_PROP_SCHEMA` and simplify `isZoomable` in each
  component to drop the `zoomPan` fallback (`zoomable ?? false` in
  FigureGrid.tsx, `zoomable ?? true` in Figure.tsx).

---

## Not deprecated (listed here only to head off confusion)

- **`hideLightboxCaption`** (Figure) / **`FigureSpec.hideLightboxCaption`**
  (FigureGrid, per-image) - already the discoverable, boolean way to
  disable the lightbox caption for a given figure/image. Nothing about this
  session's changes replaces or renames it; it's the answer to "how do I
  turn off the lightbox caption," not a legacy shim.
- **`lightboxCaption` (string prop)** - a different feature entirely (a
  separate caption override for the lightbox, with the literal string
  `"false"` as a legacy way to disable it) - not touched this round, not
  planned for removal.
- **`fit="natural"`/`fit="fit"`** (legacy attribute values, distinct from
  the `modifiers="natural"/"fit"` string tokens) - documented in the `fit`
  prop's own TSDoc comment (`Figure.tsx`) and the Storybook reference. Not
  listed here as a separate entry because it follows the same "kept
  forever" reasoning as the modifiers string, not the "eventually remove"
  reasoning this document tracks - revisit that classification only if
  explicitly asked to.
