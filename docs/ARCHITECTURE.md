# Architecture

What this project is, how it is built and why. Commands are in
[DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md); the history of a decision is in
`git log`. Code comments cite sections by number, so keep the numbers.

Some older comments cite `design.md`, `TABS.md` or `implementation.md`. Those
were planning documents and are no longer in the repository; the comment
itself is the record.

## 1. What this project is

A library of content components for scientific wikis: figures, figure grids,
sliders, tables, math, citations and bibliographies, tabs, cards and project
pages. Components are written in TypeScript, shipped as native custom elements
(`<met-figure>`), and packaged as one DokuWiki plugin. SPP2115 and RealPEP
install that plugin; neither is a dependency of this repository.

Authors write wiki markup such as `<met figure src="..." caption="...">`. The
plugin turns it into HTML on the server, and a small loader upgrades the
elements it finds on the page.

Constraints that shape everything else:

- The server has no Node and no build step. Only build output is deployed.
- Pages must be readable before, and without, JavaScript.
- Published pages must keep working across releases (§8).
- Wiki editors are trusted, but their markup is still filtered: DokuWiki
  attributes by contract category, rich text by DOMPurify.

| Technology | Used for |
| --- | --- |
| React 19 | Components with interactive state (Figure, Tabs, Card, ...) |
| Plain custom elements | Light-DOM components (Table, Slider, Project, Card grid) |
| Vite (Rolldown), Lightning CSS | Bundling, one lazy chunk per component |
| MathJax v4 | All math (§4) |
| DOMPurify | Sanitizing rich text in captions |
| Valibot | Validating the site configuration and structured props |
| Lucide | Icons, through the registry in `src/shared/icons/` |
| PHP (DokuWiki plugin API) | Parsing, server-side HTML, metadata, images |
| Vitest, Playwright, axe | Logic in jsdom; layout and interaction in Chromium |
| Biome, rumdl, typos, Knip | Lint, Markdown, spelling, unused code |
| Storybook | Component reference (§7) |

Exact versions are in `package.json`.

## 2. Architecture

```text
Wiki page:  <met figure src="..." caption="...">
   |
   |  dokuwiki-plugin/metcomponents/syntax/*.php   parse (§10)
   |  dokuwiki-plugin/metcomponents/inc/           filter, render, metadata
   v
Page HTML:  <met-figure src="..." caption="...">plain fallback</met-figure>
   |
   |  met-components.js (src/bootstrap.ts), injected by action.php
   |  finds the met-* tags on the page, imports only their chunks
   v
Custom element upgrades and renders
```

**Contracts are the source of truth.** `src/contracts/<name>.contract.ts`
declares a component's tag, props, types, defaults, security category,
authoring model, events, slots and CSS parts. `src/contracts/registry.ts` lists
them. Everything else reads the contracts:

| Consumer | How |
| --- | --- |
| Custom-element adapter | attribute names, types, aliases (§6) |
| PHP plugin | `dist/component-manifest.json` (§10) |
| Site configuration | validation schema and injectable defaults (§12) |
| Docs, builder, API tables | directly (§7) |
| Editors and React types | generated metadata (§13) |

| Folder | Contents |
| --- | --- |
| `src/components/` | one folder per component, plus its `.mdx` page |
| `src/entries/` | one file per tag; `bootstrap.ts` imports them lazily |
| `src/custom-elements/` | the adapters (§6) |
| `src/shared/` | lightbox, rich text, math, citations, icons, hooks |
| `src/config/` | built-in defaults and the site-configuration schema |
| `src/components/docs/` | the documentation system (§7) |
| `dokuwiki-plugin/metcomponents/` | the deployable plugin |

`src/register.ts` registers everything eagerly and exists only for `pnpm dev`.

**Build.** `pnpm run build` type-checks, bundles into
`dokuwiki-plugin/metcomponents/dist/`, then runs the steps in
`scripts/build-post-build.mjs`: component manifest, editor metadata, removal of
unused math fonts, math pre-rendering, plugin CSS and the asset map.
`scripts/check-bundle-size.mjs` fails the build when a chunk outgrows its budget
or when a page would load code it does not need, for example React for a table.

## 3. The public components

