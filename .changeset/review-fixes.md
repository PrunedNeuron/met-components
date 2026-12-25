---
"met-components": patch
---

Fixes from a review of every component:

- Math: characters outside the font's base set (Cyrillic, more Greek and script letters) load instead of showing as missing, and a formula no longer blanks while it is typeset again.
- Attribute values with an old name (`fit="natural"`, `layout="column"`, `soft` and `subtle` shadows) mean the same with and without JavaScript.
- Figure: the button that opens the lightbox is named after its image, and card and frame figures no longer overflow narrow containers.
- Table: a table that scrolls down inside `max-height` can be reached and scrolled from the keyboard.
- Tabs: the docked bar follows right-to-left text, Tab closes the More menu, and the indicator follows a later `align` change.
- Slider: generated slide names follow added and moved slides, and autoplay no longer stays paused after a slider moves under the pointer.
- Card grid: switching `sort` off restores the written order.
- Project section: later changes to `heading`, `heading-level` and `kind` are shown.
- `<met xref>` names tables, tabs and project sections by their own titles.
