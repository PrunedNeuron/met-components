---
"met-components": patch
---

Numeric attributes such as `gap`, `width` or `autoplay-delay` now accept only a complete, finite number. A value like `20garbage`, `2em` or `16px` used to be read as its leading digits (so `2em` silently became 2 pixels); it is now ignored like any other invalid value, and the documentation builder flags it. `Infinity` and out-of-range exponents are rejected too.