| Family | Components |
| --- | --- |
| Media | Figure, Figure grid, Slider > Slide |
| Page | Project > Header, Section, Body, References; Tabs > Tab; Text |
| Collections | Card grid > Card > Card section; Hero; Logo grid > Logo; Section |
| Data | Table (DokuWiki syntax, or composed of head, body, foot, row, cell) |
| Scholarly | Math, Cite, Bibliography > Reference, Xref |
| Metadata | SEO (no visible output) |

Three ways a component is implemented:

- **Shadow DOM with React** (`defineMetElement`): Figure, Figure grid, Tabs,
  Card, Card section, Math and the scholarly components.
- **Light DOM with a small script** (`defineMetLightElement` or a plain
  element): Table, Slider, Text, Card grid, Project and its parts. Their styles
  live in `inc/*.css` and apply before any script runs.
- **Server only**: Hero, Logo grid, Logo, Section, SEO and the table parts have
  no custom element.

**Project pages.** `project-body` and `project-references` are presets of
`project-section`. `<met project preset="report">` goes further: from a title,
a byline and plain tab content, it adds the sections and the shared attributes
itself. `PROJECT_PRESETS` in `src/contracts/project.contract.ts` defines the
presets; `inc/project.php` applies them to the parsed page before it is
cached, so the renderer and the metadata see the same page as if every section
had been written out. Three rules keep it predictable:

- An attribute the author wrote always wins over the preset.
- A tab or header that contains a section of its own is left alone.
- Other presets (`page`, `card`, `article`) never restructure anything.

**Shared, not copied.** Figure and Figure grid use one lightbox
(`shared/Lightbox.tsx`), one open/close state (`shared/useLightboxState.ts`),
one set of frame props (`FRAME_PROP_CONTRACT` in `src/contracts/propGroups.ts`)
and one set of rules for alt text and lightbox intent. If a fix is needed in
both, it belongs in `src/shared/`.

### Props and booleans

Booleans follow HTML: `<met figure zoomable>` is true, `zoomable="false"` is
false, and leaving it out means "not set", so presets and site defaults can
apply. Older spellings (`modifiers="card"`, `lightbox-caption="false"`) still
work next to the dedicated props.

### Design tokens

`build.config.yaml` defines colors, radii, motion and the math font;
`scripts/generate-design-tokens.mjs` writes `src/shared/generated-tokens.css`.
Never edit that file. Global tokens are `--met-color-*`, `--met-radius-*` and
`--met-duration-*`; components add their own (`--met-figure-*`) and expose
`::part()` where they use Shadow DOM.

The scholarly components also read a site's own tokens (`--list-item-gap`,
`--radius-lg`, `--color-border`, ...) after their `--met-*` properties and
before the built-in value, so a bibliography matches the site's lists without
configuration.

## 4. Math rendering

MathJax v4 renders all math. `math.font` in `build.config.yaml` chooses the
font; only that font ships, from `dist/`, never from a CDN.

- MathJax loads only when a page shows math. Fade and scroll sliders typeset
  only the slides being presented, and lightboxes and citation previews wait
  until opened.
- `shared/mathRenderer.ts` renders `<met-math>`; `shared/richTextCore.ts`
  typesets math inside captions, cells and prose.
- Read `src/shared/mathjax/engine.ts` before changing anything here. It
  explains why the modular API is used instead of the combined bundles, and
  two bugs that are easy to reintroduce.
- An invalid expression shows MathJax's own error, and `<met-math>` fires
  `met-math-error`. There is no units package: write `^\circ`, not `\degree`.
- Copying rendered math copies its LaTeX (`shared/copyableMath.ts`). Use
  `shadowRoot.getSelection()` there; `getComposedRanges()` is retargeted to
  `document.body`.

`node scripts/measure/perf.mjs /tmp/math.json --math-network --runs 3` compares
download sizes.

## 5. The lightbox

`shared/Lightbox.tsx` is a native `<dialog>` opened with `showModal()` inside the
shadow root. The top layer avoids the problem that `position: fixed` breaks
under an ancestor with `transform`, `filter` or `contain`.

Keep these, they look redundant but are not:

1. Focus is returned by hand on close. Chromium does not restore it for a
   dialog in Shadow DOM.
2. The close button is focused by hand on open. The browser would pick the
   first focusable element.
