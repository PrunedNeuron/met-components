import type { CarouselProps } from "../components/carousel/Carousel";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-carousel>` - a drop-in
 * replacement for the plain-HTML/Swiper-CDN carousel this project's wiki
 * pages used to embed by hand (see docs/ARCHITECTURE.md §3). A brand-new
 * component - no legacy `wiki-*` alias, since there is no already-
 * published markup using an old tag name to stay compatible with.
 *
 * `content: "components"` + `allowedChildren: ["carousel-slide"]`: a
 * Carousel is a container of nested `<met-carousel-slide>` children
 * (`carousel-slide.contract.ts`), tracked via `shared/useCarouselSlides.ts`
 * - the same slotted-composition grammar FigureGrid/Figure already use,
 * minus a legacy leaf/data form (there is no old `slides=[...]` JSON API
 * to stay compatible with either).
 *
 * Deliberately small: only `label`/`autoplay`/`autoplayDelay`/
 * `initialSlide` are exposed. Everything else about how a Carousel looks
 * or behaves - navigation, pagination, transition effect/speed, image
 * loading strategy, caption layout - is Carousel's own fixed design, not
 * something wiki markup can override per instance (CAROUSEL.md's "don't
 * expose every Swiper option as component API").
 */
export const carouselContract = defineComponentContract<CarouselProps>()({
  name: "carousel",
  tag: "met-carousel",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["carousel-slide"],
  },
  props: {
    label: {
      attribute: "label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Accessible name for the carousel region, e.g. "PROM highlights". Falls back to a generic label when omitted.',
    },
    autoplay: {
      attribute: "autoplay",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Automatically advances slides. Always pauses on hover/focus, and never runs at all under `prefers-reduced-motion: reduce` or while the carousel is off-screen/the page tab is hidden.",
    },
    autoplayDelay: {
      attribute: "autoplay-delay",
      kind: "number",
      default: 20_000,
      min: 1000,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Milliseconds each slide stays on screen before autoplay advances to the next one. Only meaningful together with `autoplay`.",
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
  },
  events: [
    {
      name: "met-carousel-navigate",
      description:
        "Fired whenever the active slide changes, by any means (autoplay, arrows, pagination, swipe, keyboard).",
      detail: "{ index: number }",
    },
  ],
  cssParts: [
    {
      name: "viewport",
      description:
        "The carousel's own clipped frame - image, scrim, and caption all render inside it.",
    },
  ],
});
