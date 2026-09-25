# met-components

## 1.4.0

### Minor Changes

- 5eb96c8: Fix `<met-project>`'s composition to match the CORSIPP prototype's full article structure, not just its outer card. Adds a `layout="article" | "box"` prop (`article` is now the default): a project-scoped hero gutter, a direct `<met-tabs>` child integrated edge-to-edge and bounded by exactly one divider line above and below, prototype-equivalent panel padding, and a centered 930px reading column - all driven by the project's own available width via a container query, with a documented `--met-project-article-inline` / `--met-project-article-pane-inline` / `--met-project-reading-width` escape hatch. `layout="box"` preserves the previous plain generic-card behavior.
- 4c2f8bf: Add `<met-project>`, the top-level visual/container primitive for project pages - a light-DOM wrapper reproducing the CORSIPP prototype's outer article/card surface (elevated background, quiet border, soft shadow, 16px radius, clipped overflow, no content padding by default), with `variant`/`width`/`max-width`/`background`/`shadow`/`border`/`radius`/`overflow`/`padding` props and matching `--met-project-*` CSS custom properties.

### Patch Changes

- 9ec18ad: Fix `<met-project layout="article">` rendering far narrower than intended on a real mobile DokuWiki page (surrounding page-template chrome was compounding with the card's own gutter, producing a ~310px card on a ~402px viewport). `<met-project>` can now break out of that ancestor padding when nested inside DokuWiki's own `.page`/`#dokuwiki__content` wrapper, using nearly the full mobile content column - **opt-in** via the new `--met-project-dokuwiki-gutter` custom property (defaults to `0px`, a genuine no-op), since this component cannot know a specific deployment's real ancestor padding on its own; set it once to your own measured value. Also replaces several fixed/breakpoint-based `layout="article"` spacing rules with continuous, container-query-driven (`cqi`) formulas, and the reading-column measure with a `rem`-based one - same desktop appearance, smoother scaling at in-between widths. New public CSS custom properties: `--met-project-dokuwiki-gutter`, `--met-project-dokuwiki-outer-gutter`, `--met-project-article-pane-top`, `--met-project-article-pane-bottom`.
- 6dcba6a: Fix `<met-project layout="article">`'s composition against real DokuWiki-generated markup. A heading before a project's own `<met-tabs>` (the recommended structure) makes DokuWiki wrap everything after it in `<div class="level{N}">`, so `<met-tabs>` was never actually a direct child of `<met-project>` on a real page - every hero/tabs/panel/reading-column selector now accounts for both that shape and the direct-child (no-heading) shape, confirmed against a real DokuWiki parse/render pass. Also fixes the tab-strip's own inline inset, which the `--met-tabs-padding-inline` custom property could never actually apply for `variant="soft"` (CORSIPP's own variant) or most other Tabs variants, since Tabs.css hardcodes a literal `padding-inline: 0` for them - now set via the standard `::part(tablist)` Shadow Parts API instead, which correctly overrides it.

## 1.3.0

### Minor Changes

- 7963702: Add first-class scholarly citations, bibliographies, references, and figure cross-references with accessible previews, tab-aware fragment navigation, progressive enhancement, and DokuWiki authoring support.
- 726c8d5: Added `variant="legacy"` to `<met-tabs>` — compatibility styling matching the previous Bootswrapper/DokuWiki tab appearance (index-card tabs joined to a single bottom divider, bold active tab) while running through the exact same WAI-ARIA tablist engine, keyboard behavior, and URL sync as every other variant. Pair it with `overflow="wrap"` to reproduce the old wrapped Bootstrap tab row at narrow widths.

### Patch Changes

- 9a99d6b: Fix excessive vertical whitespace above a `FigureGrid`'s shared caption when it contains slotted `<met-figure>`/`<wiki-figure>` children in `layout="grid"` or `layout="justified"`. Each slotted figure's standalone 2rem margin no longer stacks on top of the grid's own caption spacing; standalone figures are unaffected.

## 1.2.0

### Minor Changes

- 0f364f3: Added `<met-tabs>`/`<met-tab>` — a progressively-enhanced, accessible tab system for organizing long scientific pages into sections, replacing the legacy third-party `<tabs>`/`<pane>` DokuWiki syntax. Panels are server-rendered fully visible and stacked when JavaScript doesn't load, with a server-rendered fallback heading per tab; enhancement is atomic (a duplicate id, missing id, or every tab disabled leaves the fallback content intact). Enhanced `<met-tabs>` provides a full WAI-ARIA tablist with keyboard navigation (roving tabindex, Home/End, auto/manual activation, loop), five visual variants (`soft`/`underline`/`minimal`/`pill`/`bordered`), a horizontal or vertical (`orientation`) tab list built entirely from CSS logical properties (correct in right-to-left writing modes with no separate stylesheet), CSS-only entrance transitions honoring `prefers-reduced-motion`, and URL/hash deep-linking with descendant reveal (a fragment targeting an element inside an inactive panel activates and scrolls to it without rewriting the URL) — the foundation for future scholarly citation cross-references.

  Layout is responsive via CSS container queries scoped to the component's own available space, not the viewport (`fit`, `overflow`, `scrollControls`); `density="auto"` (the default) scales tab/tablist padding continuously with container width via `clamp()` and CSS Container Query Length units, rather than snapping between fixed breakpoints. A broad set of CSS custom properties is exposed for fine-grained visual customization (padding, radius, colors, border width, underline thickness, focus-ring styling) beyond the built-in variants.

  A new DokuWiki `flow` authoring content model (`<met tab>`'s body) supports genuine nested document flow — paragraphs, headings, lists, tables, links, math — interleaved with nested met-components, not just an atomic capture.
- a7dbc6d: Added `captionAlign="justify"` to `<met-figure>`/`<met-figure-grid>` (and each grid item's own `captionAlign` override), and a new `captionTextWrap`/`caption-text-wrap` prop controlling the CSS `text-wrap` behavior of the title/caption block independently of alignment: `"wrap"` (default), `"balance"`, `"pretty"`, `"stable"`, or `"nowrap"`. Both are collection-inheritable via FigureGrid's `figureDefaults`, and `captionTextWrap` is also settable per-item in the legacy `images[]` array, matching `captionAlign`/`captionStyle`. Figure's own single-image lightbox caption also picks up both.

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
