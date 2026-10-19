---
"met-components": minor
---

Tabbed pages no longer visibly assemble themselves. The DokuWiki plugin now renders each valid `<met-tabs>` with its tab strip already in place over the panel that opens first (or the panel a link points into), with the same geometry as the enhanced component, so the upgrade replaces it in place instead of collapsing a stack of sections into tabs. Readers without JavaScript still get every panel stacked under its own heading, and if the Tabs script never loads, the stacked layout returns by itself after a few seconds. The panel on screen at load no longer replays its entrance animation; panels you switch to still do.
