---
"met-components": minor
---

Homepage components and site-wide SEO: `hero`, `section`, `logo-grid` / `logo` and `seo`, all rendered on the server with no JavaScript.

**New components**

- `<met hero>` renders a native `<header>` holding the page's one `<h1>`. It takes an optional `subtitle` line, `eyebrow` and `summary`. Variants: `align`, `width` (`reading|wide|full`), `title-size` and `tone`. Without a `title` it uses the page title, then the wiki title. Below desktop it becomes a start-aligned headline on the site's H1 tokens, with a brand-colour accent and the subtitle as a muted second line; on phones hero and section span the full page width.
- `<met section>` renders a native `<section>`. Its optional heading also gets a TOC entry and names the landmark. Variants: `width`, `spacing`, `surface` (`none|subtle|rule`) and `align`.
- `<met logo-grid>` renders a named `<ul>` of `<met logo>` items. Each logo takes `src` (a URL or a DokuWiki media ID such as `add:logo.png`), `alt` and an optional `href`. The grid has `columns` (a maximum, stepping down by itself), `gap`, `variant` (`plain|card|muted`) and `logo-height`. Logos get their real `width`/`height` and a responsive `srcset`, so they never shift the layout.
- `<met seo>` is a metadata-only directive. It describes the page's main entity (shared with `<met project>`), its `page-type` and `description`. On the start page it also sets the site name, alternate names and publisher. It renders nothing.

**SEO**

- Every page's JSON-LD `WebSite` node carries the site name, alternate names and publisher (`@id …/#organization`, logo, `sameAs`) declared once by the start page's `<met seo>`.
- Open Graph and Twitter tags are emitted on every page, falling back to the site logo. The new `seo_all_pages` setting (on by default) limits this to pages that use the components.

**Performance**

- Large local images in `figure`, `carousel-slide` and `logo` get an automatic, token-signed `srcset` and `sizes`. Phones no longer download the 1600px originals, which improves LCP.
- A bare media ID now resolves its intrinsic size (`localImageSize`), so authored `intrinsic-width`/`intrinsic-height` are unnecessary.
- The hero, section and logo-grid styles (`layout.css`) load only on pages that use them, instead of blocking rendering on every page.
