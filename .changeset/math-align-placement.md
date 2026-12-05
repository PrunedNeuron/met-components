---
"met-components": patch
---

`<met-math align="start">` and `align="end"` now move display equations. MathJax centered every display equation inside its own line-wide box, so the setting had no visible effect; the alignment is now passed to MathJax itself, which also places tagged equations correctly (the tag stays on the far side). `start` and `end` follow the writing direction.