3. `useScrollLock.ts` is needed. A modal dialog does not stop the page behind
   it from scrolling.

jsdom has no `showModal()` or `close()`; `src/test-setup.ts` supplies stand-ins.

Image and caption share the height by measurement
(`shared/useLightboxCaptionHeight.ts`). Zoom, pan, pinch and arrow keys are in
`shared/useLightboxZoom.ts`, swiping in `shared/useLightboxSwipe.ts`.

## 6. The custom-element adapters

`src/custom-elements/defineMetElement.ts` wraps a React component:

- **Attributes to props** by the contract. Presence counts, not truthiness, so
  `<met-figure lightbox>` and `alt=""` both work.
- **Props to attributes** for simple values. Structured props (`images`,
  `figure-defaults`) are not written back.
- **Early assignment.** A property set before the element's code has loaded is
  kept (`upgradeProperty.ts`).
- **Shared stylesheets.** All instances adopt the same parsed `CSSStyleSheet`.
- **Moves keep state.** `connectedMoveCallback` and a deferred disconnect stop a
  reorder from resetting a card.
- **Aliases.** One implementation serves `met-figure` and `wiki-figure`; value
  and attribute aliases are declared in the contract and resolved in
  `contractAttributes.ts`.

`defineMetLightElement.ts` does the same for elements whose own children are the
content. A shadow root without a `<slot>` would hide those children.

Events (`met-figure-open`, `met-tabs-change`, ...) bubble and cross shadow
boundaries. Their types are in `shared/customElements.d.ts`.

## 7. Documentation

