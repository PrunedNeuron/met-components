---
"met-components": minor
---

DokuWiki plugin: each `<met card-grid>` is described in the page's JSON-LD as a schema.org `ItemList` (name, subtitle, link and image exactly as authored on each card; nothing is inferred), on by default. A grid or card opts out with `schema="none"`; the whole feature with the new `seo_cards` setting. A page whose content is card grids becomes a `CollectionPage` unless it declares its own page type or has a project/entity; links are only emitted when safe.
