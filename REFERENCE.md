# wiki-components — complete reference

Everything below is copied directly from the current source files, not from memory. If this document and the code ever disagree, the code wins — but as of this writing they match.

---

## How to actually test this yourself

```bash
cd wiki-components
pnpm install        # first time only
pnpm dev             # starts a local dev server
```

Open **http://localhost:5173** in your browser. That page (`index.html`) already contains a live example of every feature described below — scroll through it, hover over things, click things, resize your browser window. Edit `index.html` directly to try your own combinations; the page hot-reloads on save, no rebuild needed.

When you're happy with something, copy the exact `<wiki-figure ...>` block you tested and translate it into wiki syntax:

```
<wc figure src="..." title="..." caption="..." modifiers="card" hover-effect="lift">
```

(`<wc ...>` is the DokuWiki shorthand — same attributes, no closing tag needed.)

To deploy for real: `pnpm run build`, then copy `dokuwiki-plugin/wikicomponents/` to your DokuWiki server's `lib/plugins/wikicomponents/`.

**One rule that applies to every attribute below:** any prop name with more than one word is written in kebab-case in actual HTML/wiki markup — `captionAlign` (the underlying prop) is written `caption-align` (the attribute you type). Single-word props (`radius`, `shadow`, `columns`) don't change.

---

## `<wiki-figure>` — every prop

```
src              string, required     — image URL (any format the browser supports: PNG, JPEG, SVG, WebP, GIF, AVIF, data: URIs, ...)
alt              string                — accessible alt text; falls back to caption, then title, if omitted
title            string                — short label, e.g. "Figure 1"
caption          string                — the description; may contain HTML (see "Rich captions" below)
width            number                — max width in px
ratio            string                — aspect-ratio, e.g. "16/9", "4/3"
href             string                — wraps the image in a link (ignored if click-action="lightbox" is also set)
full-src         string                — separate, higher-resolution image shown ONLY in the lightbox (click-action="lightbox"); the on-page thumbnail keeps using src. Falls back to src when omitted.

caption-align    "left" | "center" | "right"
caption-style    "default" | "minimal" | "badge" | "quote" | "eyebrow" | "underline" | "serif" | "boxed"

modifiers        space-separated, combine any number:
                 natural, fit, outline, overlay, reveal, card, frame, quiet,
                 float-left, float-right, caption-top, side, full-bleed
                 (center-text also works, kept for backward compatibility — prefer caption-align="center")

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
click-action     "none" | "lightbox"   — click to open a full-size dismissable overlay
zoom-pan         boolean, default false   — mousewheel zoom + drag-to-pan inside the lightbox. Only meaningful together with click-action="lightbox". Resets to 1x whenever the lightbox closes. Write zoom-pan="true" explicitly - a bare zoom-pan (no value) does not activate it.
max-zoom         number, default 4        — only applies when zoom-pan is true
```

### Modifier reference — what each one actually does

| Modifier | Effect |
|---|---|
| `natural` | Image keeps its natural aspect ratio instead of the default 16/9 crop |
| `fit` | Box shrinks to the image's own size instead of stretching full-width |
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
<wc figure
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

## `<wiki-figure-grid>` — every prop

Same design as `<wiki-figure>`, with these differences:

```
images           JSON array, required — [{"src":"a.jpg","alt":"Dendrite 1"},{"src":"b.jpg","alt":"Dendrite 2"}]
                 each entry also accepts optional per-image overrides: "fullSrc" (higher-res image for the lightbox), "width"/"height" (px, forces that image's rendered size regardless of layout), and "title"/"caption"/"captionAlign"/"captionStyle" (a caption under that one image, independent of the grid's shared caption below - defaults to captionStyle "default" regardless of the grid-level captionStyle)
width            number (px)          — caps the whole grid's rendered width, matching Figure's own width prop exactly. Defaults to filling 100% of the embedding page's available width, not a fixed viewport-relative fraction - see "Responsive design" below for why.
columns          number, default 6    — max columns at full width; reflows continuously as the grid narrows (see "Responsive design" below), not at fixed breakpoints. Only applies in layout="grid" (the default).
layout           "grid" | "row", default "grid"   — "grid" is the existing column-count behavior, unchanged. "row" scales every image in a row to one shared height (row-height below), with width following each image's own aspect ratio - a simple flex-row pattern, not a full justified-gallery algorithm.
row-height       number (px), default 220   — only applies in layout="row"
modifiers        outline, card, frame, caption-top   (no natural/fit/overlay/side — those are per-image concepts)
hover-effect     zoom   (only one exists for grid thumbnails today)
click-action     "none" | "lightbox"  — opens a navigable gallery (arrow keys, wraparound, counter), not just a single image
zoom-pan         boolean, default false   — mousewheel zoom + drag-to-pan inside the gallery lightbox. Resets to 1x on every navigation (prev/next/close), so the next photo never opens already zoomed in. Write zoom-pan="true" explicitly - a bare zoom-pan (no value) does not activate it.
max-zoom         number, default 4        — only applies when zoom-pan is true
```

Everything else — `title`, `caption`, `caption-align`, `caption-style`, `radius`, `shadow`, `accent-color`, `background`, `border-width`, `border-color`, `border-opacity`, `hover-intensity`, `hover-duration`, `load-animation` — works identically to `<wiki-figure>` and applies to the shared caption / whole grid.

