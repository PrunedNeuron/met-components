---
"met-components": minor
---

Every bibliography entry can be cited, and a citation that finds nothing says so.

- Tabs may repeat a paper under the same `<met reference id>`. The plugin gives later ones their own anchor (`ori-2020-2`), and a citation goes to the entry in its own tab.
- DokuWiki's edit preview shows a note at a citation that names no reference, or more than one, with the names that work in that tab. Readers never see it.
- Author lists and years with a slip in them are read for citations and exports: missing or repeated initials, "and co-authors", a group's name after "et al.", "1992b.:". Such an entry keeps its own wording.
- An entry whose authors or year cannot be read is cited by the words it opens with (`campaign-2023b`).
