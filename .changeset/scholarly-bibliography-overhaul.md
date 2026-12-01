---
"met-components": minor
---

Bibliography, references, citations and cross-references overhaul.

- **Fixes:** references no longer pick up DokuWiki's paragraph margins
  (a `legacy` bibliography now spaces entries exactly like an ordinary
  list); the legacy indent matches a plain DokuWiki list (40px, or the
  wrapper's indent inside `<met project-references>`); the pre-upgrade
  look matches the upgraded one, so nothing shifts when components load;
  `numbered`, `actions` and `backlinks` now work for every variant;
  reference actions are sized in em (they were ~8px on templates with a
  10px root font size) with 24px minimum targets and say which entry they
  act on; DOIs with `#`/`?` link correctly; previews wait for hover intent.
- **Typography:** references default to the journal convention - a step
  smaller than body text (0.92em, line height 1.55). `size="md"` keeps
  body size.
- **Bibliography:** new `hanging` and `cards` variants; `citation-style`
  (`author-year`, `numeric`, `superscript`); `marker`; `actions="always"`
  and `"hover"`; `dividers`; `columns="2"`; and `size`, `leading`, `gap`,
  `padding`, `inset`, `indent`, each taking a preset or an exact CSS value.
- **Cite:** several references in one citation (`ref="a b c"`, grouped by
  author, each item its own link), `mode="author"`/`"year"`, `prefix`,
  `suffix` and `collapse`; numeric citations with compressed ranges;
  `author-short` is derived from `authors` when omitted.
- **Xref:** short forms for Figure(s), Equation(s) and Section(s); heading
  targets are labelled with their text.
- **SEO:** multi-reference citations keep one real fallback link per
  reference; JSON-LD adds the issue and identifies works by their DOI URL.
