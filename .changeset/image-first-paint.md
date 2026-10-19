---
"met-components": minor
---

Images now appear with the page instead of after the JavaScript. The DokuWiki plugin renders each figure, legacy image grid, carousel (its first slide) and card image as a plain image inside the component, so the browser starts downloading it with the HTML, readers without JavaScript see it, and its space exists from the first paint. The upgraded component reuses the same download and hides the plain copy, so nothing is fetched or announced twice. Figures showing this wiki's own media also get their image size filled in, so their space is reserved before the image arrives. Entrance animations no longer hide content that was already on screen, and no longer replay when a component is re-inserted.
