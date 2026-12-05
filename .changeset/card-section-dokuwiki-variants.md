---
"met-components": patch
---

`met-card-section` `stats` and `actions` work with the markup DokuWiki writes. DokuWiki wraps each list item's content in `<div class="li">`, so the figure in a `stats` item was not enlarged; and it puts links in a `<p>`, so `actions` links were not spaced as a row. Both now match the component's own examples.
