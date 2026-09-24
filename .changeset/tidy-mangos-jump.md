---
"met-components": minor
---

Added `variant="legacy"` to `<met-tabs>` — compatibility styling matching the previous Bootswrapper/DokuWiki tab appearance (index-card tabs joined to a single bottom divider, bold active tab) while running through the exact same WAI-ARIA tablist engine, keyboard behavior, and URL sync as every other variant. Pair it with `overflow="wrap"` to reproduce the old wrapped Bootstrap tab row at narrow widths.
