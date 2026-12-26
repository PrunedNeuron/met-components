# met-components

## 3.10.0

### Minor Changes

- 6ead4aa: `<met xref>` links to a figure grid or a table now open a preview, like links to a single figure. A grid's preview shows its pictures (the first four, then a count) with the shared title and caption; a table's shows its title and caption.

  `<met figure>` can carry a short label on the image: `badge="10:51 UTC"`, placed with `badge-position` and `badge-inset` (percentages follow the image's size, so a label stays inside a plot's axes). A figure grid sets the placement for all its figures through `figure-defaults`. The lightbox shows the label too.

  Badges have four looks, on figures, cards and slides alike: `badge-variant="frosted"`, `"solid"`, `"dark"` or `"accent"`. Figures default to `frosted`; cards (`solid`) and slides (`accent`) look as before.

  A preview also keeps the words of a citation or link inside a caption, and a grid without its own caption shows the captions of its figures.
- 476f20b: `<met project preset="report">` and `"report-plain"` justify figure captions, so report pages no longer set `caption-align="justify"` on every figure or through `figure-defaults`. A figure's own `caption-align`, its grid's `figure-defaults` and the project's `figure-defaults` still win.

  The project page guide shows each reference on lines of its own, and figures with a citation in the caption.
- 6fe1b78: `<met xref target="fig-1">` shows its target's name ("Figure 1", or "Fig. 1" with `format="short"`) in the page HTML itself, not only once scripts have run. Until now the page first showed the id, so pages repeated the name in `text`. Set `text` only for other wording, such as "Fig. 1a".

## 3.9.0

### Minor Changes

- 02af9fc: Every bibliography entry can be cited, and a citation that finds nothing says so.

  - Tabs may repeat a paper under the same `<met reference id>`. The plugin gives later ones their own anchor (`ori-2020-2`), and a citation goes to the entry in its own tab.
  - DokuWiki's edit preview shows a note at a citation that names no reference, or more than one, with the names that work in that tab. Readers never see it.
  - Author lists and years with a slip in them are read for citations and exports: missing or repeated initials, "and co-authors", a group's name after "et al.", "1992b.:". Such an entry keeps its own wording.
  - An entry whose authors or year cannot be read is cited by the words it opens with (`campaign-2023b`).

## 3.8.0

### Minor Changes

- cc77ece: Project pages are much shorter to write. `<met project preset="report">` (or `report-plain`, without the card) needs only the title, a byline and plain text in tabs: the plugin adds the byline section, the justified body, the references section and the shared tab and bibliography settings. Anything you write yourself still wins, and existing pages render as before.

  - `<met cite ref="kotsche-2025">` cites by first author and year; reference ids are no longer needed.
  - `<met project figure-defaults='{...}'>` sets attributes for every figure on the page.
  - Without JavaScript, a citation shows its author and year instead of its id.

### Patch Changes

- 1d593c1: Fixes from a review of every component:

  - Math: characters outside the font's base set (Cyrillic, more Greek and script letters) load instead of showing as missing, and a formula no longer blanks while it is typeset again.
  - Attribute values with an old name (`fit="natural"`, `layout="column"`, `soft` and `subtle` shadows) mean the same with and without JavaScript.
  - Figure: the button that opens the lightbox is named after its image, and card and frame figures no longer overflow narrow containers.
  - Table: a table that scrolls down inside `max-height` can be reached and scrolled from the keyboard.
  - Tabs: the docked bar follows right-to-left text, Tab closes the More menu, and the indicator follows a later `align` change.
  - Slider: generated slide names follow added and moved slides, and autoplay no longer stays paused after a slider moves under the pointer.
  - Card grid: switching `sort` off restores the written order.
  - Project section: later changes to `heading`, `heading-level` and `kind` are shown.
  - `<met xref>` names tables, tabs and project sections by their own titles.

## 3.7.0

### Minor Changes

- f180052: Bibliography: generated entries no longer repeat or append text. Text that restates a field is stated once, short supplementary wording (`[preprint]`, a note) is kept, and longer text the entry cannot place sends it to the new `enhanced` rendering: the authored text with only the recognised journal and a bare `doi:` formatted, never changed. `content-source="enhanced"` asks for it directly. Explicit `publication-title` and `container-title` now also guide how the rest of the text is read. A plain DokuWiki list inside `<met bibliography>` is read as references, with stable `ref-<hash>` anchors (`ingest="off"` keeps the list). Several extraction fixes: thin-space page ranges, `2019; 124: 14072– 14101`, `[preprint]` markers, abbreviated journals, a year repeated among the locators, and a container with no letter is no longer accepted. Manual and enhanced entries no longer export an inferred work type.

  New reference fields, read from the text or set as attributes: `version` and `processing-level` (datasets), related links with roles (`related-url`, `related-role`, `related-label`, numbered `related-2-*`/`related-3-*`), conference `event-date`/`event-place`, `genre`, and omitted authors kept in place (`…`). A status such as "submitted" no longer changes the work type. New props: `type-hint` on a bibliography; `link-target` (`new-tab` by default, or `same-tab`) on bibliography, reference and the site config; `kind` (`auto`, `cited`, `archive`) on a bibliography, so a publication list is not reported as the page's citations in structured data; and `profile` (`meteo`, `surname-ampersand` (alias `apa`: author-list conventions only, not full APA style), `compact`), a named bundle of the formatting settings on bibliography, reference and the site config.

### Patch Changes

- 8eccd28: Load MathJax when eligible math is presented, including slider captions and lightboxes. Citation and figure previews now render LaTeX, preserve equations across caption truncation and wrap long text inside narrow tables. Keep inline formulas with sentence punctuation, preserve multiline TeX and linked formulas, and respect opt-outs during asynchronous updates.

## 3.6.0

### Minor Changes

- ff50902: New defaults. `<met bibliography>` uses `density="comfortable"` for `variant="legacy"` (other variants stay `compact`), and `extract="auto"` (standalone references too), so entries written as text are read into fields and shown formatted where they can be rebuilt without loss; set `extract="off"` for the old behaviour. With `heading-level` set and no `label`, the visible heading reads "References". `<met tabs>` uses `sticky="always"`: the docked bar is offered at every viewport size; `sticky="auto"` restores the old behaviour.

## 3.5.0

### Minor Changes

- 03746ee: References written as ordinary text now become formatted, structured entries:

  - With `extract="auto"` or `strict`, a reference string such as `Chen, J.-Y., ..., 2021: Title. Journal of Hydrometeorology, 22, 2617–2631, https://doi.org/...` is shown as a generated entry (journal in italics, every presentation setting applied) whenever the text was read completely and nothing authored would be lost. Extra wording, links or formatting the generated entry would drop keep the authored text.
  - `content-source` is now predictable. `manual` shows the authored body. `auto` shows a generated entry only for text that was read and can be rebuilt. `generated` (the default) does the same, and with extraction off generates only when the attributes complete the entry type. With no body, every source shows the metadata entry. Partial attributes no longer truncate an authored entry to a stub.
  - The extractor reads more conventions: Vancouver, Harvard, APA, AMS and department style; `and others`; statuses (`in press`, `submitted`, `in preparation`); chapters (`In: Editors (Eds.), Book`); proceedings; reports and theses with their numbers; publishers; ISBN, ISSN and PMID; and DOIs taken from link targets. It infers the entry type and abstains on any field where two readings compete. The same rules drive the PHP renderer, so the server and browser agree.
  - An attribute corrects only its own field; the rest is still read from the text. Removing an attribute in the browser restores the extracted value. The server's `data-met-extracted` payload is a fingerprinted raw extraction, never stale after an edit.
  - On the server, every presentation setting follows reference → bibliography → site configuration → default, as in the browser. An invalid value falls through to the next level.
  - New `status` and `number` attributes on `<met reference>`. Exports use the inferred type: preprints are `@misc` / CSL `article` / RIS `UNPB`, and incomplete author lists end in `and others` (BibTeX) or carry a CSL note instead of being presented as complete.
  - `strict` reports conflicts, ambiguous fields, unread text and the reason a body was kept, in a `data-met-reference-diagnostics` attribute on the reference (and the console during development).
  - A generated entry replaces the authored text only when it shows everything the text said. A PMID, ISSN, ISBN on a non-book, a full date, an arXiv id beside a DOI, an issue without a volume, a link to anything but the shown identifier, or sub/superscript and code all keep the authored text. Nested links and formatting (`<em><a>…</a></em>`, bold inside italics) are read the same way by the browser and the server.
  - An explicit `year` overrides a contradicting date in the text, and the citation, entry and CSL/BibTeX exports agree. A year suffix (`2016a`) is kept only when it belongs to the shown year.
  - Replacing or editing a reference's text, or a link in it, updates the entry even while a generated entry is shown. Standalone references follow changes to the site's bibliography defaults.
  - New Storybook guide, "Bibliography system", documents every capability with live examples: reading references from text, when a formatted entry replaces the authored text (with every reason and its fix), corrections, presentation, setting precedence, exports, diagnostics and search engines. It includes a Reference lab that shows what the pipeline makes of any reference text. On the server, a chapter's extracted fields are now written in the same order as in the browser.
  - Extraction reads Vancouver names with compact initials (`Grabowski WW, Doe AB.`) and a status after an abbreviated journal and a comma (`Atmos. Chem. Phys., in press`).
  - With extraction on, a reference is constructed from its fields whether they were given as attributes or read from its text: attributes take precedence, the rest is extracted, and every presentation prop (`author-style`, `author-conjunction`, `title-style`, `container-style`, `doi-style`) applies, so the same fields always render the same entry. Recoverable content no longer keeps the authored body: every recognised field is printed (PMID, ISSN, ISBN, a full date, an arXiv id or landing page beside a DOI, an issue without a volume, for attributes alike), text no field holds is carried in before the entry's links, a left-over link follows them or stays on the text it was on, and subscripts, superscripts, code and partial emphasis are carried onto the same text. The body is shown as written with `content-source="manual"`, or when an entry would misstate or lose part of it: a required field is missing, an ambiguity or conflict touches a field, a link's text names another address than it leads to, or markup has no visible place.

