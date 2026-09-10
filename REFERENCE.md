# met-components — complete reference

Everything below is copied directly from the current source files, not from memory. If this document and the code ever disagree, the code wins — but as of this writing they match.

---

## How to actually test this yourself

```bash
cd met-components
pnpm install        # first time only
pnpm dev             # starts a local dev server
```

Open **http://localhost:5173** in your browser. That page (`index.html`) already contains a live example of every feature described below — scroll through it, hover over things, click things, resize your browser window. Edit `index.html` directly to try your own combinations; the page hot-reloads on save, no rebuild needed.

When you're happy with something, copy the exact `<met-figure ...>` block you tested and translate it into wiki syntax:

```
<met figure src="..." title="..." caption="..." modifiers="card" hover-effect="lift">
```

(`<met ...>` is the DokuWiki shorthand — same attributes, no closing tag needed. The original `<wc ...>` shorthand still works too, indefinitely, for any already-published page - both forms produce identical output.)

To deploy for real: `pnpm run build`, then copy `dokuwiki-plugin/metcomponents/` to your DokuWiki server's `lib/plugins/metcomponents/`.

**One rule that applies to every attribute below:** any prop name with more than one word is written in kebab-case in actual HTML/wiki markup — `captionAlign` (the underlying prop) is written `caption-align` (the attribute you type). Single-word props (`radius`, `shadow`, `columns`) don't change.

---

## `<met-figure>` — every prop

```
src              string, required     — image URL (any format the browser supports: PNG, JPEG, SVG, WebP, GIF, AVIF, data: URIs, ...)
alt              string                — accessible alt text; falls back to caption, then title, if omitted
title            string                — short label, e.g. "Figure 1"
caption          string                — the description; may contain HTML (see "Rich captions" below)
width            number                — max width in px
ratio            string                — aspect-ratio, e.g. "16/9", "4/3"
href             string                — wraps the image in a link (ignored if lightbox is also set)
full-src         string                — separate, higher-resolution image shown ONLY in the lightbox (lightbox); the on-page thumbnail keeps using src. Falls back to src when omitted.
lightbox-caption string                — separate caption text shown ONLY in the lightbox, overriding the normal caption there. Falls back to the regular title/caption when omitted (but see show-lightbox-caption below - the lightbox caption is hidden by default). Set to the literal string "false" to hide the lightbox caption entirely, or use hide-lightbox-caption (below) instead.
hide-lightbox-caption boolean, default true   — hides the lightbox caption entirely. The lightbox caption is hidden by DEFAULT (this prop mainly exists for explicitness, and for hide-lightbox-caption="false" as an alternative to show-lightbox-caption below).
show-lightbox-caption boolean, default false   — shows the lightbox caption, opting back out of the default hide-lightbox-caption behavior above - <met-figure show-lightbox-caption lightbox>. Has no effect if lightbox-caption="false" or hide-lightbox-caption="true" is also set (an explicit hide always wins).
caption-min-width number (px), default 320 (20rem)   — the reading-width floor applied to the whole figure whenever a caption is present (see "Narrow figures and captions" below). Override for captions that are typically shorter or longer than an ordinary sentence.

caption-align    "left" | "center" | "right"
caption-style    "default" | "minimal" | "badge" | "quote" | "eyebrow" | "underline" | "serif" | "boxed"
caption-position "top" | "bottom", default "bottom"   — recommended alternative to modifiers="caption-top"

fit              "cover" | "responsive" | "original", default "cover"   — how the image is sized within the figure (see below); "responsive" is the recommended alternative to modifiers="natural", "original" to modifiers="fit"
variant          "outline" | "card" | "frame" | "quiet" — recommended alternative to modifiers="outline"/"card"/"frame"/"quiet"
position         "float-left" | "float-right" | "side" | "full-bleed"   — recommended alternative to the same-named modifiers tokens
caption-overlay  "none" | "always" | "hover", default "none"   — "always" is the old modifiers="overlay"; "hover" is modifiers="overlay reveal" together (reveal never did anything without overlay also being set, so this expresses the real relationship directly as one choice of three, not two separately-combinable tokens)

modifiers        legacy, still fully supported - space-separated, combine any number:
                 natural, fit, outline, overlay, reveal, card, frame, quiet,
                 float-left, float-right, caption-top, side, full-bleed
                 (center-text also works, kept for backward compatibility — prefer caption-align="center")
                 Prefer the dedicated props above for new content - they're
                 equivalent (modifiers="card" and variant="card" produce the
                 identical result), just more discoverable and typo-proof
                 than a string of tokens to memorize. Both forms can be used
                 together without conflict; there's no reason to, but
                 nothing breaks if you do.

radius           number (px)           — corner rounding
shadow           "none" | "soft" | "medium" | "strong"
accent-color     any CSS color         — used for links, glow, badge/eyebrow/underline/quote accents
background       any CSS color         — media placeholder background

border-width     number (px)
border-color     any CSS color
border-opacity   number 0–1            — multiplies border-color's alpha

hover-effect     space-separated, combine any number: zoom, lift, glow, brighten, desaturate
hover-intensity  number, default 1.0   — multiplier: 0.5 = half as pronounced, 2 = double
hover-duration   number (seconds)      — transition speed for hover-effect

load-animation   "none" | "fade" | "fade-up" | "fade-scale" | "zoom-in"   — plays once on scroll into view
lightbox         boolean, default false   — click to open a full-size dismissable overlay. Preferred over click-action="lightbox" (still fully supported - see DEPRECATIONS.md) since it's a plain toggle, not a string with one meaningful setting. Can be written as either lightbox="true" or the bare lightbox (real HTML boolean-attribute semantics - see "Boolean attributes" below).
zoomable         boolean, default false   — mousewheel zoom + drag-to-pan inside the lightbox. Only meaningful together with lightbox. Resets to 1x whenever the lightbox closes. Preferred over zoom-pan (still fully supported - see DEPRECATIONS.md). Can be written as either zoomable="true" or the bare zoomable (real HTML boolean-attribute semantics - see "Boolean attributes" below).
max-zoom         number, default 4        — only applies when zoomable is true

click-action     "none" | "lightbox"   — DEPRECATED, use lightbox instead (see DEPRECATIONS.md) - still fully supported for already-published content
zoom-pan         boolean, default false   — DEPRECATED, use zoomable instead (see DEPRECATIONS.md) - still fully supported for already-published content
```

