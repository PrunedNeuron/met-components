---
"met-components": patch
---

Fix excessive vertical whitespace above a `FigureGrid`'s shared caption when it contains slotted `<met-figure>`/`<wiki-figure>` children in `layout="grid"` or `layout="justified"`. Each slotted figure's standalone 2rem margin no longer stacks on top of the grid's own caption spacing; standalone figures are unaffected.
