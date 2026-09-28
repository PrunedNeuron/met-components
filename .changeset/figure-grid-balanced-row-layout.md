---
"met-components": major
---

Redefine `<met-figure-grid layout="row">` as a true balanced row of complete figures. Previously, `row` gave every image the same fixed media height (`rowHeight`) and let captions grow past their own image's width; a caption-heavy row could also wrap onto multiple lines despite the documented "single row" contract. `row` now solves for equal *total* figure height (image + caption together) across the whole row, preserves each image's real aspect ratio without cropping, constrains every caption to exactly its own image's width, and never wraps - a genuinely narrow container instead falls back to a deliberate single-column stack.

**Breaking:** the `rowHeight`/`row-height` prop is removed - it only ever meant something under the old fixed-media-height design. Sites whose `config.yaml` still sets `runtime.components.figure-grid.defaults.rowHeight` don't need to change anything: that key is now silently ignored rather than failing config validation. Any wiki markup using `row-height="…"` can simply drop the attribute; row layout no longer needs it.