### `fit` reference — how the image is sized

Named after the real CSS `object-fit` vocabulary, not this project's own previous modifier token names (which stay supported forever, unchanged - see the table below) - `fit="fit"` told a reader nothing about what actually fit what; these three read as what they do on first glance.

| `fit` value | Effect |
|---|---|
| `responsive` (default) | No cropping — the image keeps its own natural aspect ratio, scaled to fill the figure's width — same as omitting `fit` entirely. Default since this crops nothing, which matters for scientific figures where cropping risks cutting off panel labels or data |
| `cover` | Crops to fill the figure's own aspect-ratio box (the `ratio` prop, or 16/9) — the old default; still fully available, just no longer implicit |
| `original` | The image renders at its own true pixel size, never enlarged past it, centered within the figure. For an SVG authored with only a `viewBox` (no `width`/`height` attributes on its root element, which has no real intrinsic pixel size at all) — this automatically falls back to `responsive` instead, since there's no true resolution to preserve in the first place |

**Legacy `fit` values** — before `fit` used the vocabulary above, its accepted values *were* `"natural"`/`"fit"` (the same words as the `modifiers="..."` tokens below, but as a direct `fit="..."` attribute). Both are still accepted, forever, for already-published content: `fit="natural"` behaves exactly like `fit="responsive"` (unchanged meaning), and `fit="fit"` also behaves like `fit="responsive"` (deliberately re-pointed, not restored to its old `original`-like meaning, since cropping is never wanted here regardless of which legacy spelling was used).

### Modifier reference — what each one actually does