The component reference is Storybook, hosted at
[met-components.pages.dev](https://met-components.pages.dev/). Its facts come
from the contracts. TypeScript docgen is off: it cannot describe custom
elements.

```text
DokuWiki source --parse--> DocNode tree --print--> DokuWiki tab
                              |
                           compile (a port of the PHP renderer)
                              |
                           HTML tree ---> HTML tab, React tab, live preview
```

- **The compiler is a verified port.** Every example is also rendered by the
  real plugin in a pinned DokuWiki; `tests/fixtures/docs/expected/` holds the
  result and Vitest compares the two. Regenerate fixtures only from real PHP.
- **Unknown content stays intact.** Markup the parser does not model is kept
  as written and marked "render on a wiki".
- **The preview is safe.** It is built with DOM calls, never `innerHTML`.
- **Descriptors** (`src/components/docs/descriptors/`) hold what a contract
  cannot know: summary, examples, presets, prop groups.
- **Examples that depend on scrolling or screen width** set `window` in the
  descriptor. They render in a frame with its own viewport
  (`builder/FramedPreview.tsx`), so sticky parts, scroll animations and media
  queries behave as on a page.

Tests keep it complete: `docsCoverage.test.ts` requires a page, stories and
an editor for every component and prop, and `builder/controls.test.tsx` requires
every control to change the output. The `storybook` Playwright project checks the
built site.

## 8. Backward compatibility

Published pages depend on every spelling that ever shipped.

1. **Tags and syntax** keep their old form forever (`wiki-figure`, `<wc ...>`).
2. **Props** are added, not replaced. The old name keeps working beside it.
3. **Removal** needs a strong, stated reason. The few old names meant to go away
   are listed in [DEPRECATIONS.md](DEPRECATIONS.md).

## 9. Settled decisions

Revisit these only with new information.

- **No `:dir()` in component CSS.** Lightning CSS lowers it to `:lang()`, which
  does not match `dir="rtl"`. Set an attribute from the computed direction.
- **Structured data goes in the head**, not in the page body. Components record
  what they know during the metadata render; `action.php` `injectSeo()` writes
  one JSON-LD graph plus Open Graph and Google Scholar tags. `inc/seo.php` holds
  the rules, `inc/seo-build.php` builds the graph. Order of precedence:
  component prop, `<met seo>`, `~~META~~`, page content, site defaults.
- **The glass look** (blur, translucency) is a deliberate choice.
- **No npm package, no public lightbox component.** Both were considered and
  declined.
- **Dependencies** are updated when the new version has been run against this
  repository, not because it is the latest.

## 10. The DokuWiki plugin

`dist/component-manifest.json`, generated from the contracts, tells the plugin
which components exist, how each is parsed and how each attribute is filtered. A
new component normally needs no PHP. If the manifest is missing, a small
built-in list is used; unknown elements are never emitted.

DokuWiki needs one parser class per content shape:

| Class (`syntax/`) | Content | Examples |
| --- | --- | --- |
| `leaf.php` | none, block | `<met figure ...>`, legacy `images` grid |
| `inline.php` | none, inside a paragraph | `<met math ...>`, `<met cite ...>` |
| `container.php` | only listed components | figure grid, tabs, card grid, composed table |
| `flow.php` | any wiki content | tab, project section, card section, text |
| `rich.php` | one rich-text body | slide |
| `cell.php` | inline content | table cell |
| `figurecaption.php` | caption body of a figure | `<met figure ...>caption</met>` |
| `mathdelim.php` | `$...$` and `$$...$$` in prose | |

Things to know before changing them:

- **No root `syntax.php`.** With one present, DokuWiki 2023-04-04a silently
  ignores the `syntax/` folder.
- **`container.php` uses paragraph type `block`, `flow.php` uses `stack`.**
  Prose may follow a flow tag directly and needs its paragraph reopened.
- **Headings inside a flow container** are isolated from the page's section
  state, otherwise `</div>` tags end up outside the container.
- **A rich body is never live HTML.** It is escaped into the `caption`
  attribute; the browser sanitizes it before use.
- **Composed tables** compile to a native `<table>` on the server. A part in
  the wrong place is dropped with an HTML comment.

After parsing, `action.php` runs these passes over the instruction list
(`PARSER_HANDLER_DONE`), in this order: repair unclosed tags, apply project
presets, turn bibliography lists into references, resolve citations, add the
tabs preview.

**Before and without JavaScript.** The plugin writes real content into each
element: the image, the caption or heading, and links, with rich text reduced to
plain text. `inc/fallback.css` gives it the final layout's approximate size.
Tabs get a strip of links shown until the component takes over; if the script
never arrives, a CSS animation ends after `--met-tabs-pending-timeout` and the
sections appear stacked. `inc/noscript.css` and `inc/noscript-content.css` handle
readers without JavaScript.

**Table presentation.** `Table.element.ts` adds a shell around DokuWiki's table
and marks what CSS cannot derive from row and column spans (`data-met-head`,
`data-met-group`, ...). Everything else is native cell styling. A cell's own
colors win over every variant.

**Tests.** `test-syntax.php`, `test-seo.php`, `test-images.php` and
`test-docs-fixtures.php` run against the DokuWiki release production uses.

## 11. Figure grids

A grid has two forms, never mixed: nested `<met figure>` children, or the older
`images` attribute.

**Nested figures.** Children stay in the light DOM; the grid gives each one a
private slot (`shared/useFigureChildren.ts`) and restores the author's `slot`
afterwards. Figure and grid load independently, in either order, so a figure
stores its state in `shared/figureDescriptor.ts` before announcing it.

| Event from a figure | Meaning |
| --- | --- |
| `met-figure-request-open` | About to open. A grid with a gallery cancels it and opens its own. |
| `met-figure-state-change` | Resolved source, alt text, caption and lightbox state. |
| `met-figure-metrics` | Natural image size. |

`figure-defaults` applies to any figure prop marked `inheritable`. Precedence:
built-in, site configuration, `figure-defaults`, the figure's own attribute.

**`images` grids** render their own cells (`GridItem`) but share the rules for
alt text, captions and lightboxes. Reusing `FigureCore` was rejected: its
container queries exist for floated and full-width figures. A malformed entry is
dropped with a console message (`figureSpec.schema.ts`).

Layouts:

- `grid`: equal columns.
- `row`: every figure, caption included, ends at the same height. The caption's
  height depends on the width being solved for, so
  `shared/useRowBalanceLayout.ts` measures and repeats, normally 2 to 4 times.
- `justified`: rows of `target-row-height` filled to full width
  (`shared/justifiedLayout.ts`, a pure function).

Only images with a lightbox enter the shared gallery and its numbering.

## 12. Site configuration

A site can set defaults and theme tokens in DokuWiki's `conf/metcomponents.json`,
which survives plugin updates. Every step fails open: a missing or invalid file
means built-in defaults.

1. `action.php` writes the file into the page head as data. No extra request.
2. `src/bootstrap.ts` validates it (`shared/runtimeConfigStore.ts`) once the page
   has a component. Only that module contains the validator.
3. Elements wait for the result before their first render, so nothing flashes.

What a site can set:

- **Component defaults**: props marked `configurableDefault` in the contract.
  Only values the site really set are injected. Injecting built-in values would
  freeze them and hide later theme changes. Props marked `contextDependent` are
  resolved by the component itself.
- **Theme tokens**: one shared stylesheet with a `:host` rule, adopted after
  each component's own.

Precedence everywhere: the attribute, then a parent's defaults, then the site,
then built-in. Light-DOM components (Table, Slider, Project) take no site
defaults; set their `--met-*` custom properties instead.

`action.php` also imports the page-level CSS from `inc/stylesheets.json`: the
core sheets always, a component's sheet only when the page uses it.

## 13. Editor and tooling output

`scripts/generate-editor-metadata.mjs` writes three files from the contracts:

| File in `dist/` | For |
| --- | --- |
| `custom-elements.json` | Custom Elements Manifest readers |
| `html-custom-data.json` | completion and hover help in VS Code |
| `met-components.d.ts` | React JSX types |

A committed copy of the React types in `src/components/docs/generated/` is what
the docs' snippets are type-checked against. `pnpm run check:generated` keeps it
current.

## 14. Cards

Sections line up across a row through CSS `subgrid`, with no measuring. This
decides the structure:

- `<met-card-grid>` has no Shadow DOM, because cards must be its direct grid
  items. Its layout is in `inc/card-grid.css`.
- `<met-card>`'s host is the subgrid. Its inner wrapper is `display: contents`.
- The grid sends every card the same row span, from the largest section count.
  It sends this on every pass: a card that connects late would otherwise never
  hear it.
- Card sections accept any wiki content; the other two accept only their parts.

**Sorting** (`sort-by`) reads `data-<key>` and moves the elements, so reading and
focus order match what is shown. Dates and numbers are already sorted on the
server; text uses the browser's collation. Cards in a grid commit their first
render together, because one at a time each would resize the others' rows.

**Variants** are presets. An explicit appearance prop always wins.

## 15. Responsive images

`inc/image/` alone decides formats, sizes and URLs. Components only say how wide
they expect to be, and re-render what the server wrote. Derivatives go through
DokuWiki's own `fetch.php`, so access control and caching are DokuWiki's. See
[IMAGE_OPTIMIZATION.md](IMAGE_OPTIMIZATION.md).

## 16. The slider

- **Server HTML first.** The plugin writes the slides as real figures and marks
  the first one. The script adds roles, controls and autoplay. There is no
  React, and `check-bundle-size.mjs` keeps it that way.
- **CSS picks the layout.** The base is a scroll-snap strip; wide `classic`,
  `hero`, `thumbs` and `transition="fade"` stack and cross-fade. The track
  publishes the choice as `--met-slider-mode`, and the script loads
  `scrollEngine.ts` or `fadeEngine.ts` to match.
- **Phones may use another variant.** Below 640px of slider width,
  `mobile-variant` applies, published as `--met-slider-tier`.
- **Container queries never match the container itself.** Rules target
  `met-slider > *` or deeper.
- **Only the media of a fading slide animates.** `backdrop-filter` loses its blur
  under an ancestor whose opacity animates.
- **The site template can reach the slides.** The stylesheet outranks it by
  specificity, and the script removes classes the template's own script adds to
  headings and buttons. `tests/browser/slider-bootstrap3.spec.ts` checks this.
- **Prefixes are written by hand.** Lightning CSS runs without browser targets
  and drops a prefixed twin, so `-webkit-backdrop-filter` has its own
  `@supports` block.
- **Autoplay** (`autoplay.ts`) runs only on screen, in a visible tab and without
  reduced motion. Hover and touch pause it; keyboard focus or the pause button
  stops it.

## Keeping this file current

Update it when a decision or a boundary changes, not for features or fixes.
Describe the current state only. `pnpm run check:docs-paths` checks that the
files and commands named in the docs exist.
