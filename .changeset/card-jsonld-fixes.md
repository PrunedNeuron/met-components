---
"met-components": patch
---

Card-grid structured data: each grid's `ItemList` holds only its own cards (nested grids get their own list, cards inside cards are not items) in the order the page shows them; a list that is not the page's main content is a separate node of the page's JSON-LD graph instead of an invalid `hasPart`; card links written as `//host/...`, `?id=...` or `doku.php?id=...` resolve to absolute URLs.
