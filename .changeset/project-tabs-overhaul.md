---
"met-components": minor
---

Project page and tabs overhaul: a generic project section, a richer project header, always-reachable tabs and a server-rendered research-project graph for search engines.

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
