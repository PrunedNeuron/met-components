---
"met-components": minor
---

Bibliography, references, citations and cross-references overhaul.

- **Fixes:** references no longer pick up the site's paragraph styles
  (DokuWiki wraps each entry in a `<p>`; site rules such as
  `.dokuwiki .page p { margin; font-size: 1rem }` made entries loose and
  kept them at body size); a `legacy` bibliography now matches an ordinary
  list on the same site - its bullets, 40px indent (or the wrapper's inside
  `<met project-references>`), and the site's own list gap and line height
  (`--list-item-gap`, `--list-line-height` where the site defines them);
  `<met project-references>` follows those site tokens too; the pre-upgrade
  look matches the upgraded one, so nothing shifts when components load;
  `numbered`, `actions` and `backlinks` now work for every variant;
  reference actions are sized in em (they were ~8px on templates with a
  10px root font size) with 24px minimum targets and say which entry they
  act on; DOIs with `#`/`?` link correctly; previews wait for hover intent.
- **Typography:** references default to the journal convention - a step
  smaller than body text (0.92em, line height 1.55). `size="md"` keeps
  body size.
- **Bibliography:** redesigned `plain` (minimal, hairline rules), `soft`
  (one subtle panel) and new `cards` variants with quiet text actions;
  `citation-style` (`author-year`, `numeric`, `superscript`); `marker`;
  `actions="always"`; `dividers`; `columns="2"`; and `size`, `leading`,
  `gap`, `padding`, `inset`, `indent` and `radius`, each taking a preset or
  an exact CSS value; corners follow the site's own `--radius-*` tokens. `label` is optional (named after the page heading above it),
  the section has the `doc-bibliography` role, every variant adapts to its
  own width, and without JavaScript every variant reads as a plain list.
- **Cite:** several references in one citation (`ref="a b c"`, grouped by
  author, each item its own link), `mode="author"`/`"year"`, `prenote`,
  `postnote` and `collapse`; numeric citations with compressed ranges;
  `author-short` is derived from `authors` when omitted.
- **Previews:** the citation/cross-reference preview card is borderless,
  lifted by its soft shadow alone (a border returns in forced-colors mode).
- **Xref:** short forms for Figure(s), Equation(s) and Section(s); heading
  targets are labelled with their text.
- **SEO:** references with metadata but no written text get their entry
  text in the page HTML; multi-reference citations keep one real fallback
  link per reference; JSON-LD adds the issue, page range, structured
  author names, and identifies works by their DOI URL.
