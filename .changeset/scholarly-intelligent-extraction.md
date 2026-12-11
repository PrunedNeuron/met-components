---
"met-components": minor
---

References written as ordinary text now become formatted, structured entries:

- With `extract="auto"` or `strict`, a reference string such as `Chen, J.-Y., ..., 2021: Title. Journal of Hydrometeorology, 22, 2617–2631, https://doi.org/...` is shown as a generated entry (journal in italics, every presentation setting applied) whenever the text was read completely and nothing authored would be lost. Extra wording, links or formatting the generated entry would drop keep the authored text.
- `content-source` is now predictable. `manual` shows the authored body. `auto` shows a generated entry only for text that was read and can be rebuilt. `generated` (the default) does the same, and with extraction off generates only when the attributes complete the entry type. With no body, every source shows the metadata entry. Partial attributes no longer truncate an authored entry to a stub.
- The extractor reads more conventions: Vancouver, Harvard, APA, AMS and department style; `and others`; statuses (`in press`, `submitted`, `in preparation`); chapters (`In: Editors (Eds.), Book`); proceedings; reports and theses with their numbers; publishers; ISBN, ISSN and PMID; and DOIs taken from link targets. It infers the entry type and abstains on any field where two readings compete. The same rules drive the PHP renderer, so the server and browser agree.
- An attribute corrects only its own field; the rest is still read from the text. Removing an attribute in the browser restores the extracted value. The server's `data-met-extracted` payload is a fingerprinted raw extraction, never stale after an edit.
- On the server, every presentation setting follows reference → bibliography → site configuration → default, as in the browser. An invalid value falls through to the next level.
- New `status` and `number` attributes on `<met reference>`. Exports use the inferred type: preprints are `@misc` / CSL `article` / RIS `UNPB`, and incomplete author lists end in `and others` (BibTeX) or carry a CSL note instead of being presented as complete.
- `strict` reports conflicts, ambiguous fields, unread text and the reason a body was kept, in a `data-met-reference-diagnostics` attribute on the reference (and the console during development).
- A generated entry replaces the authored text only when it shows everything the text said. A PMID, ISSN, ISBN on a non-book, a full date, an arXiv id beside a DOI, an issue without a volume, a link to anything but the shown identifier, or sub/superscript and code all keep the authored text. Nested links and formatting (`<em><a>…</a></em>`, bold inside italics) are read the same way by the browser and the server.
- An explicit `year` overrides a contradicting date in the text, and the citation, entry and CSL/BibTeX exports agree. A year suffix (`2016a`) is kept only when it belongs to the shown year.
- Replacing or editing a reference's text, or a link in it, updates the entry even while a generated entry is shown. Standalone references follow changes to the site's bibliography defaults.
