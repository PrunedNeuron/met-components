---
"met-components": patch
---

`<met tabs>` on a phone no longer runs its tab strip past the edges of a card (or any bordered, shaded, tinted or clipping box narrower than the screen) it sits in: the strip stays in the card and scrolls there. In the page's own column it still runs to the screen's edges. New optional `short-label` on `<met tab>`: the text its button shows on a narrow strip (under 640px), e.g. `label="P1: QPE" short-label="P1"`, with the full label kept as the tab's accessible name. Without it nothing changes.
