---
"met-components": patch
---

Build: the pruner now also removes the glyph-metrics chunks of MathJax fonts that `build.config.yaml` did not select (two of three shipped unused, about 171 KB raw / 40 KB gzip).
