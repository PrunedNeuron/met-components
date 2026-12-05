---
"met-components": patch
---

Before `<met-math>` upgrades, only values the component itself reads as true (`display`, `display="true"`, `"yes"`, `"1"`, ...) reserve a display-math block. Previously any value other than `false`, `0` or `no` did, so `display="off"` briefly showed an inline formula as a block.
