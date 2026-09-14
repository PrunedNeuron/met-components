import type { FigureGridProps } from "../components/figure-grid/FigureGrid";
import { defineComponentContract } from "./componentContract";
import { FRAME_PROP_CONTRACT, withoutInheritance } from "./propGroups";

/**
 * The canonical machine-readable contract for
 * `<met-figure-grid>`/`<wiki-figure-grid>`.
 *
 * Describes the *current*, `images`-data-driven implementation.
 * `content: "components"` plus `legacyLeafDiscriminators: ["images"]`
 * already encodes the target grammar from design.md §7/§17 (a
 * FigureGrid with a top-level `images` attribute is a legacy leaf; one
 * without it is a container of nested `<met figure>` children) so the
 * DokuWiki manifest generator and parser built in a later phase can
 * consume this contract unchanged - nested-child composition itself
 * (slotted `<met-figure>` children, `useFigureChildren`, shared gallery
 * interception) is not implemented yet.
 */
export const figureGridContract = defineComponentContract<FigureGridProps>()({
  name: "figure-grid",
  tag: "met-figure-grid",
  aliases: ["wiki-figure-grid"],
  dokuwiki: {
    content: "components",
    paragraph: "block",
    legacyLeafDiscriminators: ["images"],
    allowedChildren: ["figure"],
  },
  props: {
    images: {
      attribute: "images",
      kind: "json",
      configurableDefault: false,
      inheritable: false,
      security: "structured",
      description: "The images to display, in order (legacy/data API).",
    },
    title: {
      attribute: "title",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description: "Shared title shown for the whole grid.",
    },
    caption: {
      attribute: "caption",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description: "Shared caption shown for the whole grid.",
    },
    width: {
      attribute: "width",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Max width in px.",
    },
    columns: {
      attribute: "columns",
      kind: "number",
      min: 1,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description: 'Number of columns in the default "grid" layout.',
    },
    layout: {
      attribute: "layout",
      kind: "enum",
      values: ["grid", "row"],
      default: "grid",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        '"grid": fixed column count. "row": every image in a row shares one common height.',
    },
    rowHeight: {
      attribute: "row-height",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Shared row height in px. Only meaningful when `layout="row"`.',
    },
    ...withoutInheritance(FRAME_PROP_CONTRACT),
  },
  events: [
    {
      name: "met-figure-grid-open",
      description: "Fired when the shared gallery lightbox opens.",
      detail: "{ index: number }",
    },
    {
      name: "met-figure-grid-close",
      description: "Fired when the shared gallery lightbox closes.",
      detail: "{ index: number }",
    },
    {
      name: "met-figure-grid-navigate",
      description:
        "Fired when the shared gallery lightbox navigates to a different image.",
      detail: "{ index: number }",
    },
  ],
  cssParts: [
    { name: "items", description: "The item list container." },
    { name: "caption", description: "The shared collection caption." },
  ],
});
