---
"met-components": patch
---

Setting a typed property with a string now coerces it the same way the matching attribute is parsed. For example, `figure.zoomable = "false"` turns zooming off and `figure.maxZoom = "6"` sets the number 6. Previously these strings were stored as-is, so `"false"` counted as true. This is what React 19 does whenever an element is already upgraded when it renders.
