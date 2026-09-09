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
project policy (see HANDOVER.md's "Backward-compatibility philosophy" and
PROJECT_PLAN.md §1) - those are not listed here, and nothing below should be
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

### `clickAction="lightbox"` → `lightbox` (boolean prop)

**Introduced:** this session (lightbox-fixes branch).
**Applies to:** `<met-figure>`, `<met-figure-grid>` (shared via
`shared/frameProps.ts`'s `FrameProps`).

`clickAction` only ever had two meaningful values (`"none"`/`"lightbox"`),
which reads as a string-enum prop for something that's really just a toggle
- `<met-figure lightbox>` is more discoverable and more consistent with
the existing `zoomable` boolean than `<met-figure click-action="lightbox">`
ever was.

- **Old:** `clickAction?: "none" | "lightbox"` (default `"none"`).
- **New:** `lightbox?: boolean` (default `false`/absent).
- **Resolution when both are set:** `lightbox` wins whenever it's
  explicitly present (`isLightbox = lightbox ?? clickAction === "lightbox"`
  in Figure.tsx/FigureGrid.tsx) - `clickAction` is only consulted when
  `lightbox` is entirely absent.
- **Removal condition:** once no published wiki page sets `clickAction`
  directly (via `modifiers`-adjacent authoring or raw `<met-figure
  click-action="lightbox">` HTML) - at that point, delete the `clickAction`
  field from `FrameProps`/`FRAME_PROP_SCHEMA` and simplify `isLightbox` back
  to just `lightbox ?? false`.

### `zoomPan` → `zoomable` (boolean prop)

**Introduced:** this session (lightbox-fixes branch).
**Applies to:** `<met-figure>`, `<met-figure-grid>` (shared via
`shared/frameProps.ts`'s `FrameProps`).

Same rename rationale as above, requested directly: "rename zoomPan to
something more coherent." `zoomable` reads as a plain adjective describing
the image, the same way `hideLightboxCaption` or any other boolean prop
here does - `zoomPan` read more like a setting/mode than a toggle.

- **Old:** `zoomPan?: boolean` (default `false`).
- **New:** `zoomable?: boolean` (default `false`).
- **Resolution when both are set:** same pattern as `lightbox` above -
  `const isZoomable = zoomable ?? zoomPan ?? false;` in
  Figure.tsx/FigureGrid.tsx. `shared/Lightbox.tsx`'s own internal prop was
  also renamed `zoomPan` → `zoomable` as part of this (a private
  implementation detail of a shared internal component, not part of the
  public API - listed here only for completeness, not itself a
  compatibility concern).
- **Removal condition:** once no published wiki page sets `zoom-pan`
  directly - at that point, delete the `zoomPan` field from
  `FrameProps`/`FRAME_PROP_SCHEMA` and simplify `isZoomable` back to just
  `zoomable ?? false`.

---

## Not deprecated (listed here only to head off confusion)

- **`hideLightboxCaption`** (Figure) / **`GridImage.hideLightboxCaption`**
  (FigureGrid, per-image) - already the discoverable, boolean way to
  disable the lightbox caption for a given figure/image. Nothing about this
  session's changes replaces or renames it; it's the answer to "how do I
  turn off the lightbox caption," not a legacy shim.
- **`lightboxCaption` (string prop)** - a different feature entirely (a
  separate caption override for the lightbox, with the literal string
  `"false"` as a legacy way to disable it) - not touched this round, not
  planned for removal.
- **`fit="natural"`/`fit="fit"`** (legacy attribute values, distinct from
  the `modifiers="natural"/"fit"` string tokens) - already documented in
  REFERENCE.md's `fit` reference and PROJECT_PLAN.md's round 9 entry. Not
  listed here as a separate entry because it predates this document and
  follows the same "kept forever" reasoning as the modifiers string, not
  the "eventually remove" reasoning this document tracks - revisit that
  classification only if explicitly asked to.
