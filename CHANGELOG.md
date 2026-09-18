# met-components

## 1.1.1

### Patch Changes

- 5de9f8b: Fix `<met-figure>` `captionMinWidth`/`caption-min-width` so it only widens the caption/figure reading column, not the configured media width. Previously, setting `captionMinWidth` wider than `width` also stretched the rendered image toward the caption's floor; the image now stays at its configured size, centered within the wider figure, in every fit mode (`cover`, `responsive`, `original`). Also fixes `captionMinWidth="0"`/`captionMinWidth={0}` to reliably disable the floor (it previously fell back to the 320px default in some cases).

## 1.1.0

### Minor Changes

- 9b973db: Added `<met-carousel>`/`<met-carousel-slide>` — a fade-transition image carousel with rich captions, an optional call-to-action link per slide, autoplay (paused off-screen, on a hidden tab, and on keyboard focus; disabled entirely under `prefers-reduced-motion: reduce`), keyboard/touch navigation, and clickable pagination. A drop-in, contract/manifest-driven replacement for the plain-HTML/Swiper-CDN carousel wiki pages previously had to embed by hand.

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

## 1.0.0

### Major Changes

- 5cdf533: Establish the v1 component architecture and public Web Component API.

  - Replace the previous wrapper architecture with the contract-driven native
    Custom Element bridge.
  - Redesign Figure and FigureGrid around explicit component contracts, schemas,
    figure descriptors/defaults, and centralized runtime configuration.
  - Rewrite the DokuWiki integration around dedicated leaf, inline, and container
    syntax handlers aligned with the new component contracts.

  This is a breaking v1 compatibility boundary. Existing custom-element markup
  and DokuWiki usage should be checked against the v1 documentation before
  production deployment.

## 0.2.0

### Minor Changes

- 709ebbd: Add custom element events and typings, touch pinch-to-zoom, and responsive image support.

### Patch Changes

- b540f65: Automate and validate DokuWiki plugin release metadata.

## 0.1.2

### Patch Changes

- f72b05d: Move met-components to a standalone repository.

## 0.1.1

### Patch Changes

- 1319977: Establish the release and CI workflow.