| Modifier | Effect |
|---|---|
| `natural` | Legacy name for `fit="responsive"` (see above) — image keeps its natural aspect ratio instead of the default 16/9 crop |
| `fit` | Legacy name for `fit="original"` (see above) — box shrinks to the image's own size instead of stretching full-width |
| `outline` | Adds a subtle 1px border (shorthand for `border-width="1"`) |
| `overlay` | Caption sits on top of the image instead of below it |
| `reveal` | Combined with `overlay`: caption fades in only on hover |
| `card` | White background, border, soft shadow, tight padding — modern look |
| `frame` | Generous padding, hairline border, softer shadow — traditional picture-frame mat |
| `quiet` | Zero chrome anywhere — no shadow, no border, blends into surrounding text |
| `float-left` / `float-right` | Text wraps around the figure (desktop only) |
| `caption-top` | Caption renders above the image instead of below |
| `side` | Image and caption sit side-by-side (≥640px viewports) |
| `full-bleed` | No corner rounding, no caption side-padding |

### Hover effects — what each one actually does

| Effect | Animates |
|---|---|
| `zoom` | Image scales up 4.5% × intensity |
| `lift` | Whole media box rises with an elevation shadow |
| `glow` | Soft ring in `accent-color` around the media box |
| `brighten` | Gentle brightness/saturation increase, no movement |
| `desaturate` | Grayscale at rest, full color on hover (intensity controls how grayscale — 1 = fully, 0.5 = half) |

Combine any number: `hover-effect="zoom lift glow"` runs all three at once.

### Caption styles — what each one actually does

| Style | Look |
|---|---|
| `default` | `**Title**: caption text`, plain, inline |
| `minimal` | Smaller, 82% opacity — quiet, doesn't compete with the image |
| `badge` | Title as a filled accent-colored pill |
| `quote` | Left accent-colored border bar, like a blockquote |
| `eyebrow` | Title on its own line above, small and letter-spaced (editorial "kicker" style) |
| `underline` | Colored underline beneath just the title |
| `serif` | Serif typeface for the caption — the academic-journal convention |
| `boxed` | Caption sits in its own bordered, softly shaded panel |

`badge` and `eyebrow` use a space instead of a colon after the title (the pill/line-break already separates it visually).

### Example — several features combined

```
<met figure
  src="https://your-wiki.example/photo.jpg"
  title="Figure 2"
  caption="Station for calibration of aerosol photometers on the roof at NASA GSFC."
  width="900"
  modifiers="card"
  hover-effect="lift"
  hover-intensity="1.5"
  caption-style="eyebrow"
  accent-color="#c0392b">
```

---

## `<met-figure-grid>` — every prop

Same design as `<met-figure>`, with these differences:

```
images           JSON array, required — [{"src":"a.jpg","alt":"Dendrite 1"},{"src":"b.jpg","alt":"Dendrite 2"}]
                 each entry also accepts optional per-image overrides: "fullSrc" (higher-res image for the lightbox), "width"/"height" (px, forces that image's rendered size regardless of layout), "title"/"caption"/"captionAlign"/"captionStyle" (a caption under that one image, independent of the grid's shared caption below - defaults to captionStyle "default" regardless of the grid-level captionStyle), and "lightboxCaption" (overrides what shows in the gallery lightbox for that image specifically - falls back to that image's own title/caption, then alt, when omitted; "false" or "hideLightboxCaption": true hides it entirely for that image - the latter a plain boolean alternative, since GridImage entries are JSON, not HTML attributes, so a real boolean was always just as easy to write)
width            number (px)          — caps the whole grid's rendered width, matching Figure's own width prop exactly. Defaults to filling 100% of the embedding page's available width, not a fixed viewport-relative fraction - see "Responsive design" below for why.
caption-min-width number (px), default 320 (20rem)   — same purpose as Figure's caption-min-width, applied both to the grid's shared caption and (at 70% of this value) individual per-image captions in layout="row".
columns          number, default 6    — max columns at full width; reflows continuously as the grid narrows (see "Responsive design" below), not at fixed breakpoints. Only applies in layout="grid" (the default).
layout           "grid" | "row", default "grid"   — "grid" is the existing column-count behavior, unchanged. "row" scales every image in a row to one shared height (row-height below), with width following each image's own aspect ratio - a simple flex-row pattern, not a full justified-gallery algorithm.
row-height       number (px), default 220   — only applies in layout="row"
modifiers        legacy, still fully supported - outline, card, frame, caption-top   (no natural/fit/overlay/side — those are Figure-only per-image concepts)
variant          "outline" | "card" | "frame"   — recommended alternative to the modifiers tokens above
caption-position "top" | "bottom", default "bottom"   — recommended alternative to modifiers="caption-top"
hover-effect     zoom   (only one exists for grid thumbnails today)
lightbox         boolean, default false   — opens a navigable gallery (arrow keys, wraparound, counter), not just a single image. Preferred over click-action="lightbox" (still fully supported - see DEPRECATIONS.md). Can be written as either lightbox="true" or the bare lightbox (real HTML boolean-attribute semantics - see "Boolean attributes" below).
zoomable         boolean, default false   — mousewheel zoom + drag-to-pan inside the gallery lightbox. Resets to 1x on every navigation (prev/next/close), so the next photo never opens already zoomed in. Preferred over zoom-pan (still fully supported - see DEPRECATIONS.md). Can be written as either zoomable="true" or the bare zoomable (real HTML boolean-attribute semantics - see "Boolean attributes" below).
max-zoom         number, default 4        — only applies when zoomable is true

click-action     "none" | "lightbox"  — DEPRECATED, use lightbox instead (see DEPRECATIONS.md) - still fully supported for already-published content
zoom-pan         boolean, default false   — DEPRECATED, use zoomable instead (see DEPRECATIONS.md) - still fully supported for already-published content
```

