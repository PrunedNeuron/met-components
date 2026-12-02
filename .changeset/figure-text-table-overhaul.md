---
"met-components": minor
---

Figure, figure grid, text and table overhaul: one site-aware palette, semantic output, mobile-ready tables and leaner pages.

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
