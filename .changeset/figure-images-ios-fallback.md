---
"met-components": patch
---

Fix figure, figure-grid and card images showing "Image failed to load" on iOS (Safari, Brave and every other iOS browser). A failing responsive or modern-format candidate now falls back to the plain `src`, and the DokuWiki plugin encodes AVIF as 4:2:0, which iOS can decode.