## 3.4.0

### Minor Changes

- 7665a2e: Tabs show their real strip on first paint for every variant, size,
  alignment and orientation, so they no longer appear after a delay. The
  active marker is one shared indicator that slides between tabs. Four new
  variants arrive: `floating`, `ghost`, `contained` and `rail`. The sticky
  dock is a frosted bar with a reading-progress line, and `sticky-variant`
  picks `solid`, `minimal`, `floating`, `compact` or `inherit` instead.

  `<met figure-grid>` takes a `gap` (a preset or any CSS length), which every
  layout honors. A citation that wraps across two lines now opens its
  preview beside the line under the pointer. Project sections take the same
  `variant`, `shadow`, `padding` and `align` props as `<met section>`. A
  nested section now defaults to the next heading level down.

### Patch Changes

- a2cc4c5: Image components now size their `<img>` for display instead of for the
  file. A figure with `width="800"` over a 4454 × 3332 photo writes
  `width="800" height="598"` on its server fallback and its upgraded image.
  Before, both carried the file's 4454 × 3332, and the hidden fallback
  reported that size to Lighthouse. The file's own size stays on
  `intrinsic-width` / `intrinsic-height` and still drives the aspect ratio,
  `fit="original"` and the responsive copies. Pages look the same.

  - One dimension helper, `inc/image/dimensions.php`, mirrored by
    `src/shared/imageDimensions.ts`, is shared by figures, cards, slides,
    logos and the docs compiler. A shared fixture tests that both behave the
    same.
  - An incomplete intrinsic size no longer writes half a `width`/`height`
    pair.

## 3.3.0

### Minor Changes

- 6256a48: Cleanup and modernization, with no change to how pages look or behave.

  - **Math:** MathJax v4 is now the only engine. KaTeX was only reachable
    through `build.config.yaml`'s `math.font: null` and was already pruned from
    the deployed build, so pages download the same bytes. `math.font` now
    defaults to `mathjax-newcm`, and `null` fails the build with an
    explanation. `--met-math-size` is deprecated: it only ever affected KaTeX.
  - **Faster first paint:** a page's small stylesheets (12 KB or less) are
    inlined instead of being separate render-blocking requests. On an
    HTTP/1.1 server, each one cost a round trip.
  - **Icons:** a shared, framework-independent icon registry
    (`src/shared/icons/`). React-free elements draw the same icons as plain
    SVG.
  - **Smaller runtime:** the entrance animation calls the native Web
    Animations API directly (same keyframes, easing and timing), so `motion`
    is no longer bundled.
  - **Tooling:** Storybook 11. lefthook, rumdl and typos replace
    simple-git-hooks, markdownlint-cli2 and cspell. Dependencies are updated.

## 3.2.0

### Minor Changes

