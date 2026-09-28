---
"met-components": patch
---

Fixed a production `TypeError` (`beginRenderSuppression(): Argument #2 ($suppressionStartedHere) must be of type bool, null given`) that could occur when rendering a wiki page whose DokuWiki instructions were cached by an older build of this plugin, from before the `<met tabs>`/`<met tab>`/flow-content render data included `valid`/`suppressionStartedHere` at all. Such legacy cached instructions are now treated exactly as they were before those fields existed (`valid` defaults to `true`, `suppressionStartedHere` defaults to `false`), so an upgrade no longer requires readers to wait for (or an admin to force) a full cache rebuild before affected pages render again. The same missing-`valid`-defaults-to-`true` compatibility applies to plain leaf, container, and rich-body components too.
