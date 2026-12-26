---
"met-components": minor
---

`<met project preset="report">` and `"report-plain"` justify figure captions, so report pages no longer set `caption-align="justify"` on every figure or through `figure-defaults`. A figure's own `caption-align`, its grid's `figure-defaults` and the project's `figure-defaults` still win.

The project page guide shows each reference on lines of its own, and figures with a citation in the caption.
