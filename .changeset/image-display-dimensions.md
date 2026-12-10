---
"met-components": patch
---

Image components now size their `<img>` for display instead of for the
file. A figure with `width="800"` over a 4454 × 3332 photo writes
`width="800" height="598"` on its server fallback and its upgraded image.
Before, both carried the file's 4454 × 3332, and the hidden fallback
reported that size to Lighthouse. The file's own size stays on
`intrinsic-width` / `intrinsic-height` and still drives the aspect ratio,
`fit="original"` and the responsive copies. Pages look the same.

- One dimension helper, `inc/image/dimensions.php`, mirrored by
  `src/shared/imageDimensions.ts`, is shared by figures, cards, slides,
  logos and the docs compiler. A shared fixture tests that both behave the
  same.
- An incomplete intrinsic size no longer writes half a `width`/`height`
  pair.