**Note:** `frame` on a grid wraps the *whole grid* as one framed unit (not each thumbnail individually — that's what `card` does instead).

### Example

```
<wc figure-grid
  images='[{"src":"...d1.png","alt":"Dendrite 1"},{"src":"...d2.png","alt":"Dendrite 2"},{"src":"...d3.png","alt":"Dendrite 3"}]'
  title="Figure 1"
  caption="Simulated dendrites and plates."
  caption-align="center"
  columns="3"
  modifiers="outline"
  click-action="lightbox"
  load-animation="fade-up">
```

### Row layout with per-image captions and overrides

```
<wc figure-grid
  images='[
    {"src":"...wide.jpg","alt":"Wide shot","caption":"The full array"},
    {"src":"...tall.jpg","alt":"Tall shot","fullSrc":"...tall-fullres.jpg"},
    {"src":"...logo.png","alt":"Logo","width":80,"height":80}
  ]'
  layout="row"
  row-height="200"
  click-action="lightbox">
```

### Lightbox with mousewheel zoom + drag-to-pan

```
<wc figure
  src="...micrograph.jpg"
  full-src="...micrograph-fullres.jpg"
  caption="High-resolution scan - scroll to zoom, drag to pan."
  click-action="lightbox"
  zoom-pan="true"
  max-zoom="6">
```

**Note:** unlike native HTML boolean attributes, `zoom-pan` needs an explicit `="true"` — a bare `zoom-pan` (no value) does not activate it.

---

## Rich captions — links, icons, and math together

`caption` and `title` accept real HTML, sanitized through DOMPurify (links, bold/italic, inline `<svg>`/`<img>` icons — nothing that can execute script or navigate via an unsafe scheme):

```
<wc figure src="..." caption='See <a href="https://example.com">this station</a> for details.'>
```

A bare URL is auto-linkified even with no HTML written at all:

```
<wc figure src="..." caption="Dataset: https://example.com/data.csv">
```

LaTeX math renders automatically anywhere in `title` or `caption` — `$...$`, `$$...$$`, `\(...\)`, `\[...\]`:

```
<wc figure src="..." caption="Radiative flux follows $F = \sigma T^4$.">
```

All three — links, icons, math — work together in the same caption, and continue working inside the lightbox.

### Line breaks and multi-paragraph captions

Use `<br>` for a line break, and `<br><br>` (or two in a row) for a paragraph gap - both are allowed tags:

```
<wc figure src="..." caption="First paragraph.<br><br>Second paragraph.">
```

You can spread a long caption across multiple lines in the wiki source for
readability - that's purely cosmetic in the source and has no effect on
the rendered output (plain newlines in the source collapse to normal
spaces when rendered, same as HTML always does - only `<br>` produces a
visible break):

```
<wc figure src="..."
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
pick up the fix; `dokuwiki-plugin/wikicomponents/test-syntax.php` is a
standalone regression test for it if you ever touch that file again.

---

## `<wiki-math>` — standalone equations

```
tex        string, required   — raw LaTeX, e.g. "F = \sigma T^4"
display    boolean            — true renders as a centered block equation; omit for inline
```

```
<wc math tex="\frac{\partial T}{\partial t} = -\nabla \cdot (\mathbf{v} T) + Q" display="true">
```

Invalid LaTeX shows a small red inline error message instead of crashing the page.

---

## `<wiki-carousel>` — image slideshow

```
slides     JSON array, required — [{"src":"a.jpg","caption":"Slide one"},{"src":"b.jpg","caption":"Slide two"}]
```

```
<wc carousel slides='[{"src":"a.jpg","caption":"Slide one"},{"src":"b.jpg","caption":"Slide two"}]'>
```

---

## Responsive design

Every component measures the space it's actually been given, not the browser
window - important because the same viewport width can mean very different
available room depending on where a component ends up embedded (a full wiki
content column vs. a narrow sidebar). Two different techniques do this,
depending on the situation:

- **`<wiki-figure-grid>`'s column count** reflows continuously via plain
  flexbox math (an ideal-column-width formula tied to the grid's own
  rendered width), not fixed breakpoints. A `columns="2"` grid stays at 2
  columns down to whatever width still gives each thumbnail a sensible
  minimum size (200px by default), then drops to 1 - smoothly, at whatever
  width that turns out to be for that specific embedding, not a hardcoded
  pixel value.
- **`<wiki-figure>`'s `side` and `float` modifiers**, and **`<wiki-figure-grid>`'s
  `layout="row"` row-height**, use real
  [CSS Container Queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries)
  (`@container`) rather than viewport media queries - each component
  establishes a size query context on its own rendered width, so `side`/
  `float` only activate once there's genuinely enough room, regardless of
  how wide the browser window itself is. Supported in all evergreen
  browsers since 2022–2023 (Chrome 105+, Firefox 110+, Safari 16+) - no
  fallback is provided, matching this project's baseline browser
  assumptions elsewhere.

Both `<wiki-figure>` and `<wiki-figure-grid>` default to filling 100% of
their embedding page's available width (`width` prop unset) rather than a
fixed viewport-relative fraction, for the same reason - trust the
container, let the wiki page's own template decide the reading width.

---

## Sane defaults, confirmed

Every one of `modifiers`, `hover-effect`, `load-animation`, `click-action`, and `zoom-pan` defaults to doing nothing — no animation, no hover effect, no click behavior, no zoom — unless you explicitly set it. A bare `<wc figure src="..." caption="...">` looks and behaves exactly as it did before any of these props existed.