Everything else — `title`, `caption`, `caption-align`, `caption-style`, `radius`, `shadow`, `accent-color`, `background`, `border-width`, `border-color`, `border-opacity`, `hover-intensity`, `hover-duration`, `load-animation` — works identically to `<met-figure>` and applies to the shared caption / whole grid.

**Note:** `frame` on a grid wraps the *whole grid* as one framed unit (not each thumbnail individually — that's what `card` does instead).

### Example

```
<met figure-grid
  images='[{"src":"...d1.png","alt":"Dendrite 1"},{"src":"...d2.png","alt":"Dendrite 2"},{"src":"...d3.png","alt":"Dendrite 3"}]'
  title="Figure 1"
  caption="Simulated dendrites and plates."
  caption-align="center"
  columns="3"
  modifiers="outline"
  lightbox
  load-animation="fade-up">
```

### Row layout with per-image captions and overrides

```
<met figure-grid
  images='[
    {"src":"...wide.jpg","alt":"Wide shot","caption":"The full array"},
    {"src":"...tall.jpg","alt":"Tall shot","fullSrc":"...tall-fullres.jpg"},
    {"src":"...logo.png","alt":"Logo","width":80,"height":80}
  ]'
  layout="row"
  row-height="200"
  lightbox>
```

### Lightbox with mousewheel zoom + drag-to-pan

```
<met figure
  src="...micrograph.jpg"
  full-src="...micrograph-fullres.jpg"
  caption="High-resolution scan - scroll to zoom, drag to pan."
  lightbox
  zoomable
  max-zoom="6">
```

**Boolean attributes:** `lightbox`, `zoomable` (and every other boolean prop) can be written either way - `zoomable="true"` or the bare `zoomable` - both mean true, matching native HTML boolean-attribute semantics. This works for any `<met ...>`/`<wc ...>`-authored wiki markup (the actual authoring surface); it's handled server-side by the PHP syntax layer, not the browser, so it does not extend to someone hand-writing raw `<met-figure zoomable>` HTML directly (a real, documented platform limitation of the underlying Custom Elements wrapper - see syntax.php's own comment for the full explanation, if curious).

---

## Rich captions — links, icons, and math together

`caption` and `title` accept real HTML, sanitized through DOMPurify (links, bold/italic, inline `<svg>`/`<img>` icons — nothing that can execute script or navigate via an unsafe scheme):

```
<met figure src="..." caption='See <a href="https://example.com">this station</a> for details.'>
```

A bare URL is auto-linkified even with no HTML written at all:

```
<met figure src="..." caption="Dataset: https://example.com/data.csv">
```

