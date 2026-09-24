---
"met-components": patch
---

Fix `<met-project layout="article">`'s composition against real DokuWiki-generated markup. A heading before a project's own `<met-tabs>` (the recommended structure) makes DokuWiki wrap everything after it in `<div class="level{N}">`, so `<met-tabs>` was never actually a direct child of `<met-project>` on a real page - every hero/tabs/panel/reading-column selector now accounts for both that shape and the direct-child (no-heading) shape, confirmed against a real DokuWiki parse/render pass. Also fixes the tab-strip's own inline inset, which the `--met-tabs-padding-inline` custom property could never actually apply for `variant="soft"` (CORSIPP's own variant) or most other Tabs variants, since Tabs.css hardcodes a literal `padding-inline: 0` for them - now set via the standard `::part(tablist)` Shadow Parts API instead, which correctly overrides it.
