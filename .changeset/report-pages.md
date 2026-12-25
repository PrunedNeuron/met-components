---
"met-components": minor
---

Project pages are much shorter to write. `<met project preset="report">` (or `report-plain`, without the card) needs only the title, a byline and plain text in tabs: the plugin adds the byline section, the justified body, the references section and the shared tab and bibliography settings. Anything you write yourself still wins, and existing pages render as before.

- `<met cite ref="kotsche-2025">` cites by first author and year; reference ids are no longer needed.
- `<met project figure-defaults='{...}'>` sets attributes for every figure on the page.
- Without JavaScript, a citation shows its author and year instead of its id.
