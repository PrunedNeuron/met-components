import { defineComponentContract } from "./componentContract";
import { imageUrlProp, plainTextProp } from "./entityMetadata.shared";
import { enumProp } from "./layout.shared";
import { IMAGE_DELIVERY_PROP_CONTRACT } from "./propGroups";

export type LogoProps = {
  src?: string;
  alt?: string;
  href?: string;
  width?: number;
  loading?: "eager" | "lazy";
};

/**
 * `<met logo>` - one logo in a `<met logo-grid>`: an `<li>` holding an
 * `<img>`, linked when it has an `href`. Rendered on the server with the
 * image's real `width`/`height` (no layout shift), a responsive
 * `<picture>` (AVIF/WebP at several widths) for this wiki's own raster
 * media and `decoding="async"` - no custom
 * element, no JavaScript, no lightbox.
 */
export const logoContract = defineComponentContract<LogoProps>()({
  name: "logo",
  tag: "met-logo",
  dokuwiki: {
    content: "leaf",
    paragraph: "block",
    element: "li",
    partOf: "logo-grid",
    allowedParents: ["logo-grid"],
  },
  props: {
    src: {
      attribute: "src",
      ...imageUrlProp(
        "The logo image: a URL or a DokuWiki media ID (`add:dfg_logo.png`).",
      ),
    },
    alt: {
      attribute: "alt",
      ...plainTextProp(
        "The organization's name, read in place of the image (required for a meaningful logo).",
      ),
    },
    href: {
      attribute: "href",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "navigation-url",
      description: "Links the logo to the organization's website.",
    },
    width: {
      attribute: "width",
      kind: "number",
      min: 1,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Display width in px (the logo never exceeds its grid cell). Defaults to the image's own width.",
    },
    loading: enumProp(
      "loading",
      ["eager", "lazy"],
      "eager",
      "`eager` (default - logo grids usually sit above the fold) or `lazy` for a long grid further down the page.",
    ),
    ...IMAGE_DELIVERY_PROP_CONTRACT,
  },
});
