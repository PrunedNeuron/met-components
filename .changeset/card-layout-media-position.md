---
"met-components": minor
---

`met-card` gains `layout` (`vertical|horizontal|auto`), `media-position` (`top|bottom|start|end|overlay|background`) and `media-width`. `auto` switches by the card's own width (container query). Cards that are not the plain vertical/top stack lay out their own content, still spanning the grid's shared rows (equal height) and contributing nothing to the grid's shared track aggregate. Defaults are unchanged.
