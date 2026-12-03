---
"met-components": minor
---

Project page and tabs overhaul: a generic project section, a richer project header, always-reachable tabs and a server-rendered research-project graph for search engines.

**Behavior changes (defaults)**

- `<met tabs>` `sticky` is now `auto | always | none` and defaults to `auto`: the strip pins below the site header while a panel scrolls (except in a short viewport, a phone held sideways). Docked, it sits on a frosted, full-viewport-width backdrop with a little air around the tabs, and glides with the site header when the site lowers `--met-tabs-sticky-top` (e.g. a header that slides away on scroll). A nested tab set defaults to `none`. The bare `sticky` attribute still means always; `sticky="false"` means none.
- Switching tabs while the strip is pinned scrolls the new panel's start into view (`scroll-on-change="never"` opts out). URL, API and citation activations never scroll the page.
- An unlabeled tab list is named "‹project title› – sections" inside a project, otherwise "Sections" (was "Tabbed content").
- `<met project>` sheds its card frame on phone-width screens (viewport under 40rem): no surface, border, shadow, radius or padding, the content using the full page column. `mobile="card"` keeps the card. Wider screens are unchanged.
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

- Tab switches no longer scroll the page for URL-, API- and citation-driven activations; hash writes are encoded; deep links land below the pinned strip and the site header.
- No dangling ARIA id references between the shadow tab buttons and their panels; every tab panel is named after its tab.
- The pre-upgrade strip highlights a deep-linked tab for up to 16 tabs (was 8); images in initially hidden tabs are never given fetch priority.
