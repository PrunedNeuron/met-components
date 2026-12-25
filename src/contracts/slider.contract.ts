import type { SliderProps } from "../components/slider/Slider";
import { defineComponentContract } from "./componentContract";
import { plainTextProp } from "./entityMetadata.shared";
import { schemaIdProps } from "./structuredData.shared";

/**
 * `<met-slider>`: a native, dependency-free slider that enhances
 * its server-rendered light DOM in place. One engine, several variants
 * (presets of the same props), a stack of `<met-slide>` children.
 *
 * Defaults are deliberately not fixed here for props whose right value
 * depends on the variant (`caption`, `pagination`, `arrows`, `ratio`,
 * `perView`, `align`, `transition`): the variant supplies them, and an
 * explicit attribute always wins. Only the values that are the same for
 * every variant are literal defaults.
 */
export const sliderContract = defineComponentContract<SliderProps>()({
  name: "slider",
  tag: "met-slider",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["slide"],
  },
  props: {
    ...schemaIdProps("the slides' images, as an `ImageGallery`"),
    id: {
      attribute: "id",
      ...plainTextProp(
        "Stable identifier: the gallery's fragment link and JSON-LD node.",
      ),
    },
    description: {
      attribute: "description",
      ...plainTextProp(
        "Description of the gallery for structured data (`ImageGallery.description`). Not displayed.",
      ),
    },
    variant: {
      attribute: "variant",
      kind: "enum",
      values: ["classic", "hero", "gallery", "cards", "thumbs", "editorial"],
      default: "classic",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Visual preset: `classic` (framed images with captions and dots), `hero` (a large opener: editorial type on the image, a progress bar), `gallery` (photographs first: the whole picture on a dark stage, a counter), `cards` (several items at once, each a linked card), `thumbs` (a stage and a filmstrip to jump to any picture), `editorial` (the picture beside a typographic panel). Each has its own design for phones. An unknown value renders as `classic`.",
    },
    mobileVariant: {
      attribute: "mobile-variant",
      kind: "enum",
      values: ["classic", "hero", "gallery", "cards", "thumbs", "editorial"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'The preset used while the slider itself is narrower than 640px - on phones, and in narrow columns on any screen - e.g. `variant="classic" mobile-variant="cards"`. Defaults to `variant`. Variant-dependent defaults (pagination, looping) follow whichever preset is showing.',
    },
    label: {
      attribute: "label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Accessible name for the slider region, e.g. "PROM highlights". Falls back to a generic label when omitted.',
    },
    autoplay: {
      attribute: "autoplay",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Advances slides automatically. Pauses on hover and touch, stops for good once focus enters or the reader pauses, and never runs under `prefers-reduced-motion: reduce`, off-screen or in a hidden tab.",
    },
    autoplayDelay: {
      attribute: "autoplay-delay",
      kind: "number",
      default: 20_000,
      min: 1000,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Milliseconds each slide stays before autoplay advances. Only meaningful together with `autoplay`.",
    },
    initialSlide: {
      attribute: "initial-slide",
      kind: "number",
      default: 0,
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "The zero-based index of the slide shown first.",
    },
    loop: {
      attribute: "loop",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Wraps from the last slide to the first (and back) instead of stopping; slides are never cloned. `classic` and `hero` loop by default, so write `loop=false` to stop at the ends; every other variant stops unless this is set.",
    },
    transition: {
      attribute: "transition",
      kind: "enum",
      values: ["auto", "slide", "fade"],
      default: "auto",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "`fade` cross-fades stacked slides, `slide` scrolls them natively. `auto` fades the classic variant on wide, mouse-driven layouts and scrolls everywhere else.",
    },
    duration: {
      attribute: "duration",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Fade length in milliseconds (default 700). Ignored under reduced motion.",
    },
    easing: {
      attribute: "easing",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "CSS timing function of the fade, e.g. `ease` or `cubic-bezier(0.16, 1, 0.3, 1)`.",
    },
    direction: {
      attribute: "direction",
      kind: "enum",
      values: ["auto", "ltr", "rtl"],
      default: "auto",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Reading direction override for slide order and swipe direction. `auto` follows the page.",
    },
    align: {
      attribute: "align",
      kind: "enum",
      values: ["start", "center"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Where the active slide rests. `center` lets neighbouring slides peek on both sides.",
    },
    gap: {
      attribute: "gap",
      kind: "string",
      presets: ["0", "8px", "16px", "24px"],
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Space between slides, as a CSS length.",
    },
    perView: {
      attribute: "per-view",
      kind: "number",
      min: 1,
      max: 6,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Slides visible at once on a container 960px or wider; from 640px at most two, below that one. `cards` defaults to two, then three.",
    },
    ratio: {
      attribute: "ratio",
      kind: "string",
      presets: ["16/9", "3/2", "4/3", "1/1", "21/9", "auto"],
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Image aspect ratio, e.g. `16/9`. `auto` follows the first image's own ratio (kept between 4:5 and 21:9).",
    },
    fit: {
      attribute: "fit",
      kind: "enum",
      values: ["cover", "contain"],
      default: "cover",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "`cover` fills the frame and crops; `contain` shows the whole image.",
    },
    position: {
      attribute: "position",
      kind: "string",
      presets: ["center", "top", "bottom", "left", "right"],
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "CSS `object-position` of the images, e.g. `50% 20%`.",
    },
    height: {
      attribute: "height",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Maximum image height as a CSS length. The frame never grows past it.",
    },
    radius: {
      attribute: "radius",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Corner rounding of the variant's surface, in px: the frame (classic, hero, editorial), each card (cards, and the cards on phones) or the picture (gallery, thumbs). Each variant has its own default.",
    },
    shadow: {
      attribute: "shadow",
      kind: "enum",
      values: ["none", "soft", "medium", "strong"],
      aliases: { subtle: "soft" },
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Drop-shadow strength of the same surface. Without it, each variant keeps its own shadow.",
    },
    border: {
      attribute: "border",
      kind: "enum",
      values: ["none", "subtle", "strong"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Outline of the same surface, drawn inside it so the layout does not move. `none` also removes the hairline the cards have by default.",
    },
    borderColor: {
      attribute: "border-color",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Any CSS color for that outline. On its own it draws a `subtle` one.",
    },
    accentColor: {
      attribute: "accent-color",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Any CSS color for what the variant draws in its accent: the current dot, the eyebrow, and the call-to-action button or link.",
    },
    caption: {
      attribute: "caption",
      kind: "enum",
      values: ["auto", "overlay", "below", "none"],
      default: "auto",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Where captions sit. `auto` overlays on wide layouts and stacks under the image on narrow ones. `none` hides them visually (they stay in the page text).",
    },
    arrows: {
      attribute: "arrows",
      kind: "boolean",
      default: true,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Previous/next buttons. Write `arrows=false` to remove them.",
    },
    pagination: {
      attribute: "pagination",
      kind: "enum",
      values: ["dots", "progress", "counter", "thumbs", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "The position indicator. Each variant has its own default (`classic`: dots, `hero`: progress, `gallery`: counter, `thumbs`: thumbs).",
    },
    wheel: {
      attribute: "wheel",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Horizontal wheel or trackpad gestures move the fade layout. Vertical scrolling is never captured, and the scrolling layouts always respond natively.",
    },
    keyboard: {
      attribute: "keyboard",
      kind: "boolean",
      default: true,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Left/right arrows, Home and End move the slider while focus is inside it.",
    },
    headingLevel: {
      attribute: "heading-level",
      kind: "number",
      default: 3,
      min: 2,
      max: 6,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Heading level of the slide titles, so they fit the page's outline.",
    },
    prevLabel: {
      attribute: "prev-label",
      kind: "string",
      default: "Previous slide",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Accessible name of the previous button.",
    },
    nextLabel: {
      attribute: "next-label",
      kind: "string",
      default: "Next slide",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Accessible name of the next button.",
    },
    playLabel: {
      attribute: "play-label",
      kind: "string",
      default: "Start automatic slide show",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Accessible name of the play button.",
    },
    pauseLabel: {
      attribute: "pause-label",
      kind: "string",
      default: "Pause automatic slide show",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Accessible name of the pause button.",
    },
    slideLabel: {
      attribute: "slide-label",
      kind: "string",
      default: "Go to slide",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Prefix of each pagination button's name (`Go to slide 3`).",
    },
  },
  events: [
    {
      name: "met-slider-change",
      description:
        "Fired whenever the active slide changes, by any means (autoplay, buttons, pagination, swipe, keyboard, the API).",
      detail:
        '{ index: number, previous: number, reason: "user" | "autoplay" | "api" | "resize" }',
    },
    {
      name: "met-slider-play",
      description: "Autoplay started or resumed.",
    },
    {
      name: "met-slider-pause",
      description: "Autoplay paused (by the reader, or for good on focus).",
    },
  ],
  cssParts: [
    { name: "viewport", description: "The frame the slides live in." },
    { name: "slide", description: "Each slide." },
    { name: "caption", description: "Each slide's caption." },
    { name: "nav", description: "The previous/next buttons." },
    { name: "pagination", description: "The position indicator." },
  ],
  cssProperties: [
    {
      name: "--met-slider-max-width",
      description: "Widest the slider grows.",
      default: "1200px",
    },
    {
      name: "--met-slider-radius",
      description: "Corner radius of the frame.",
      default: "8px",
    },
    {
      name: "--met-slider-accent",
      description: "Colour of the call-to-action and active indicator.",
      default: "#2563eb",
    },
    {
      name: "--met-slider-cap-radius",
      description: "Corner radius of the caption.",
      default: "12px",
    },
    {
      name: "--met-slider-glass-blur",
      description: "Backdrop blur of the overlay caption.",
      default: "2px",
    },
    {
      name: "--met-slider-nav-size",
      description: "Size of the previous/next buttons.",
      default: "clamp(44px, 8cqw, 48px)",
    },
    {
      name: "--met-slider-font",
      description: "Font family of captions.",
      default: "Inter, system-ui, sans-serif",
    },
  ],
});
