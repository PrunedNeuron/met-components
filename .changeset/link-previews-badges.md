---
"met-components": minor
---

`<met xref>` links to a figure grid or a table now open a preview, like links to a single figure. A grid's preview shows its pictures (the first four, then a count) with the shared title and caption; a table's shows its title and caption.

`<met figure>` can carry a short label on the image: `badge="10:51 UTC"`, placed with `badge-position` and `badge-inset` (percentages follow the image's size, so a label stays inside a plot's axes). A figure grid sets the placement for all its figures through `figure-defaults`. The lightbox shows the label too.

Badges have four looks, on figures, cards and slides alike: `badge-variant="frosted"`, `"solid"`, `"dark"` or `"accent"`. Figures default to `frosted`; cards (`solid`) and slides (`accent`) look as before.

A preview also keeps the words of a citation or link inside a caption, and a grid without its own caption shows the captions of its figures.
