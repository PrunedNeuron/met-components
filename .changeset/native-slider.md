---
"met-components": minor
---

Add `<met slider>` / `<met slide>`: a native, dependency-free slideshow to replace the Swiper-based carousel. Slides are server-rendered light-DOM HTML (figure, picture and caption in the page's first response), moved by native scroll-snap on touch screens, with six variants (classic, hero, gallery, cards, thumbs, editorial), container-query responsive tiers with a purpose-made phone design for every variant (peek cards, controls under the slides, no arrows on touch screens) an optional `mobile-variant` to choose a different design on phones, and `radius`, `shadow`, `border`, `border-color` and `accent-color` to restyle any variant without CSS, keyboard and autoplay governance, `met-slider-change` events and an `ImageGallery` in the page's structured data. `variant="classic"` reproduces the carousel's desktop look, also inside the Bootstrap3 DokuWiki template. The carousel is unchanged.
