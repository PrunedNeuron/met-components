---
"met-components": minor
---

Added `captionAlign="justify"` to `<met-figure>`/`<met-figure-grid>` (and each grid item's own `captionAlign` override), and a new `captionTextWrap`/`caption-text-wrap` prop controlling the CSS `text-wrap` behavior of the title/caption block independently of alignment: `"wrap"` (default), `"balance"`, `"pretty"`, `"stable"`, or `"nowrap"`. Both are collection-inheritable via FigureGrid's `figureDefaults`, and `captionTextWrap` is also settable per-item in the legacy `images[]` array, matching `captionAlign`/`captionStyle`. Figure's own single-image lightbox caption also picks up both.
