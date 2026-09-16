import type { CarouselSlideProps } from "../components/carousel-slide/CarouselSlide";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-carousel-slide>` - the
 * only child `<met-carousel>` accepts (see `carousel.contract.ts`'s own
 * `allowedChildren`). A block leaf, like `<met-figure>` - complete at its
 * own `>`, never opens a container scope: it carries only content data
 * (image, alt, title, caption, an optional call-to-action link), never its
 * own visual composition, layout, transition, or autoplay behavior - all
 * of which stay Carousel's own responsibility (CAROUSEL.md's "declarative
 * and headless" child).
 */
export const carouselSlideContract =
  defineComponentContract<CarouselSlideProps>()({
    name: "carousel-slide",
    tag: "met-carousel-slide",
    dokuwiki: {
      content: "leaf",
      paragraph: "block",
    },
    props: {
      src: {
        attribute: "src",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "image-url",
        description:
          "Image URL - any format the browser supports (PNG, JPEG, SVG, WebP, AVIF, data: URIs, ...).",
      },
      alt: {
        attribute: "alt",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description: "Accessible alt text.",
      },
      title: {
        attribute: "title",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "rich-text",
        description: "Short heading shown over the image.",
      },
      caption: {
        attribute: "caption",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "rich-text",
        description:
          'The slide\'s body text. May contain HTML - see the "Rich captions" docs page.',
      },
      srcset: {
        attribute: "srcset",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "srcset",
        description:
          "Standard HTML `srcset`, for a higher-resolution image on denser displays.",
      },
      sizes: {
        attribute: "sizes",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          "Standard HTML `sizes`. Only meaningful together with a width-descriptor `srcset`.",
      },
      href: {
        attribute: "href",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "navigation-url",
        description:
          "Wraps the slide's call-to-action button around this URL. No button renders without it.",
      },
      actionLabel: {
        attribute: "action-label",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description:
          "The call-to-action button's label. Only meaningful together with `href`.",
      },
      target: {
        attribute: "target",
        kind: "enum",
        values: ["_blank", "_self"],
        default: "_blank",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description: "Where `href` opens.",
      },
    },
  });
