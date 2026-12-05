---
"met-components": patch
---

met-card-grid: rows are now separated by a real `row-gap` and each card resets its own subgrid row-gap to 0, so no blank row-gap is left below the last row (previously a per-card `margin-block-end`). Card heights, row alignment and section offsets are unchanged.