- 3db98b8: Bibliography, reference and citation fixes, new presentation options, optional metadata extraction, and a redesigned citation preview:

  - A `<met cite>` inside a figure or figure-grid `caption` now renders and links. Lightbox copies of a caption are not counted as extra citations.
  - Selecting and copying rendered references copies only the text shown, not both the authored and the generated version.
  - New `container-style` (`italic`, `plain`, `bold`) and `title-style` (`plain`, `italic`, `quoted`) on `<met bibliography>` and `<met reference>`, and `exports` (`bibtex ris csl`, or `none`) on the bibliography. Defaults are unchanged: italic journal, plain title, BibTeX only.
  - New `doi-style` on `<met bibliography>` and `<met reference>`: `url` (default, the full https://doi.org/ address), `doi` (`doi:10.xxxx/...`), `label` (`DOI: 10.xxxx/...`), `identifier` (the bare identifier), `link` (the word DOI) or `none`. Every visible form links to doi.org.
  - DOIs and URLs in generated entries read cleanly: `https://doi.org/10.1175/1520-0426(1985)002<0357:DRSLIC>2.0.CO;2` rather than its percent-encoded form, while the link stays correctly encoded. A DOI given as an encoded doi.org URL is stored decoded (so copies and exports are clean too), and escapes that would hide control or invisible characters stay visible.
  - New `extract` (`off`, `auto`, `strict`) fills missing reference metadata from the authored body, for citation labels, previews, exports and search-engine data. It never changes what the entry displays, and authored attributes always win. It defaults to `off` and can be set site-wide in the runtime configuration.
  - BibTeX export keeps title capitalization, writes DOIs and URLs unescaped, and keeps the year suffix out of `year`; RIS and CSL-JSON exports are new.
  - Numbering is per bibliography, including nested ones. An unresolved number shows `?` instead of `1`. A lone superscript citation stays superscript. Each number hidden inside a compressed range (`1–3`) can still be reached with the keyboard and screen readers.
  - New `scope` on `<met cite>` names the bibliography whose numbering and style apply.
  - The citation preview has left-aligned text, a cleaner publication line, and buttons to open the DOI, copy the DOI, copy the citation and go to the entry. On touch screens a first tap opens it. On narrow touch screens it becomes a bottom sheet you can swipe down to dismiss.
  - Pages with citations load less script: the preview (about 13 KB gzipped) is fetched on the first hover, focus or tap, and the metadata extractor only when extraction is on.

## 3.1.0

### Minor Changes

- 95d1ccf: Generated references read like the department's style, and figure body captions accept the same inline HTML as `caption`:

  - Generated reference entries put "and" before the last author with the serial comma (`Seifert, A., F. Jakub, C. Siewert, L. von Terzi, and S. Kneifel, 2026`; two authors read `A and B`). New `author-conjunction` (`and`, `ampersand`, `none`) on `<met bibliography>` and `<met reference>`; a reference overrides its bibliography. Use `none` for the previous plain comma list.
  - `content-source` now defaults to `generated`: a reference with metadata shows the generated entry, and its authored body is the fallback when there is no metadata. Set `content-source="auto"` or `manual` on the bibliography (or a reference) to keep authored bodies.
  - A figure's body caption keeps `class`, `title` and text-only `style` on its inline tags (`<span style="text-decoration:underline">`) and on links, as the `caption` attribute does; event handlers, unknown attributes and non-text CSS are dropped. Before, the styled opening tag was shown as literal text.
- 71e12e0: Search and sharing data rebuilt as one validated, connected graph:

  - The page head carries a single JSON-LD `@graph` with unique absolute `@id`s and `{"@id"}` references: `WebPage`, `WebSite`, publisher, main entity, figures, galleries, sections, tabs, tables, references, bibliographies and cross-reference `mentions`. Invalid values (relative URLs, bad dates or languages, dangling references, nodes missing required properties) are removed instead of emitted.
  - Nothing is written for pages that do not exist, old revisions, hidden pages or non-view actions; `og:url`, the graph and `canonical` use the same URL as DokuWiki core; other plugins' tags are respected, explicit props replace them.
  - `<met seo>` takes the full set of page, entity (`ResearchProject`, `Organization`, `Person`, `ScholarlyArticle`, `Article`, `Dataset`, …), people, identifier, social, robots and canonical props, plus `json-ld` and `extra-meta` escape hatches. Component props (`schema`, `schema-id`, attribution props on figures and slides, new reference fields) override what is derived automatically.
  - Open Graph, Twitter and article/profile tags are generated from the same facts; share images are always raster files with their real size and alt text; Google Scholar `citation_*` tags (with one `citation_reference` per reference) for scholarly pages.
  - Publication dates are no longer guessed from file times. New settings: `seo_scholar_tags`, `seo_publish_dates`, `seo_twitter_site`, `seo_limit`, `seo_debug`.
  - Per-page recording state no longer leaks between pages rendered in one PHP process.

## 3.0.0

### Major Changes

- 09d9010: Remove the deprecated Carousel and Carousel Slide custom elements. Migrate content to Slider and Slide.

## 2.10.2

### Patch Changes

- 4b00f90: Fix figure, figure-grid and card images showing "Image failed to load" on iOS (Safari, Brave and every other iOS browser). A failing responsive or modern-format candidate now falls back to the plain `src`, and the DokuWiki plugin encodes AVIF as 4:2:0, which iOS can decode.

## 2.10.1

### Patch Changes

- bd34713: Math and rich text in figure body captions and card titles:

  - Delimited math (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`) in a figure's body caption (`<met figure ...>caption</met>`) now renders, server-side and in the browser, as it already did in the `caption` attribute. `<code>` stays literal and `math_delimiters=off` is honored.
  - A figure with a body caption now works inside a figure grid and other containers; it is dropped where a figure is not allowed, like the self-closing form.
  - Inside a component, a self-closing figure followed only by whitespace and the component's `</met>` (the last figure of a grid or tab) no longer takes that closing tag as an empty caption.
  - Delimited math in a card's `title` and `subtitle` renders as `<met-math>`; the rest stays plain text.

## 2.10.0

### Minor Changes

- c93616c: `met-card` gains four optional, orthogonal axes: `appearance` (`filled|outlined|elevated|flat|minimal`), `density` (`compact|normal|comfortable`), `text-align` (`start|center|end`) and `clickable` (stretched link over the whole card, still a single real `<a>`). All are configurable via `card-defaults`; unset values reproduce the previous rendering exactly (no extra attributes or CSS apply), and explicit `background`/`shadow`/`border-*`/`padding` props still win.
- 8311239: DokuWiki plugin: each `<met card-grid>` is described in the page's JSON-LD as a schema.org `ItemList` (name, subtitle, link and image exactly as authored on each card; nothing is inferred), on by default. A grid or card opts out with `schema="none"`; the whole feature with the new `seo_cards` setting. A page whose content is card grids becomes a `CollectionPage` unless it declares its own page type or has a project/entity; links are only emitted when safe.
- 04cd108: `met-card-grid` gains `layout` (`auto|list|editorial`) and `max-card-width`; `met-card` gains `span` (1-4, applied only while the grid is wide enough, never reorders). The default layout is unchanged.
- 20ceae9: `met-card` gains `layout` (`vertical|horizontal|auto`), `media-position` (`top|bottom|start|end|overlay|background`) and `media-width`. `auto` switches by the card's own width (container query). Cards that are not the plain vertical/top stack lay out their own content, still spanning the grid's shared rows (equal height) and contributing nothing to the grid's shared track aggregate. Defaults are unchanged.
- 97f18db: `met-card` gains `preset` (`editorial|profile|publication|project|media|feature|stat`), a documented bundle of the axis props where any explicit prop still wins, and `badge`, a corner label that takes no layout space.
- a920346: `met-card-section` gains `variant` values `tags`, `quote` (real `<blockquote>`), `stats` and `actions`. `default`, `metadata` and `emphasis` are unchanged. List-shaped variants are styled from the plugin's `card-section.css`.
- c941f82: Delimited math - `$…$`, `$$…$$`, `\(…\)`, `\[…\]` and `equation`/`align`/`gather`/... environments - now renders in every component's body content (card sections, tabs, text, sections, table cells...), not only in captions. The DokuWiki plugin turns it into `<met-math>` on the server (syntax/mathdelim.php), with the pre-rendered MathML fallback, page-wide numbering and copy-as-LaTeX every `<met math>` has; content the plugin never saw (documentation pages, HTML inserted by script, math inside `**bold**`) is handled in the browser by a scanner that loads only when the text really contains math. `$` follows pandoc's rule, so prices ("$5 and $10") stay text; `\$` is a literal dollar; code, `[data-no-math]` and other components' data are left alone. Outside component content the plugin leaves delimited math to a site-wide math plugin exactly as before; the new `math_delimiters` setting (`components`, `everywhere`, `off`) changes that.
- 6a295a4: `met-math`: site-wide TeX macros via `math.macros` in `build.config.yaml` (validated at build time; no code/URL/HTML/CSS extensions can be reached), `tag` (display equation label, sanitized) and `align` (`start|center|end`) props, and TeX syntax mistakes now also fire `met-math-error` (previously only engine failures did) and mark the host with `data-error`.
- b2afeb3: Equation numbering and cross-references, page-wide in document order like LaTeX: with the default `math.numbering: ams`, `equation`, `align`, `gather`... are numbered (starred forms and `aligned` are not), and `\label` / `\eqref` / `\ref` work across separate `<met-math>` elements, including forward references. Numbers update when equations are added, removed or moved. Each numbered equation gets an `eq-<label>` id, so `#eq-...` links and `<met-xref target="eq-...">` ("Eq. (3)") reach it; `\eqref` links scroll to and highlight their equation. A new `numbered` attribute forces an equation in (`true`) or out (`false`) of the sequence, and a label used twice fires `met-math-error` with `kind: "duplicate-label"`. The numbering code loads only on pages that use it. MathJax only.
- b2afeb3: `<met-math>` supports chemistry (`mhchem`: `\ce`, `\pu`), `cancel`, `color`, units (`gensymb`: `\degree`, `\celsius`, `\micro`, as KaTeX writes them) and `\boldsymbol`, plus the opt-in `physics` package (`\dv`, `\pdv`, `\bra`/`\ket`, `\qty`, ...). Each package is downloaded only by a page whose math uses one of its commands, from its own chunk; mhchem's arrow glyphs come from MathJax's mhchem font extension, also loaded on demand. Configure with `math.packages` in build.config.yaml; physics is off by default because it redefines standard macros (`\div`, `\Re`, `\Im`, auto-bracing `\sin(x)`). An unknown command still renders as red text but now also fires `met-math-error`.
- 79bdcaa: Build-time math pre-render: `node scripts/prerender-math.mjs <wiki pages dir>` converts every `<met math tex>` in the pages to MathML (same MathJax TeX configuration and macros as the browser) into `dist/math-cache.json`. The DokuWiki plugin then writes real MathML into the page HTML for crawlers and readers without JavaScript; a missing cache or an expression MathJax rejects keeps the previous TeX-source fallback. Also loads MathJax's `configmacros` package so `math.macros` actually takes effect.
- 90e9002: met-math: rendered math now exposes a visually hidden MathML alternative (visual glyphs are `aria-hidden`), and copying a selection containing standalone `<met-math>` pastes the original LaTeX (the copy handler previously registered only when a caption or table cell contained math).

### Patch Changes

- 78884f3: The card contract now declares the `badge` CSS part, so the manifest, editor metadata and docs list `::part(badge)` with the other parts.
- 6f7c2ab: Cards: `card-defaults` (and runtime-config / figure-defaults JSON) now accept a prop's declared enum aliases, so `{"shadow":"subtle"}` works like `shadow="subtle"` instead of being dropped as invalid. `met-card` and `met-card-section` now declare their CSS custom properties in their contracts, so editor metadata and the docs list them (card: 20 properties).
- 8013a44: met-card-grid: rows are now separated by a real `row-gap` and each card resets its own subgrid row-gap to 0, so no blank row-gap is left below the last row (previously a per-card `margin-block-end`). Card heights, row alignment and section offsets are unchanged.
- 7e606c4: Card-grid structured data: each grid's `ItemList` holds only its own cards (nested grids get their own list, cards inside cards are not items) in the order the page shows them; a list that is not the page's main content is a separate node of the page's JSON-LD graph instead of an invalid `hasPart`; card links written as `//host/...`, `?id=...` or `doku.php?id=...` resolve to absolute URLs.
- 78884f3: `met-card-section` `stats` and `actions` work with the markup DokuWiki writes. DokuWiki wraps each list item's content in `<div class="li">`, so the figure in a `stats` item was not enlarged; and it puts links in a `<p>`, so `actions` links were not spaced as a row. Both now match the component's own examples.
- 6f7f06d: Faster, steadier card upgrades: a page upgrading more than 24 cards at once renders the ones near the viewport first and the rest in small chunks (instead of one long blocking commit), and the pre-upgrade card holds the space of its hidden header so content below it no longer jumps when the card renders. Chunks yield with `scheduler.yield()` (or a message-channel turn), so a page opened in a background tab is not slowed to one chunk per second, and elements inside a hidden tab panel wait with the off-screen ones. Pages with 24 or fewer cards render exactly as before.
- 8236007: `<met-math align="start">` and `align="end"` now move display equations. MathJax centered every display equation inside its own line-wide box, so the setting had no visible effect; the alignment is now passed to MathJax itself, which also places tagged equations correctly (the tag stays on the far side). `start` and `end` follow the writing direction.
- cb926eb: Before `<met-math>` upgrades, only values the component itself reads as true (`display`, `display="true"`, `"yes"`, `"1"`, ...) reserve a display-math block. Previously any value other than `false`, `0` or `no` did, so `display="off"` briefly showed an inline formula as a block.
- b2afeb3: Pre-rendered math is now safe to serve whatever TeX an editor writes: `\mmlToken` (which could attach `href`, `style`, `class` or `id` to the output) is neutralised in the browser and at build time; the pre-render rebuilds every expression from a MathML element/attribute allowlist; and the DokuWiki plugin re-validates each cached entry against the same allowlist before writing it into a page. The cache now records the math configuration it was built for (macros, packages, numbering) and the plugin ignores a cache built for a different one; pages with math are re-rendered when the cache changes. Cache keys follow the plugin's own attribute parsing exactly (raw TeX, ASCII-whitespace trim, the same `display` truthiness), so no expression silently misses the cache.
- 57d9d0f: Build: the pruner now also removes the glyph-metrics chunks of MathJax fonts that `build.config.yaml` did not select (two of three shipped unused, about 171 KB raw / 40 KB gzip).

## 2.9.0

### Minor Changes

- d57d8f8: Add inheritable content source and author style controls to bibliographies and references, including the Meteo author order for generated entries.

## 2.8.0

### Minor Changes

- b235109: Add `<met slider>` / `<met slide>`: a native, dependency-free slideshow to replace the Swiper-based carousel. Slides are server-rendered light-DOM HTML (figure, picture and caption in the page's first response), moved by native scroll-snap on touch screens, with six variants (classic, hero, gallery, cards, thumbs, editorial), container-query responsive tiers with a purpose-made phone design for every variant (peek cards, controls under the slides, no arrows on touch screens) an optional `mobile-variant` to choose a different design on phones, and `radius`, `shadow`, `border`, `border-color` and `accent-color` to restyle any variant without CSS, keyboard and autoplay governance, `met-slider-change` events and an `ImageGallery` in the page's structured data. `variant="classic"` reproduces the carousel's desktop look, also inside the Bootstrap3 DokuWiki template. The carousel is unchanged.

### Patch Changes

- bd9d865: `<met tabs>` on a phone no longer runs its tab strip past the edges of a card (or any bordered, shaded, tinted or clipping box narrower than the screen) it sits in: the strip stays in the card and scrolls there. In the page's own column it still runs to the screen's edges. New optional `short-label` on `<met tab>`: the text its button shows on a narrow strip (under 640px), e.g. `label="P1: QPE" short-label="P1"`, with the full label kept as the tab's accessible name. Without it nothing changes.

## 2.7.0

### Minor Changes

- 9d850c2: Responsive image optimization for the DokuWiki plugin: every local raster image in a figure, carousel slide, card or logo is now written as a server-rendered `<picture>` with AVIF and WebP sources at a bounded width ladder (never upscaled), a crawlable `<img src>` with the original as fallback, accurate `width`/`height` and layout-aware `sizes` (`sizes="auto"` on lazy images). Derivatives are generated on demand through DokuWiki's own `fetch.php` (ACLs, conditional requests and cache headers intact), cached under the plugin's cache directory with locking, size-capped garbage collection and purge on media replacement or deletion. Upgraded Figure, Card and Carousel reuse the server's sources, so the browser keeps the file it already chose. New `image-optimize="off"` and `image-fidelity` attributes; settings `image_optimize`, `image_formats`, `image_cache_max_mb`, `image_max_pixels` and `image_max_encodes`. Existing markup needs no migration. Requires PHP 8.1+ for the image pipeline (older PHP keeps the plain markup).

## 2.6.0

### Minor Changes

- 42235fc: Figure, figure grid, text and table overhaul: one site-aware palette, semantic output, mobile-ready tables and leaner pages.

  **Behavior changes (defaults)**

  - `<met-figure-grid>` is a zoomable gallery by default (`lightbox` and `zoomable` now default to `true`, matching `<met-figure>`); a legacy `images[]` entry with its own `href` keeps its link. Set `lightbox="false"` for the old behavior.
  - Figure, grid and table captions wrap `pretty` by default (`caption-text-wrap="wrap"` restores plain wrapping).
  - `<met-table>` defaults to `responsive="auto"`: a simple one-header-row table stacks into labelled rows when its own width is below `stack-below` (40rem); grouped tables keep scrolling.
  - `<met-table>` right-aligns all-numeric columns (`numeric-align`, on by default).
  - `<met-table>` shrinks to its content and is centered by default (`width="fit"`, `align="center"`; `width="full"`/`align="left"` restore the old layout), keeps its first column in view while scrolling (`sticky-column` on by default), and insets its first and last columns from the frame (new `padding` prop / `--met-table-inset`).
  - On phones and narrow columns a multi-column `<met-figure-grid>` becomes a swipeable gallery with position dots instead of shrinking its images (`responsive="scroll"`, below `scroll-below`, 30rem by default); `responsive="stack"` stacks instead.
  - The built-in palette follows the host site's tokens (`--color-primary`, `--color-text`, `--color-text-muted`, `--color-surface`, `--radius-lg`) with matching fallbacks: text `#22272b`, accent `#2563eb`, muted `#454c53` (WCAG AA on every surface).

  **Table**

  - Semantic `<figure>`/`<figcaption>` shell, `description` (aria-describedby), inferred header `scope`, schema.org `Table` in the page's structured data.
  - `responsive` = `auto` | `scroll` | `stack` | `cards` | `priority`, `stack-below`, `column-priority`, `sticky-header` + `max-height`, `sticky-column`.
  - Variants `outline`, `minimal`, `quiet`; `row-dividers`, `caption-text-wrap`, `caption-align="justify"`, `scroll-label`.
  - The rich-text pipeline (sanitizer, auto-links, math) loads only for a caption or a cell with math or a URL; the table chunk no longer pulls in React.

  **Text**

  - Renders real elements server-side for search engines and assistive technology: `as` (`h1`-`h6`, `blockquote`, `strong`, `em`, `mark`, `small`, `span`, `p`) and `heading-level` (section id + table-of-contents entry); `quote`/`pullquote` are `<blockquote>` (with `<figcaption><cite>` from `cite`), `small` is `<small>`, `highlight` is `<mark>`.
  - Variants `title`, `kicker`, `overline`, `small`, `highlight`, `callout`, `pullquote`; tones `primary`, `warning`; `measure`.
  - Fix: variants and `size`/`weight`/`leading`/... now reach paragraphs, list items and headings even where a site template styles them directly.

  **Figure and figure grid**

  - Grid layouts `masonry` and `strip`; plain grid images always load lazily.
  - Richer JSON-LD (figure anchors, credit/license/source, galleries, language) and Open Graph / Twitter card tags on pages that use components.
  - Value/attribute aliases for spellings found on live pages, with a one-time console warning for unknown enum values.

  **Performance**

  - Pages load only the stylesheets their components need (content-hashed, immutable): about 20 KB of core CSS instead of the full 67 KB bundle.
  - The runtime-config validator (~60 KB) loads only when a page ships a site config.
  - Bundle budget checks guard the lean table/text chunks and the core CSS size.
- 16feffd: Homepage components and site-wide SEO: `hero`, `section`, `logo-grid` / `logo` and `seo`, all rendered on the server with no JavaScript.

  **New components**

  - `<met hero>` renders a native `<header>` holding the page's one `<h1>`. It takes an optional `subtitle` line, `eyebrow` and `summary`. Variants: `align`, `width` (`reading|wide|full`), `title-size` and `tone`. Without a `title` it uses the page title, then the wiki title. Below desktop it becomes a centred headline on the site's H1 tokens, with a brand-color accent and the subtitle as a muted second line; on phones hero and section span the full page width.
  - `<met section>` renders a native `<section>`. Its optional heading also gets a TOC entry and names the landmark. Props: `width`, `spacing` and `align`, plus the `<met project>` container vocabulary on the same design tokens: `variant` (`plain|card|outlined|elevated|tinted`), and `shadow` / `padding` overriding the variant's defaults.
  - `<met logo-grid>` renders a named `<ul>` of `<met logo>` items. Each logo takes `src` (a URL or a DokuWiki media ID such as `add:logo.png`), `alt` and an optional `href`. The grid has `columns` (a maximum, stepping down by itself in a narrow column; below 48em the logos stack in one centred column, in order), `gap`, `variant` (`plain|card|muted`) and `logo-height`. Logos get their real `width`/`height` and a responsive `srcset`, so they never shift the layout.
  - `<met seo>` is a metadata-only directive. It describes the page's main entity (shared with `<met project>`), its `page-type` and `description`. On the start page it also sets the site name, alternate names and publisher. It renders nothing.

  **SEO**

  - Every page's JSON-LD `WebSite` node carries the site name, alternate names and publisher (`@id …/#organization`, logo, `sameAs`) declared once by the start page's `<met seo>`.
  - Open Graph and Twitter tags are emitted on every page, falling back to the site logo. The new `seo_all_pages` setting (on by default) limits this to pages that use the components.

  **Performance**

  - Large local images in `figure`, `carousel-slide` and `logo` get an automatic, token-signed `srcset` and `sizes`. Phones no longer download the 1600px originals, which improves LCP.
  - A bare media ID now resolves its intrinsic size (`localImageSize`), so authored `intrinsic-width`/`intrinsic-height` are unnecessary.
  - The hero, section and logo-grid styles (`layout.css`) load only on pages that use them, instead of blocking rendering on every page.

  **Design tokens**

  - New shared container tokens in `build.config.yaml`: `--met-radius-xl`, `--met-container-shadow-subtle|medium|strong` and `--met-inset-sm|md|lg`. `<met project>` now reads its card radius, shadows and paddings from them (values unchanged), and `<met section>` uses the same ones.
- a77a56c: Project page and tabs overhaul: a generic project section, a richer project header, always-reachable tabs and a server-rendered research-project graph for search engines.

  **Behavior changes (defaults)**

  - `<met tabs>` `sticky` is now `auto | always | none` and defaults to `auto`. The strip itself no longer pins: once it has scrolled away, a compact docked bar (full viewport width, text tabs with an underline indicator, lined up with the text column) slides in below the site header, and glides with the header when the site lowers `--met-tabs-sticky-top`. `auto` offers it on viewports under 64rem for every variant and on wider ones for every variant except `legacy`; never in a short viewport. A nested tab set defaults to `none`. The bare `sticky` attribute still means always; `sticky="false"` means none.
  - Overflowing tab strips no longer fade their tabs out: pointer devices get small raised chevron buttons, and on a phone the strip runs to the screen's edges.
  - Switching tabs from the docked bar scrolls the new panel's start into view (`scroll-on-change="never"` opts out). URL, API and citation activations never scroll the page.
  - An unlabeled tab list is named "‹project title› – sections" inside a project, otherwise "Sections" (was "Tabbed content").
  - `<met project>` is responsive (`frame="auto"`, the default): on viewports under 48rem every layout and variant sheds its card frame (surface, border, shadow, radius, padding) and adapts to one reading composition - title and metadata in the page column, a tab strip running to the screen edges, full-width panels. `frame="always"` keeps the frame. Wider screens are unchanged.
  - The active tab label uses the darkened accent ink its comment always described (AA contrast on its tint).
  - A tab's no-JavaScript fallback heading links to its panel (`#id`).

  **New**

  - `<met project-section>` with `kind` (`prose`, `references`, `summary`, `notes`, `aside`, `appendix`), a real `heading` (in the table of contents), `surface`, `spacing`, `numbered`, and `collapsible`/`open` that keep collapsed content findable (`hidden="until-found"`). `<met project-body>` and `<met project-references>` are now presets of it.
  - `<met project-header>`: `variant` (`plain`, `minimal`, `accent`, `banner`, `card`, `hero`, `split`), `eyebrow`, `meta-style` and `title-size`. The default look is unchanged.
  - `<met project>`: `preset="page"` (the production page attributes) and structured-data props - `name`, `program`, `funder`, `institution`, `start-date`, `end-date`, `keywords`, `identifier`, `same-as`, `image`, `structured-data`.
  - Server-side JSON-LD: a schema.org `ResearchProject` (title, host institution, members with roles, funder, programme, dates, citations) as the page's main entity, a breadcrumb trail, page dates and each tab as a deep-linkable part; Open Graph article times.
  - `<met tabs overflow="menu">`: a native-popover "More" list of every tab. `<met tab icon>`: a small set of decorative icons.
  - Print: every tab panel prints under its own heading.

  **Fixes**

  - Tab switches no longer scroll the page for URL-, API- and citation-driven activations; hash writes are encoded; deep links land below the docked bar and the site header.
  - No dangling ARIA id references between the shadow tab buttons and their panels; every tab panel is named after its tab.
  - The pre-upgrade strip highlights a deep-linked tab for up to 16 tabs (was 8); images in initially hidden tabs are never given fetch priority.

## 2.5.0

### Minor Changes

- fc01e9e: Bibliography, references, citations and cross-references overhaul.

  - **Fixes:** references no longer pick up the site's paragraph styles
    (DokuWiki wraps each entry in a `<p>`; site rules such as
    `.dokuwiki .page p { margin; font-size: 1rem }` made entries loose and
    kept them at body size); a `legacy` bibliography now matches an ordinary
    list on the same site - its bullets, 40px indent (or the wrapper's inside
    `<met project-references>`), and the site's own list gap and line height
    (`--list-item-gap`, `--list-line-height` where the site defines them);
    `<met project-references>` follows those site tokens too; the pre-upgrade
    look matches the upgraded one, so nothing shifts when components load;
    `numbered`, `actions` and `backlinks` now work for every variant;
    reference actions are sized in em (they were ~8px on templates with a
    10px root font size) with 24px minimum targets and say which entry they
    act on; DOIs with `#`/`?` link correctly; previews wait for hover intent.
  - **Typography:** references default to the journal convention - a step
    smaller than body text (0.92em, line height 1.55). `size="md"` keeps
    body size.
  - **Bibliography:** redesigned `plain` (minimal, hairline rules), `soft`
    (one subtle panel) and new `cards` variants with quiet text actions;
    `citation-style` (`author-year`, `numeric`, `superscript`); `marker`;
    `actions="always"`; `dividers`; `columns="2"`; and `size`, `leading`,
    `gap`, `padding`, `inset`, `indent` and `radius`, each taking a preset or
    an exact CSS value; corners follow the site's own `--radius-*` tokens. `label` is optional (named after the page heading above it),
    the section has the `doc-bibliography` role, every variant adapts to its
    own width, and without JavaScript every variant reads as a plain list.
  - **Cite:** several references in one citation (`ref="a b c"`, grouped by
    author, each item its own link), `mode="author"`/`"year"`, `prenote`,
    `postnote` and `collapse`; numeric citations with compressed ranges;
    `author-short` is derived from `authors` when omitted.
  - **Previews:** the citation/cross-reference preview card is borderless,
    lifted by its soft shadow alone (a border returns in forced-colors mode).
  - **Xref:** short forms for Figure(s), Equation(s) and Section(s); heading
    targets are labelled with their text.
  - **SEO:** references with metadata but no written text get their entry
    text in the page HTML; multi-reference citations keep one real fallback
    link per reference; JSON-LD adds the issue, page range, structured
    author names, and identifies works by their DOI URL.

## 2.4.0

### Minor Changes

- 81798da: Better search visibility, faster pages, and project pages that read well on every screen size.

  **Justified text, typeset properly.** Justified text (`<met text justify>`, and the new `justify` on `<met project>` and `<met project-body>`) now justifies running paragraphs only: lists, headings, tables, figures and bibliographies stay start-aligned (`justify-scope="all"` restores the old behavior). It is also hyphenated (words of 7+ letters, in the page's language), so lines stay evenly spaced instead of stretching around long words, and long bare URLs can wrap at their own punctuation. It stays justified down to an ordinary phone; only a very narrow column (below `justify-min`, 18rem by default - a 320px phone) switches to start alignment, still hyphenated. **New defaults:** justified lists are no longer justified, justified text is hyphenated, and narrow columns fall back to start alignment - set `hyphens`, `justify-scope="all"` or `justify-min="none"` to opt out.

  **Project sections.** New `<met project-header>`, `<met project-body>` and `<met project-references>` mark the parts of a project page, each with its own responsive rules. `<met project-references>` styles a plain DokuWiki reference list and a `<met bibliography>` identically, so a page can move to the bibliography later with no visual change.

  **Figures.** A `caption-align="justify"` caption is hyphenated, and falls back to start alignment in a very narrow figure; the new `caption-justify="always"` keeps it justified at every width. Upgraded figure images load lazily (unless `fetch-priority="high"`), and the page's first image loads eagerly.

  **Search engines.** Pages using the components get a `<meta name="description">` from their abstract (`~~META:description abstract~~`) unless the template already sets one. Pages with figures or references get schema.org structured data (images with captions; references as scholarly citations with authors, year, journal and DOI). Citations and cross-references are real links in the page HTML, and formulas carry their TeX source.

  **Card grids load without moving.** A grid sorted by a date or number (`sort-type="date"`/`"number"`) now arrives already in its sorted order, so its cards no longer rearrange themselves once the page has loaded, and the image loaded first is the first card's. All of a grid's cards appear at once instead of one after another, so the grid no longer reflows card by card (on the research-stays overview this removed a layout shift of 0.36).

  **Phones and touch.** On a phone the lightbox gives the image nearly the whole screen (a much smaller toolbar and padding; a sideways phone now shows the image at full size and keeps its caption), a gallery's previous/next buttons sit below the image instead of over it, and swiping moves through a gallery. Hover effects no longer stick after a tap, touch targets are larger (on touch screens the carousel's call-to-action has a 44px tap area without looking any bigger), card and figure grids fit narrow columns, the "open full size" hint is visible on touch screens, and an overflowing tab strip no longer shows an empty gap before its first tab. Its scroll arrows sit on the strip itself, fading the tabs beneath them, and now point the right way in right-to-left pages.

  **Carousel bullets** sit 24px apart (was 16px), on every screen, so each dot has its own 24px target (WCAG 2.5.8) - a small visible change to the pagination.

  **Keyboard and accessibility.** Tabs ignore modified arrow keys (Alt+Left stays "Back") and follow right-to-left text; high-contrast mode keeps the selected tab, borderless cards and carousel bullets visible; reduced motion also stops the card loading shimmer and tab transitions.

## 2.3.0

### Minor Changes

- 63622d7: More ways to style tabs, projects and text, with existing pages unchanged apart from two new defaults (both listed below).

  **Tabs.** Five new `variant`s: `segmented` (an iOS-style segmented control), `enclosed` (folder tabs that open into the panel), `solid` (the active tab filled with the accent color), `overline` (an accent bar on the active tab's top edge) and `glass` (a frosted, translucent track). New strip options: `align` (`start`/`center`/`end`), `size` (`sm`/`md`/`lg`), `sticky` (pins the strip while long panels scroll), `divider="false"` (no line between the strip and the panels) and `accent` (one color for this strip only). Two new transitions, `scale` and `blur`, and more CSS custom properties (label font size, letter spacing and text transform, strip and track backgrounds, badge colors, sticky offset, transition easing). Each `<met tab>` can now have a `badge` (a short count or status after its label, also shown in the pre-upgrade strip) and a `hint` (tooltip and accessible description). A tab can also be left out completely with `ignored`: it gets no button and no panel, and the DokuWiki plugin doesn't put it in the page HTML at all, so a draft or retired tab can stay in the source. This is different from `disabled`, which keeps the tab visible but greyed out. **New default:** `transition` is now `"slide"` (was `"fade-up"`), and the slide follows the direction you move: it comes in from the end when you go forward and from the start when you go back, mirrored in right-to-left text. Set `transition="fade-up"` or a site-wide `tabs.transition` default to keep the old animation.

  **Project.** `max-width` now accepts CSS units as well as plain numbers: `80%`, `60rem`, `90vw`, `70cqi`, or a `min()`/`clamp()` expression. A bare number is still pixels, and the `maxWidth` property still returns a number for it. New `variant`s: `outlined`, `elevated`, `tinted`, `accent` (a top accent bar) and `glass`. New `layout`s: `centered` (the hero centered), `hero` (the hero on a flat, softly tinted band), `split` (a sticky title column next to the content that stacks above it on narrow cards) and `stack` (a padded container that puts the same gap between all its children). Segmented and glass tab strips inside an article keep their own track.

  **Text.** A new `variant` for common patterns: `eyebrow`, `lead`, `display`, `subtitle`, `caption`, `muted` and `quote`. New typography attributes: `size`, `weight`, `italic`, `font`, `tone`, `leading`, `tracking`, `decoration`, `caps`, `numeric` and `hyphens`, plus `case="none"`. New layout attributes: `lines` (clamp to a number of lines), `columns` (newspaper columns that drop to one on phones) and `dropcap`. **New default:** justified text (`justify` or `align="justify"`) now gets `text-wrap: pretty` unless `wrap` is set; text that isn't justified is unchanged.

  All of this is in the Storybook docs, with new examples, galleries and stories (including phone-width ones).

## 2.2.3

### Patch Changes

- cca78af: Cards, carousel slides and figures now carry their text and links in the page's own HTML: the DokuWiki plugin writes each card's heading, subtitle and link, each slide's title, caption and call-to-action link, and each figure's title and caption (linked when it has an `href`) as plain, escaped light-DOM HTML. Search engines and other crawlers that read the HTML, and readers without JavaScript, now see them. With JavaScript nothing changes on screen: the text is hidden from the first paint and the upgraded components render their own copy, so nothing is shown or announced twice. Without JavaScript it is shown in the components' own styling, and a carousel becomes a scrollable strip of every slide. If a component's code can't be loaded at all, its text and links stay available to screen readers and keyboard users.

## 2.2.2

### Patch Changes

- 09ffd0f: Reduce the carousel caption's default backdrop blur from 20px to 2px, so image detail behind the caption (scientific figures especially) stays legible. The caption's tint, saturation, shadow and layout are unchanged, and `--met-carousel-glass-blur` still overrides it per carousel.

## 2.2.1

### Patch Changes

- 0a3dde7: Fix the carousel's first-paint layout shift: before it upgrades, a carousel's fallback image now sits in the same centered, width-capped box as the enhanced carousel, stays visible whichever of `<met-carousel>`/`<met-carousel-slide>` upgrades first, and hands over to the enhanced image without a blank or fade-in frame.
- dd8e850: Fix PHP 7.4 support: pages with figures (such as project pages) no longer fail with `Call to undefined function str_ends_with()`. The plugin now polyfills `str_ends_with()` alongside `str_starts_with()`, and the polyfills follow PHP 8's own results exactly.

## 2.2.0

### Minor Changes

- 4e4fbe8: Images now appear with the page instead of after the JavaScript. The DokuWiki plugin renders each figure, legacy image grid, carousel (its first slide) and card image as a plain image inside the component, so the browser starts downloading it with the HTML, readers without JavaScript see it, and its space exists from the first paint. The upgraded component reuses the same download and hides the plain copy, so nothing is fetched or announced twice. Figures showing this wiki's own media also get their image size filled in, so their space is reserved before the image arrives. Entrance animations no longer hide content that was already on screen, and no longer replay when a component is re-inserted.
- 22be972: The plugin build now ships `dist/met-components.d.ts`, React 19 JSX types for every `met-*` tag and alias, generated from the component contracts. The rebuilt Storybook documents every component with a live builder whose DokuWiki, HTML and React code stay in sync. The HTML output is checked against the real DokuWiki renderer.
- a023edc: Tabbed pages no longer visibly assemble themselves. The DokuWiki plugin now renders each valid `<met-tabs>` with its tab strip already in place over the panel that opens first (or the panel a link points into), with the same geometry as the enhanced component, so the upgrade replaces it in place instead of collapsing a stack of sections into tabs. Readers without JavaScript still get every panel stacked under its own heading, and if the Tabs script never loads, the stacked layout returns by itself after a few seconds. Its labels are already links, so readers can switch panels (with the mouse or the keyboard) before the script has loaded, and keep their place when it takes over. Tab sets with a non-default look (another variant or density, `fit="fill"`, `overflow="wrap"`, set on the tabs or as the site's default) keep the stacked layout until they load instead of a strip that would change. The panel on screen at load no longer replays its entrance animation; panels you switch to still do.

### Patch Changes

- 102ebb0: Faster repeat visits and safer updates. The plugin's script and stylesheet are now versioned by a hash of their content instead of the file's modification time, which could stay the same across a rebuild or change without one. A new `.htaccess` lets browsers keep the component files, whose names carry a hash of their content, for a year without asking again, and has them check the loader and stylesheet with a quick revalidation on each visit, so returning readers re-download only what a release changed. Pages with tabs start loading the tab component while the browser is still reading the page header. The deploy script keeps the previous release's component files for 30 days, so pages opened before an update keep working.
- 1870edd: Components no longer wait on a separate request before their first render. The DokuWiki plugin now writes the site's `conf/metcomponents.json` straight into the page as data instead of making every page fetch it from `lib/exe/ajax.php?call=metcomponents_config`, a second full DokuWiki request (with an 8-second timeout) that ran even when no config file existed. Configured defaults still apply from the first paint, with no flash of built-in defaults. The AJAX endpoint remains available for other embeddings and is now served with `Cache-Control: no-cache`.
- 1b612bf: The lightbox's download button now saves images under their real filename. An image served by DokuWiki through `lib/exe/fetch.php?media=…` is saved as the media file's own name, such as `figure.png`, instead of a mangled name like `fetch.php_media=projects_figure.png`. For other images the name comes from the URL path, ignoring query strings and fragments.

  The button now also downloads wiki images shown on a page from another origin (another host or port) instead of opening them in a new tab: the plugin adds `Access-Control-Allow-Origin: *` to `fetch.php` responses for media anonymous users may read. When a download still has to fall back to a new tab, the browser console says why.

  Pages no longer log dozens of blocked `chunks/*.js` module requests ("disallowed MIME type text/html"): the bundle's preload hints now resolve relative to the plugin's own `dist/` folder instead of the site root.
- 0b3d7a2: The plugin's page CSS is now one cached stylesheet instead of about 80 KB inlined into the `<head>` of every DokuWiki page. `pnpm run build` bundles and minifies the six stylesheets into `dist/met-components.css` (about 32 KB), which the plugin imports with the same cache-busting as the JavaScript bundle. It still loads before first paint, so content without JavaScript looks the same, and it keeps the exact cascade position of the old inline CSS, including relative to other plugins' inline styles. Without a build, the plugin inlines the source files as before.
- 214a7c1: Numeric attributes such as `gap`, `width` or `autoplay-delay` now accept only a complete, finite number. A value like `20garbage`, `2em` or `16px` used to be read as its leading digits (so `2em` silently became 2 pixels); it is now ignored like any other invalid value, and the documentation builder flags it. `Infinity` and out-of-range exponents are rejected too.
- 22be972: Setting a typed property with a string now coerces it the same way the matching attribute is parsed. For example, `figure.zoomable = "false"` turns zooming off and `figure.maxZoom = "6"` sets the number 6. Previously these strings were stored as-is, so `"false"` counted as true. This is what React 19 does whenever an element is already upgraded when it renders.
- 583b87d: URL attributes are now checked the way browsers read them. The DokuWiki plugin, the browser runtime and the Storybook documentation compiler share one rule: leading or trailing spaces and control characters are stripped and tabs and newlines removed before the scheme is read, so values such as `href=" javascript:alert(1)"`, `href="java<TAB>script:…"` or `href="javascript:12/alert(1)"` are dropped instead of reaching the page as links. Caption links, `srcset` candidates and `images` entries follow the same rule, and `<met-figure>` now also refuses unsafe `src`, `full-src` and `srcset` values set from HTML or JavaScript.

## 2.1.0

### Minor Changes

- 73a0670: Add `<met table>` (`<met-table>`): a responsive table component with a unified caption-and-table shell, four variants (`modern`, `academic`, `matrix`, `contrast`; `grid` and `bands` remain aliases) and independent `striped`, `column-lines`, `font-family`, `density`, radius, border, shadow, color and caption modifiers, plus per-column widths and alignment. Author it with nested `<met table-head|table-body|table-foot>`, `<met table-row>` and `<met table-cell>` parts (colspan, rowspan, scope, per-cell alignment and colors, inline formatting, links and LaTeX), which the DokuWiki plugin compiles to valid native table HTML on the server; native DokuWiki table syntax inside `<met table>` keeps working. Table cells, headers and captions share a new reusable `RichText` module (links, auto-URLs, formatting, sub/superscript, MathJax math and copy-as-LaTeX).

## 2.0.0

### Major Changes

- 12c769f: Redefine `<met-figure-grid layout="row">` as a true balanced row of complete figures. Previously, `row` gave every image the same fixed media height (`rowHeight`) and let captions grow past their own image's width; a caption-heavy row could also wrap onto multiple lines despite the documented "single row" contract. `row` now solves for equal *total* figure height (image + caption together) across the whole row, preserves each image's real aspect ratio without cropping, constrains every caption to exactly its own image's width, and never wraps - a genuinely narrow container instead falls back to a deliberate single-column stack.

  **Breaking:** the `rowHeight`/`row-height` prop is removed - it only ever meant something under the old fixed-media-height design. Sites whose `config.yaml` still sets `runtime.components.figure-grid.defaults.rowHeight` don't need to change anything: that key is now silently ignored rather than failing config validation. Any wiki markup using `row-height="…"` can simply drop the attribute; row layout no longer needs it.

## 1.5.1

### Patch Changes

- 9a426d8: Fixed a production `TypeError` (`beginRenderSuppression(): Argument #2 ($suppressionStartedHere) must be of type bool, null given`) that could occur when rendering a wiki page whose DokuWiki instructions were cached by an older build of this plugin, from before the `<met tabs>`/`<met tab>`/flow-content render data included `valid`/`suppressionStartedHere` at all. Such legacy cached instructions are now treated exactly as they were before those fields existed (`valid` defaults to `true`, `suppressionStartedHere` defaults to `false`), so an upgrade no longer requires readers to wait for (or an admin to force) a full cache rebuild before affected pages render again. The same missing-`valid`-defaults-to-`true` compatibility applies to plain leaf, container, and rich-body components too.

## 1.5.0

### Minor Changes

- 9929365: Added `previews` to `<met-bibliography>` (default `true`) - a single, bibliography-level switch for the scholarly hover/focus preview popover on every `<met-cite>`/`<met-xref>` in that bibliography's own content scope, including inside Figure body captions. Click navigation, smooth scrolling, and target highlighting are unaffected either way. A citation resolves its owning bibliography unambiguously through its target `<met-reference>`'s own parent; a cross-reference (with no bibliography of its own) resolves whichever bibliography structurally controls its local content scope - the bibliography and the xref sharing the deepest common DOM ancestor on the page, with no `<met-tab>` dependency. If two or more bibliographies are equally local to a given xref (a genuine DOM-structural tie), the scope is treated as unresolved rather than picking one by document order - previews then fall back to enabled, the same fallback as no controlling bibliography existing at all. An already-open preview also closes immediately if its scope's `previews` flips to `false` mid-interaction, rather than staying open until an unrelated blur/pointerleave. The existing per-`<met-cite>`/`<met-xref>` `preview` prop still applies underneath this.

  Added `variant="modern"` to `<met-figure>`/`<met-figure-grid>` - a restrained academic card (elevated surface, thin border, ~14px radius, clipped media, an extremely subtle shadow, and a padded muted caption). On `<met-figure-grid>`, this applies per item rather than wrapping the whole collection in one card, automatically for both legacy `images[]` entries and slotted `<met-figure>` children (an explicit `variant` on a child, or in `figureDefaults`, still wins). Existing variants (`outline`/`card`/`frame`/`quiet`) and the default style are unchanged.

  `variant="modern"` is now a genuine **preset**, not a closed, isolated style: the existing general-purpose `shadow`, `radius`, `borderWidth`, `borderColor`, and `borderOpacity` props now override the corresponding part of the modern preset when set explicitly (including setting one back to `"none"`/`0`). `background` keeps its existing, documented meaning (the media placeholder only) - it is never reinterpreted as a "modern card surface" override. `hoverEffect="lift"`/`"glow"` now move the whole modern card (border, surface, and shadow together) rather than just the clipped image inside it; every other variant's hover effects, and modern's own `zoom`/`brighten`/`desaturate`, are unchanged. `modifiers="quiet"` combined with `variant="modern"` now wins outright - no outer card border/shadow/surface/caption padding/divider - matching `quiet`'s own "zero chrome anywhere" contract, rather than modern's chrome partially showing through. On `<met-figure-grid>`, an explicit grid-level `shadow`/`radius`/`borderWidth`/`borderColor`/`borderOpacity` similarly flows to each modern item, and (for slotted `<met-figure>` children) to any child that doesn't already set its own value or have one set via `figureDefaults` - a non-modern grid's behavior is unaffected, since this propagation is gated on `variant="modern"`.

  Added a new, variant-independent `captionDivider` prop (`caption-divider` attribute; `"auto"` (default) / `"none"` / `"line"`) to `<met-figure>`/`<met-figure-grid>`, for the boundary line between the media and its caption. `"auto"` shows it automatically for `variant="modern"` and hides it otherwise; `"line"` shows it for any variant whose caption sits in its own distinct section; `"none"` always suppresses it. It is always suppressed - regardless of its own value - when the caption is overlaid on the media (`captionOverlay`) or under `variant="quiet"`, since neither has a distinct caption section for a divider to bound. On `<met-figure-grid>`, an explicit grid-level `captionDivider` (including an explicitly-written `"auto"`, distinct from the grid never setting it at all) flows to slotted children the same way the style props above do, independent of the grid's own `variant`.
- 65931b6: Added a new, generic card component system: `<met-card-grid>`, `<met-card>`, and `<met-card-section>`. Together they replace hand-built, page-specific HTML/CSS/JS card layouts (e.g. an external-research-stays listing, a projects grid) with reusable, domain-agnostic components - there is no `research-stay`/`project-card`/`objectives-card` component; the same three components express both kinds of page through props, variants, and authored content alone.

  `<met-card-grid>` owns collection concerns only: responsive layout, a preferred maximum column count (`columns`), a column-width floor (`min-card-width`), gaps, cross-card section alignment (always on), and optional sorting. It is intrinsically responsive to its own available width via CSS Grid `auto-fit`/`minmax()` - never a viewport media-query ladder, never JS row detection. Sorting is disabled by default (`sort="none"` retains authored order); `sort="asc"/"desc"` reads a fully generic `sort-by="<key>"` attribute (`sort-by="start-date"` reads `data-start-date` on each direct `<met-card>` child - not a special Card prop, purely arbitrary author metadata) with `sort-type="text"/"number"/"date"`. `sort-type="date"` requires a strict, timezone-free ISO calendar key (`YYYY-MM-DD`, validated for real month/day ranges including leap years) compared as plain strings - never `new Date(...)`. Sorting physically reorders the light-DOM `<met-card>` nodes (never CSS `order`), so rendered, keyboard, and accessibility order always agree; missing/invalid keys always sort after every valid value regardless of direction, and equal keys retain their relative authored order (a stable sort). An optional `card-defaults` JSON prop (mirroring `<met-figure-grid>`'s own `figureDefaults`) applies collection-level defaults to nested cards for any Card prop marked `inheritable` on its contract - content/identity props (`image`, `href`, `title`, `subtitle`, `alt`, `decorative`, `heading-level`) are excluded both semantically and as a security boundary (a `card-defaults` payload can never inject an arbitrary `href`). Precedence: Card built-in < runtime Card default < `card-defaults` < the child's own explicit value.

  `<met-card>` owns presentation only: an optional image, title/subtitle, an optional link (when `href` is set, only the media+heading region becomes a link, never the whole card body, since sections may hold their own interactive content), a visual preset (`variant="inset"/"flush"/"plain"`), and projection of arbitrary `<met-card-section>` children. Variants are overridable presets, not locked styles, following the same parallel `-override` CSS custom-property pattern that fixed `<met-figure>`'s own `variant="modern"` bug: any explicit appearance prop (`radius`, `shadow`, `background`, `border-width`, ...) always overrides the preset's own default for that property. Styling props include `background`/`media-background`/`text-color`/`muted-color`/`accent-color`, `radius`/`shadow`/`border-width`/`border-color`/`border-opacity`, `padding`/`content-padding`, and `image-height`/`image-ratio`/`image-fit`/`image-position`/`image-radius`. `hover-effect` is a space-separated composable token list (`lift`/`zoom`/`glow` - e.g. `hover-effect="lift zoom"`), matching this library's existing composable hover-effect convention; `load-animation` reuses the shared entrance-animation style union. Images reuse the existing skeleton/fade-in loading-state machine and default to `loading="lazy"`.

  `<met-card-section>` is one vertically-alignable content track. `variant="default"` (the default) admits genuine DokuWiki flow content - prose, emphasis, links, lists, even nested met-components - projected through a real `<slot />`. `variant="metadata"` (with a `label` attribute) renders a generic two-column label/value treatment; the label is real, accessible Shadow-DOM content, not a CSS pseudo-element trick (the only pseudo-element involved is a pre-upgrade/no-JS visual fallback, scoped to `met-card-section:not(:defined)`, that disappears the instant the real component upgrades).

  Cross-card section alignment across a visual row is done entirely with CSS Grid `subgrid` - there is no JS height measurement, no `getBoundingClientRect()`-based alignment engine, and no `ResizeObserver` reflow loop of the kind the hand-built pages this system replaces used to need, proven end-to-end in a real browser before implementation and re-proven against the shipped components. A card with fewer sections than its row-mates spans the same total track count without rendering any placeholder content for the tracks it doesn't use. Because `<met-card-grid>` must keep its direct `<met-card>` children as genuine light-DOM CSS grid items for `subgrid` to work, it is the one collection component in this project with no Shadow DOM at all; its layout lives in the DokuWiki plugin's injected global stylesheet instead.

  As part of this work, `custom-elements/defineMetElement.ts` gained a `connectedMoveCallback` implementation (for `Element.prototype.moveBefore`, where supported) and a deferred-disconnect mechanism, so physically reordering an already-upgraded component within the same parent - as `<met-card-grid>`'s sort engine does - never tears down and remounts its React tree. This benefits every `defineMetElement`-based component, not just Card: image-load state, entrance animations, and keyboard focus all now survive a same-parent physical reorder rather than resetting (verified end-to-end by a real-browser test). A genuine cross-parent move now also re-renders rather than doing nothing, so any hook that derives its state from the element's live ancestry (e.g. Card's own nearest-`<met-card-grid>` lookup) re-resolves against its new position instead of staying silently bound to the old one.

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
