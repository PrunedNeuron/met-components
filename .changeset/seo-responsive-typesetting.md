---
'met-components': minor
---

Better search visibility, faster pages, and project pages that read well on every screen size.

**Justified text, typeset properly.** Justified text (`<met text justify>`, and the new `justify` on `<met project>` and `<met project-body>`) now justifies running paragraphs only: lists, headings, tables, figures and bibliographies stay start-aligned (`justify-scope="all"` restores the old behavior). It is also hyphenated (words of 7+ letters, in the page's language), so lines stay evenly spaced instead of stretching around long words, and long bare URLs can wrap at their own punctuation. It stays justified down to an ordinary phone; only a very narrow column (below `justify-min`, 18rem by default - a 320px phone) switches to start alignment, still hyphenated. **New defaults:** justified lists are no longer justified, justified text is hyphenated, and narrow columns fall back to start alignment - set `hyphens`, `justify-scope="all"` or `justify-min="none"` to opt out.

**Project sections.** New `<met project-header>`, `<met project-body>` and `<met project-references>` mark the parts of a project page, each with its own responsive rules. `<met project-references>` styles a plain DokuWiki reference list and a `<met bibliography>` identically, so a page can move to the bibliography later with no visual change.

**Figures.** A `caption-align="justify"` caption is hyphenated, and falls back to start alignment in a very narrow figure; the new `caption-justify="always"` keeps it justified at every width. Upgraded figure images load lazily (unless `fetch-priority="high"`), and the page's first image loads eagerly.

**Search engines.** Pages using the components get a `<meta name="description">` from their abstract (`~~META:description abstract~~`) unless the template already sets one. Pages with figures or references get schema.org structured data (images with captions; references as scholarly citations with authors, year, journal and DOI). Citations and cross-references are real links in the page HTML, and formulas carry their TeX source.

**Card grids load without moving.** A grid sorted by a date or number (`sort-type="date"`/`"number"`) now arrives already in its sorted order, so its cards no longer rearrange themselves once the page has loaded, and the image loaded first is the first card's. All of a grid's cards appear at once instead of one after another, so the grid no longer reflows card by card (on the research-stays overview this removed a layout shift of 0.36).

**Phones and touch.** On a phone the lightbox gives the image nearly the whole screen (a much smaller toolbar and padding; a sideways phone now shows the image at full size and keeps its caption), a gallery's previous/next buttons sit below the image instead of over it, and swiping moves through a gallery. Hover effects no longer stick after a tap, touch targets are larger (on touch screens the carousel's call-to-action has a 44px tap area without looking any bigger), card and figure grids fit narrow columns, the "open full size" hint is visible on touch screens, and an overflowing tab strip no longer shows an empty gap before its first tab. Its scroll arrows sit on the strip itself, fading the tabs beneath them, and now point the right way in right-to-left pages.

**Carousel bullets** sit 24px apart (was 16px), on every screen, so each dot has its own 24px target (WCAG 2.5.8) - a small visible change to the pagination.

**Keyboard and accessibility.** Tabs ignore modified arrow keys (Alt+Left stays "Back") and follow right-to-left text; high-contrast mode keeps the selected tab, borderless cards and carousel bullets visible; reduced motion also stops the card loading shimmer and tab transitions.