LaTeX math renders automatically anywhere in `title` or `caption` — `$...$`, `$$...$$`, `\(...\)`, `\[...\]`:

```
<met figure src="..." caption="Radiative flux follows $F = \sigma T^4$.">
```

All three — links, icons, math — work together in the same caption, and continue working inside the lightbox.

**Copying math as LaTeX.** Selecting and copying a caption (or a standalone `<met-math>` expression) that contains rendered math copies the original LaTeX source for that math, not the rendered glyphs/markup — paste it into a `.tex` file, another wiki page, or a chat and you get back real, usable `$F = \sigma T^4$`-style source, exactly as it was authored. Works for either math engine (see below) off one shared mechanism, not something specific to KaTeX. Only the plain-text clipboard payload is affected — pasting into a rich-text app still gets the normal HTML fallback for everything outside the math.

### Line breaks and multi-paragraph captions

Use `<br>` for a line break, and `<br><br>` (or two in a row) for a paragraph gap - both are allowed tags:

```
<met figure src="..." caption="First paragraph.<br><br>Second paragraph.">
```

You can spread a long caption across multiple lines in the wiki source for
readability - that's purely cosmetic in the source and has no effect on
the rendered output (plain newlines in the source collapse to normal
spaces when rendered, same as HTML always does - only `<br>` produces a
visible break):

```
<met figure src="..."
    caption="
        Panel (a): first part of the caption.<br><br>
        Panel (b): second part of the caption.
    ">
```

**If you're on an older copy of this plugin and `<br>` or any other embedded
tag (`<strong>`, `<a href>`, etc.) inside a caption breaks the whole figure**
(the tag stops rendering partway through, or dumps garbled leftover text
onto the page) - that was a real bug in `syntax.php`'s tag-matching regex,
fixed in this version. The old regex matched up to the *first* `>`
character anywhere in the tag, with no awareness of quoting, so a `>`
inside a quoted attribute value (from an embedded `<br>` or any other tag)
was indistinguishable from the tag's own closing `>` and silently
truncated everything after it. Re-deploy `syntax.php` from this package to
pick up the fix; `dokuwiki-plugin/metcomponents/test-syntax.php` is a
standalone regression test for it if you ever touch that file again.

---

## `<met-math>` — standalone equations

```
tex        string, required   — raw LaTeX, e.g. "F = \sigma T^4"
display    boolean            — true renders as a centered block equation; omit for inline
```

```
<met math tex="\frac{\partial T}{\partial t} = -\nabla \cdot (\mathbf{v} T) + Q" display="true">
```

Invalid LaTeX never crashes the page - what it shows instead depends on which rendering engine is configured (see "Math rendering engine" below): KaTeX mode shows a small red "LaTeX error: ..." message; MathJax mode shows its own inline highlighted error indicator, inline within the math itself, naming the specific parse problem (e.g. "Missing close brace").

### Math rendering engine

Set in `build.config.yaml`'s `math.font` key (build-time only - not a runtime/per-page choice):

```yaml
math:
  font: mathjax-newcm   # default - New Computer Modern, pairs well with Inter
  # font: mathjax-stix2 # journal-style serif
  # font: mathjax-fira  # sans-leaning, lighter weight
  # font: null          # falls back to KaTeX instead
```

**MathJax v4 (the default)** auto-scales math to match the surrounding text's ex-height (`matchFontHeight`, CHTML's own default - see `src/shared/mathjax/engine.ts`), so it stays visually proportioned to whatever font-size the caption/context it's sitting in actually uses, with no manual tuning. Its fonts are self-hosted (copied into `dist/mathjax-fonts/<font>/` at build time - see `vite.config.ts`), not pulled from MathJax's own CDN default, for the same "deploy path is unknown at build time" reason KaTeX's fonts are base64-embedded rather than referenced by URL.

**`--met-math-size`** is a global CSS custom property, but **only takes effect in KaTeX mode** (`math.font: null`) - it overrides KaTeX's own hardcoded `.katex { font-size: 1.21em; }` rule. It has no effect under MathJax, whose sizing is automatic via `matchFontHeight` instead:

