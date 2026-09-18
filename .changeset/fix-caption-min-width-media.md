---
"met-components": patch
---

Fix `<met-figure>` `captionMinWidth`/`caption-min-width` so it only widens the caption/figure reading column, not the configured media width. Previously, setting `captionMinWidth` wider than `width` also stretched the rendered image toward the caption's floor; the image now stays at its configured size, centered within the wider figure, in every fit mode (`cover`, `responsive`, `original`). Also fixes `captionMinWidth="0"`/`captionMinWidth={0}` to reliably disable the floor (it previously fell back to the 320px default in some cases).
