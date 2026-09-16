---
"met-components": minor
---

Added `<met-carousel>`/`<met-carousel-slide>` — a fade-transition image carousel with captions, an optional call-to-action link per slide, autoplay (paused off-screen, on a hidden tab, and on keyboard focus; disabled entirely under `prefers-reduced-motion: reduce`), keyboard/touch navigation, and clickable pagination. A drop-in, contract/manifest-driven replacement for the plain-HTML/Swiper-CDN carousel wiki pages previously had to embed by hand:

```
<met carousel label="PROM highlights">
    <met carousel-slide
        src="..."
        alt="..."
        title="..."
        caption="..."
        href="..."
        action-label="More Information">
    <met carousel-slide src="..." alt="..." title="..." caption="...">
</met>
```

Built on Swiper 14 Core, confined to its own lazily-loaded chunk — pages without `<met-carousel>` pay no cost for it.