```css
:root {
  --met-math-size: 1em; /* KaTeX mode only - default: 1.21em, matching KaTeX's own built-in default */
}
```

Set on `:root` for the whole page, or on specific `met-figure`/`met-figure-grid`/`met-math` selectors for a narrower scope - custom properties inherit through Shadow DOM boundaries either way, no `::part()` needed.

---

## Responsive design

Every component measures the space it's actually been given, not the browser
window - important because the same viewport width can mean very different
available room depending on where a component ends up embedded (a full wiki
content column vs. a narrow sidebar). Two different techniques do this,
depending on the situation:

- **`<met-figure-grid>`'s column count** reflows continuously via plain
  flexbox math (an ideal-column-width formula tied to the grid's own
  rendered width), not fixed breakpoints. A `columns="2"` grid stays at 2
  columns down to whatever width still gives each thumbnail a sensible
  minimum size (200px by default), then drops to 1 - smoothly, at whatever
  width that turns out to be for that specific embedding, not a hardcoded
  pixel value.
- **`<met-figure>`'s `side` and `float` modifiers** use real
  [CSS Container Queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries)
  (`@container`) rather than viewport media queries - each component
  establishes a size query context on its own rendered width, so `side`/
  `float` only activate once there's genuinely enough room, regardless of
  how wide the browser window itself is. Supported in all evergreen
  browsers since 2022–2023 (Chrome 105+, Firefox 110+, Safari 16+) - no
  fallback is provided, matching this project's baseline browser
  assumptions elsewhere. (`layout="row"`'s row-height scaling uses a
  plain viewport media query instead - `@container` needs size
  containment on an ancestor, which is fundamentally incompatible with
  `layout="row"`'s own `width: fit-content` shrink-wrap.)

### Narrow figures and captions

A small image (a tiny width prop, or a genuinely small source image) with
a full-sentence caption would otherwise crush that caption into an
unreadable single-word-per-line column, since the caption is a block
child that inherits the figure's own width. Both `<met-figure>` and
`<met-figure-grid>` give the whole figure a sensible minimum reading
width (`caption-min-width` prop, default `320px`/`20rem`, or 70% of that
for individual per-image captions in `layout="row"`) whenever a caption is
actually present - a captionless small image is completely unaffected.
It's `min()`-capped at 100%, so this can never force horizontal overflow
on a narrow embed or mobile viewport; it only ever widens the figure
within room it already has.

What happens to the *image* when the figure widens depends on the layout
mode:
- **Default (cover-crop) mode** - the image already fills its container's
  width regardless of source resolution (that's the pre-existing,
  unrelated behavior of `object-fit: cover`), so it fills the widened
  figure too. Nothing new here.
- **`modifiers="fit"`** (and `layout="row"` per-image captions in
  `<met-figure-grid>`) - the image stays at its own natural size and is
  centered within the widened figure/item, rather than being stretched to
  match the caption's width or left stranded against one edge. This is
  the same "never upscale beyond the image's own resolution" principle
  the lightbox uses (see below) applied to the on-page figure too.

### The lightbox "stage" - how the image and caption share space

The lightbox lays out its content in three rows: a toolbar pinned to the
top edge, the "stage" (image + caption) centered in the space below it,
and an empty row mirroring the toolbar's own height on the opposite side
- purely so the stage centers against the *true* viewport, not just the
space left over after an asymmetric header. Toolbar position never
depends on the current image's size (confirmed via Playwright: the close
button lands at the identical on-screen position for a tiny image and a
huge one), and the stage is vertically centered as one unit (confirmed:
equal space above and below it, not just equal-ish).

**The image's viewing area is a stable stage, not a box that resizes per
image.** Its height is fixed for the whole time the lightbox is open -
computed once from the dialog's own real size - so a wide/short figure
and a narrow/tall one don't produce visibly different total modal sizes
(confirmed: the same viewing-area height across a landscape, a portrait,
and a square test image). The image itself centers within that stage via
the usual "never crop, never upscale" contain behavior, so a short image
simply has some empty backdrop space above and below it, the same way a
real photo/figure viewer's stage works, rather than the modal shrinking
to match.

