---
"met-components": minor
---

Bibliography: generated entries no longer repeat or append text. Text that restates a field is stated once, short supplementary wording (`[preprint]`, a note) is kept, and longer text the entry cannot place sends it to the new `enhanced` rendering: the authored text with only the recognised journal and a bare `doi:` formatted, never changed. `content-source="enhanced"` asks for it directly. Explicit `publication-title` and `container-title` now also guide how the rest of the text is read. A plain DokuWiki list inside `<met bibliography>` is read as references, with stable `ref-<hash>` anchors (`ingest="off"` keeps the list). Several extraction fixes: thin-space page ranges, `2019; 124: 14072– 14101`, `[preprint]` markers, abbreviated journals, a year repeated among the locators, and a container with no letter is no longer accepted. Manual and enhanced entries no longer export an inferred work type.
