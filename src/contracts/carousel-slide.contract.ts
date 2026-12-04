import type { CarouselSlideProps } from "../components/carousel-slide/CarouselSlide";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-carousel-slide>` - the
 * only child `<met-carousel>` accepts (see `carousel.contract.ts`'s own
 * `allowedChildren`). It carries only content data (image, alt, title,
 * caption, an optional call-to-action link), never its own visual
 * composition, layout, transition, or autoplay behavior - all of which
 * stay Carousel's own responsibility (CAROUSEL.md's "declarative and
 * headless" child).
 *
 * `content: "rich"` / `paragraph: "block"` (not a leaf, unlike
 * `<met-figure>`) - a slide's caption is RICH content (links, inline
 * formatting, math, via the same `sanitizeRichText()`/`RichCaption`
 * pipeline every other rich-text prop in this project already uses), and
 * writing that as nested BODY CONTENT reads as real markup instead of a
 * quoted attribute string:
 *
 *   <met carousel-slide src="..." title="...">
 *     A caption with <strong>real HTML</strong>.
 *   </met>
 *
 * This is the first real use of the `rich` content model - see
 * `syntax/rich.php` for the DokuWiki-side implementation and its own
 * header comment on exactly why it's a single atomic tag+body+`</met>`
 * match (`paragraph: "block"`, matching `syntax/leaf.php`'s own choice
 * for the same underlying mechanism), not a genuine multi-instruction
 * container - confirmed empirically that only this shape reliably avoids
 * DokuWiki auto-wrapping the caption body in a stray `<p>`. A real
 * consequence: unlike a leaf, `<met carousel-slide ...>` now needs its
 * own `</met>` even with no body content at all (e.g.
 * `<met carousel-slide src="..."></met>`) - and a caption's body can
 * never itself contain a nested met-component (see `syntax/rich.php`'s
 * own comment on this limitation, which CarouselSlide never needs -
 * a caption is rich text/HTML only).
 *
 * SECURITY: `syntax/rich.php` never emits a captured body as live page
 * HTML - it compiles it server-side into this SAME `caption` attribute
 * (below), escaped through the exact same `buildSafeAttrString()` path a
 * compact `caption="..."` attribute already goes through, so a wiki
 * author's body can never reach the browser as a real, parseable
 * `<script>`/`<img onerror=...>`/... tag the browser's own HTML parser
 * could act on before this element upgrades or before
 * `sanitizeRichText()`/DOMPurify ever sees it.
 *
 * `caption="..."` (the `caption` prop below) remains fully supported as
 * the compact/legacy alternative - useful for JS/programmatic authoring
 * and short captions. Priority when a slide has both: non-whitespace body
 * content wins, the `caption` attribute is ignored, never concatenated -
 * resolved server-side for DokuWiki-authored markup (`syntax/rich.php`
 * above), and equivalently client-side (with a console warning) for
 * direct custom-element/JS authoring that skips the DokuWiki compiler
 * entirely (see `useCarouselSlides.ts`'s `readDescriptor`). Both forms
 * resolve to the exact same caption HTML string before reaching the
 * rich-caption pipeline - there is only one caption renderer
 * (`Carousel.tsx`'s `CarouselCaption`), regardless of source.
 */
export const carouselSlideContract =
  defineComponentContract<CarouselSlideProps>()({
    name: "carousel-slide",
    tag: "met-carousel-slide",
    dokuwiki: {
      content: "rich",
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
          "Compact/legacy alternative to nested BODY CONTENT (the preferred authoring form for a slide's caption - see this contract's own header comment). May contain HTML. Ignored, with a console warning, when non-whitespace body content is also present.",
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
      imageOptimize: {
        attribute: "image-optimize",
        kind: "enum",
        values: ["auto", "off"],
        default: "auto",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "Server-side responsive image optimization (DokuWiki plugin): `auto` serves AVIF/WebP at several widths with the original as fallback; `off` serves the image exactly as authored.",
      },
      imageFidelity: {
        attribute: "image-fidelity",
        kind: "enum",
        values: ["auto", "high", "lossless"],
        default: "auto",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          "How faithfully the optimized copies preserve the image: `auto` picks by content (photo vs graphic), `high` favours quality, `lossless` never loses information. Only applies where the server optimizes images.",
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
        default: "More Information",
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
        default: "_self",
        configurableDefault: false,
        inheritable: false,
        security: "none",
        description:
          'Where `href` opens. `"_blank"` must be explicit, and always keeps `rel="noopener noreferrer"`.',
      },
    },
  });
