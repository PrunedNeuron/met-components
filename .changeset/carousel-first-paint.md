---
'met-components': patch
---

Fix the carousel's first-paint layout shift: before it upgrades, a carousel's fallback image now sits in the same centered, width-capped box as the enhanced carousel, stays visible whichever of `<met-carousel>`/`<met-carousel-slide>` upgrades first, and hands over to the enhanced image without a blank or fade-in frame.
