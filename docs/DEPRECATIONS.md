# DEPRECATIONS.md — props scheduled for eventual removal

Props that got a better name. The old name keeps working only until no published
page uses it, and is then deleted.

Tag aliases (`wiki-figure`, ...), `<wc ...>` and `modifiers="..."` are not listed
here. They stay forever ([ARCHITECTURE.md §8](ARCHITECTURE.md#8-backward-compatibility)).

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

### `click-action="lightbox"` -> `lightbox`

**Applies to:** `<met-figure>`, `<met-figure-grid>`.

**Why:** it only ever switched one thing on or off, which a boolean says
directly.

**When both are set:** `lightbox` wins. An explicit `click-action`, including
`"none"`, still beats a link (`href`) and every default. By default both open a
lightbox, except a figure with an `href`.

**Removal condition:** no published page uses `click-action`. Then delete the
prop from `FrameProps` (`src/shared/frameProps.ts`) and
`FRAME_PROP_CONTRACT` (`src/contracts/propGroups.ts`), and its fallback in
`src/shared/resolveFigureLightbox.ts`.

### `zoom-pan` -> `zoomable`

**Applies to:** `<met-figure>`, `<met-figure-grid>`.

**Why:** the same rename, for the same reason.

**When both are set:** `zoomable` wins. Both components default to `true`.

**Removal condition:** no published page uses `zoom-pan`. Then delete the prop in
the same places, and its fallback in `Figure.tsx` and `FigureGrid.tsx`.

---

## Not deprecated

- **`hide-lightbox-caption`** is the current way to hide the caption in the
  lightbox.
- **`lightbox-caption`** sets a different caption for the lightbox. Its old value
  `"false"` still hides it.
