import type { SlideProps } from "../components/slide/Slide";
import { defineComponentContract } from "./componentContract";
import { IMAGE_DELIVERY_PROP_CONTRACT } from "./propGroups";

/**
 * `<met-slide>`: the only child `<met-slider>` accepts. Carries content
 * only (image, text, link); how it is laid out and animated is the
 * slider's decision. A rich element like `carousel-slide`: the caption is
 * written as body text, never as a nested met-component.
 *
 * Unlike the carousel's slide, the server's markup IS the slide - a
 * `<figure>` with the real image and `<figcaption>` - so crawlers, no-JS
 * readers and the first paint all get the final content, and the browser
 * only enhances it in place.
 */
export const slideContract = defineComponentContract<SlideProps>()({
  name: "slide",
  tag: "met-slide",
  dokuwiki: {
    content: "rich",
    paragraph: "block",
  },
  props: {
    id: {
      attribute: "id",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Stable native HTML id: a deep-link target (`#id` opens the slide) and the structured-data identifier of its image.",
    },
    src: {
      attribute: "src",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "image-url",
      description: "Image URL - any format the browser supports.",
    },
    alt: {
      attribute: "alt",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Accessible alt text. Falls back to the title.",
    },
    title: {
      attribute: "title",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description: "Short heading shown with the image.",
    },
    caption: {
      attribute: "caption",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        "Compact alternative to body text. May contain HTML. Ignored when non-whitespace body content is also present.",
    },
    eyebrow: {
      attribute: "eyebrow",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "A small label above the title (used by the editorial and cards variants).",
    },
    badge: {
      attribute: "badge",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: 'A short badge over the image, e.g. "New".',
    },
    thumb: {
      attribute: "thumb",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "image-url",
      description:
        "A small image for the thumbnail strip. Defaults to the slide image.",
    },
    srcset: {
      attribute: "srcset",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "srcset",
      description: "Standard HTML `srcset`.",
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
    ...IMAGE_DELIVERY_PROP_CONTRACT,
    href: {
      attribute: "href",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "navigation-url",
      description:
        "Adds a call-to-action link to this URL. No link renders without it.",
    },
    actionLabel: {
      attribute: "action-label",
      kind: "string",
      default: "More Information",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "The call-to-action label. Only meaningful together with `href`.",
    },
    target: {
      attribute: "target",
      kind: "enum",
      values: ["_blank", "_self"],
      default: "_self",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Where `href` opens. `"_blank"` always keeps `rel="noopener noreferrer"`.',
    },
    license: {
      attribute: "license",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "navigation-url",
      description:
        "URL of the image's licence. Used only in structured data (ImageObject.license).",
    },
    creator: {
      attribute: "creator",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Who made the image. Used only in structured data (ImageObject.creator).",
    },
    credit: {
      attribute: "credit",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Credit line for the image. Used only in structured data (ImageObject.creditText).",
    },
    copyright: {
      attribute: "copyright",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Copyright notice for the image. Used only in structured data (ImageObject.copyrightNotice).",
    },
  },
});
