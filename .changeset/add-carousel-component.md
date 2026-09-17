---
"met-components": minor
---

Added `<met-carousel>`/`<met-carousel-slide>` — a fade-transition image carousel with rich captions, an optional call-to-action link per slide, autoplay (paused off-screen, on a hidden tab, and on keyboard focus; disabled entirely under `prefers-reduced-motion: reduce`), keyboard/touch navigation, and clickable pagination. A drop-in, contract/manifest-driven replacement for the plain-HTML/Swiper-CDN carousel wiki pages previously had to embed by hand.

A caption's preferred authoring form is nested BODY CONTENT — real markup, not a quoted string, and the same rich-caption pipeline (links, inline formatting, math) every other caption in this project already uses:

```
<met carousel label="PROM highlights">
    <met carousel-slide
        src="..."
        alt="..."
        title="PrePEP Conference"
        href="https://indico.kit.edu/e/prepep"
        target="_blank">
        From 17 to 21 March, the PrePEP conference offered
        <strong>84 oral presentations</strong>, including 9 invited keynotes.
    </met>
    <met carousel-slide src="..." alt="..." title="PROM All-Hands Meeting 2024">
        The PROM All-Hands Meeting 2024 took place in Leipzig.
    </met>
</met>
```

The compact `caption="..."` attribute remains fully supported as an alternative — useful for short captions or programmatic/JS authoring. When a slide has both, the body wins (never concatenated). Every `<met carousel-slide>` needs its own `</met>`, even with no body content at all (`<met carousel-slide src="..." title="..."></met>`) — it's no longer a self-closing leaf.

Built on Swiper 14 Core, confined to its own lazily-loaded chunk — pages without `<met-carousel>` pay no cost for it.
