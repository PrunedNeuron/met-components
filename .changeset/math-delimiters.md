---
"met-components": minor
---

Delimited math - `$…$`, `$$…$$`, `\(…\)`, `\[…\]` and `equation`/`align`/`gather`/... environments - now renders in every component's body content (card sections, tabs, text, sections, table cells...), not only in captions. The DokuWiki plugin turns it into `<met-math>` on the server (syntax/mathdelim.php), with the pre-rendered MathML fallback, page-wide numbering and copy-as-LaTeX every `<met math>` has; content the plugin never saw (documentation pages, HTML inserted by script, math inside `**bold**`) is handled in the browser by a scanner that loads only when the text really contains math. `$` follows pandoc's rule, so prices ("$5 and $10") stay text; `\$` is a literal dollar; code, `[data-no-math]` and other components' data are left alone. Outside component content the plugin leaves delimited math to a site-wide math plugin exactly as before; the new `math_delimiters` setting (`components`, `everywhere`, `off`) changes that.
