---
"met-components": minor
---

Bibliography, reference and citation fixes, new presentation options, optional metadata extraction, and a redesigned citation preview:

- A `<met cite>` inside a figure or figure-grid `caption` now renders and links. Lightbox copies of a caption are not counted as extra citations.
- Selecting and copying rendered references copies only the text shown, not both the authored and the generated version.
- New `container-style` (`italic`, `plain`, `bold`) and `title-style` (`plain`, `italic`, `quoted`) on `<met bibliography>` and `<met reference>`, and `exports` (`bibtex ris csl`, or `none`) on the bibliography. Defaults are unchanged: italic journal, plain title, BibTeX only.
- New `doi-style` on `<met bibliography>` and `<met reference>`: `url` (default, the full https://doi.org/ address), `doi` (`doi:10.xxxx/...`), `label` (`DOI: 10.xxxx/...`), `identifier` (the bare identifier), `link` (the word DOI) or `none`. Every visible form links to doi.org.
- DOIs and URLs in generated entries read cleanly: `https://doi.org/10.1175/1520-0426(1985)002<0357:DRSLIC>2.0.CO;2` rather than its percent-encoded form, while the link stays correctly encoded. A DOI given as an encoded doi.org URL is stored decoded (so copies and exports are clean too), and escapes that would hide control or invisible characters stay visible.
- New `extract` (`off`, `auto`, `strict`) fills missing reference metadata from the authored body, for citation labels, previews, exports and search-engine data. It never changes what the entry displays, and authored attributes always win. It defaults to `off` and can be set site-wide in the runtime configuration.
- BibTeX export keeps title capitalization, writes DOIs and URLs unescaped, and keeps the year suffix out of `year`; RIS and CSL-JSON exports are new.
- Numbering is per bibliography, including nested ones. An unresolved number shows `?` instead of `1`. A lone superscript citation stays superscript. Each number hidden inside a compressed range (`1–3`) can still be reached with the keyboard and screen readers.
- New `scope` on `<met cite>` names the bibliography whose numbering and style apply.
- The citation preview has left-aligned text, a cleaner publication line, and buttons to open the DOI, copy the DOI, copy the citation and go to the entry. On touch screens a first tap opens it. On narrow touch screens it becomes a bottom sheet you can swipe down to dismiss.
- Pages with citations load less script: the preview (about 13 KB gzipped) is fetched on the first hover, focus or tap, and the metadata extractor only when extraction is on.