**The image uses all the room it can get, in both directions.** Its
height is bounded by a *ceiling* that leaves the caption a fixed, modest
share of the dialog (see below) - computed once from the dialog's own
real size, so the image never visibly resizes just because a caption is
toggled open or closed - and its width is independently bounded by the
real available width of the dialog itself, not just whatever its aspect
ratio happens to produce once scaled to fit that height. A wide/short
image grows to use the available width; a tall/narrow one is governed by
height, same as always - whichever axis is actually the tighter
constraint for that specific image wins, the same way `object-fit:
contain` picks the tighter axis against a bounding box. It's also
guaranteed at least a protected floor (`min(320px, 36vh)`) on the small
end.

**A caption only ever collapses once it genuinely runs out of its own
real, measured default space - never before, and never by an arbitrary
line count.** The room reserved for the caption by DEFAULT isn't a flat
constant either: a short caption reserves only what its own real content
needs, freeing the rest to the image; a genuinely long one (several
sentences, or several paragraphs across a multi-panel figure) is capped
at a modest, fixed share of the dialog so it can't shrink the image down
to a sliver by default. Given that real allotment, a caption renders in
FULL, with no toggle at all, as long as it fits - whether that's one
sentence or several - and "Show more" only appears for a caption long
enough to genuinely exceed that default share.

"Show more" then genuinely means more: it's not just a fade being
removed, the caption grows to its own real, full content height,
revealing everything - the image's own size stays completely
independent of this (its ceiling is fixed the moment the lightbox opens,
never recomputed from the caption's toggle state), so it never resizes
or jumps when you expand a caption. If the now-taller caption pushes the
whole figure past the visible viewport, the LIGHTBOX ITSELF scrolls (the
same way it already would for an unusually tall image) rather than the
caption growing an internal scrollbar of its own.

"Show less" (once expanded) is never scrolled out of reach - it sits
just below the caption text, outside the scrollable region, so reading a
long expanded caption never requires scrolling all the way to its end
just to collapse it again.

On a viewport short enough that even a collapsed caption's own small
minimum can't fit without shrinking the image below its own protected
floor (a phone in portrait, a small embedded/iframed context), the
caption is dropped from the lightbox entirely and the image gets the
whole stage - a deliberate fallback for extreme constraints, not a bug.

Every one of these numbers is computed live in JavaScript from the real
rendered layout (the dialog's real height, the image's real current
size, the caption's own real font metrics) rather than trusted from a
CSS formula alone - a pure-CSS version of this collapsed a caption after
only 3-4 lines with visibly empty space still below it on a real
deployed page, for reasons that couldn't be diagnosed from outside that
page's own environment (a different root font-size, a different
viewport context). Measuring the real, live layout instead means it's
correct regardless of any of that.

The caption's own WIDTH is kept matched to the image's actual rendered
width (measured live, via `ResizeObserver` - not stretched to a
separate, independently-capped reading column), so it never reads as
narrower or wider than the figure sitting right above it, whatever the
image's own aspect ratio - with a floor (320px) it's never pushed
narrower than, no matter how narrow the image itself renders, so a
caption never wraps down to one word per line next to a tall, skinny
figure.

A caption long enough to need its own internal scroll (once expanded
past even the generous expanded budget) gets a deliberately styled thin,
translucent scrollbar matching the lightbox's own dark glass look
(`scrollbar-width`/`scrollbar-color` on Firefox, `::-webkit-scrollbar`
rules for Chromium/Safari) rather than the browser's plain default chrome.

The lightbox image itself never renders larger than its own natural
resolution (an ordinary `<img>` with no explicit size already behaves
this way - nothing new needed there), but a genuinely tiny source image
(an icon, a small logo) gets scaled up to a sensible minimum (220px on
its smaller dimension) rather than looking lost in a large dark modal.
Zooming (see below) can still go beyond either of these - both are just
the *starting* size before any zoom.

### Lightbox zoom and pan (`zoomable="true"`)

- **Scroll wheel** zooms in/out, always anchored on the image's own
  center.
- **Click** toggles zoom: at 1x, zooms in to 2x anchored on the exact
  point you clicked; while zoomed, resets back to 1x. A genuine drag
  (moved more than a few pixels between press and release) is never
  mistaken for a click.
- **Drag** pans freely once zoomed, 1:1 with the pointer, clamped so the
  image can never be dragged completely out of view.
- **+/- buttons** in the lightbox do the same zoom in/out for anyone who'd
  rather not use the wheel or click gestures.
- The viewport's own cursor changes to a magnifying-glass "zoom in"
  pointer before you've zoomed - no separate hint overlay is shown. An
  earlier animated "scroll to zoom" pill was removed entirely: real
  feedback was that it was either not noticed at all or sat over part of
  the image as an obstruction, and no tuning of its timing or styling
  fixed both complaints at once.
- A **download button** saves the full-resolution image (`full-src` if
  set, otherwise `src`) via a fetched blob, so it actually downloads
  rather than just opening in a new tab even for cross-origin media
  servers; falls back to opening the image in a new tab if the fetch
  fails (e.g. no CORS headers), so the button never just does nothing.

Both `<met-figure>` and `<met-figure-grid>` default to filling 100% of
their embedding page's available width (`width` prop unset) rather than a
fixed viewport-relative fraction, for the same reason - trust the
container, let the wiki page's own template decide the reading width.

---

## Sane defaults, confirmed

Every one of `modifiers`, `hover-effect`, `load-animation`, `lightbox`, and `zoomable` defaults to doing nothing — no animation, no hover effect, no click behavior, no zoom — unless you explicitly set it. A bare `<met figure src="..." caption="...">` looks and behaves exactly as it did before any of these props existed.

---

## Styling from outside: design tokens and `::part()`

Two supported ways to adjust the visual look from the embedding page's own CSS, beyond the built-in props (`radius`, `shadow`, `accent-color`, etc.):

**CSS custom properties**, two tiers. Global tokens affect every component at once unless a more specific one overrides them; component tokens default to referencing the global ones but stay independently overridable:

```
--met-color-text, --met-color-text-muted, --met-color-surface, --met-color-accent, --met-color-focus
--met-radius-sm, --met-radius-md, --met-radius-lg
--met-duration-instant, --met-duration-fast, --met-duration-normal
--met-easing-standard
```

Set on any ancestor of a component (or globally, e.g. on `:root` or your theme's own top-level selector) — custom properties inherit down through Shadow DOM boundaries same as anywhere else:

```css
met-figure, met-figure-grid {
  --met-color-accent: #a0153e;
}
```

changes the default link/glow/focus-ring color for every figure on the page at once, without touching each one's `accent-color` prop individually.

**`::part()`** exposes a few internal elements as a sanctioned styling hook, for anything the props don't already cover:

```
<met-figure>       part="media" (the clickable/hover area), part="image", part="caption"
<met-figure-grid>  part="items" (the thumbnail list), part="caption" (the shared caption)
```

```css
met-figure::part(image) {
  filter: grayscale(1);
}
```

**Lightbox internals are exposed too, as of the native `<dialog>` migration** (previously not possible - see below):

```
part="lightbox"        the <dialog> itself (the full-viewport modal shell)
part="lightbox-frame"  the "stage" (image + caption) - the toolbar is a separate, unparted element pinned to the dialog's own top edge
part="lightbox-image"  the lightbox's own <img>
part="lightbox-caption" the lightbox's caption, when one is shown
part="lightbox-close"  the close button
```

```css
met-figure::part(lightbox)::backdrop {
  background: rgba(0, 0, 0, 0.8);
}
met-figure::part(lightbox-image) {
  border-radius: 0;
}
```

Until this migration, the lightbox rendered into a portal outside the custom element's own Shadow DOM (to correctly escape `position: fixed` containment issues), and `::part()` could only ever reach elements still inside the shadow tree of the element you're selecting from - portaled content fell outside that regardless of any `part` attribute it carried. The lightbox is now a native `<dialog>` rendered directly inside the shadow root (top-layer promotion handles the same containment problem without a portal - see `shared/Lightbox.tsx`), so it's reachable like everything else.

