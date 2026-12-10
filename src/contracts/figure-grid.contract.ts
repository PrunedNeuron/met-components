import type { FigureGridProps } from "../components/figure-grid/FigureGrid";
import { defineComponentContract } from "./componentContract";
import { plainTextProp } from "./entityMetadata.shared";
import { FRAME_PROP_CONTRACT, withoutInheritance } from "./propGroups";
import { schemaIdProps } from "./structuredData.shared";

/**
 * The canonical machine-readable contract for
 * `<met-figure-grid>`/`<wiki-figure-grid>`.
 *
 * `content: "components"` plus `legacyLeafDiscriminators: ["images"]`
 * encodes design.md §7/§17's grammar: a FigureGrid with a top-level
 * `images` attribute is a legacy leaf (the `images`-data-driven path -
 * see FigureGrid.tsx's own `GridItem`); one without it is a container of
 * nested `<met-figure>` children (slotted composition - see
 * `useFigureChildren`, and FigureGrid.tsx's shared-gallery
 * `met-figure-request-open` interception). Both render paths are
 * implemented; a given instance uses whichever its own markup calls for,
 * never both at once.
 */
export const figureGridContract = defineComponentContract<FigureGridProps>()({
  name: "figure-grid",
  tag: "met-figure-grid",
  aliases: ["wiki-figure-grid"],
  dokuwiki: {
    content: "components",
    paragraph: "block",
    legacyLeafDiscriminators: ["images"],
    // "figure-grid" is included alongside "figure" so that FigureGrid's
    // own intentional self-nesting feature is an honest manifest fact,
    // not a universal PHP-side same-name bypass (removed from
    // isChildAllowed() in inc/component.php - see that function's own
    // comment) that would also have wrongly legalized every OTHER
    // components-kind component nesting inside itself.
    allowedChildren: ["figure", "figure-grid"],
  },
  props: {
    ...schemaIdProps("the grid's images, as an `ImageGallery`"),
    description: {
      attribute: "description",
      ...plainTextProp(
        "Description of the gallery for structured data (`ImageGallery.description`). Defaults to `caption`. Not displayed.",
      ),
    },
    id: {
      attribute: "id",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Stable native HTML id: a link target (`#id`) for the whole gallery.",
    },
    images: {
      attribute: "images",
      kind: "json",
      configurableDefault: false,
      inheritable: false,
      security: "structured",
      description: "The images to display, in order (legacy/data API).",
    },
    figureDefaults: {
      attribute: "figure-defaults",
      kind: "json",
      configurableDefault: false,
      inheritable: false,
      security: "structured",
      description:
        "Collection-level defaults applied to nested <met-figure> children for any Figure prop they don't already set explicitly - only Figure props marked inheritable participate. Precedence: Figure built-in < runtime Figure default < this < the child's own explicit value.",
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
      // "numberOrAuto", not plain "number" - the one value this
      // attribute accepts that isn't a count, the literal `"auto"`,
      // needs a coercion kind that doesn't force-parse it to
      // NaN/undefined before FigureGrid.tsx ever sees it (plain
      // "number"'s coercion drops anything Number.parseFloat can't
      // parse) - see PropCoercion's own comment.
      kind: "numberOrAuto",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Number of columns in the default "grid" layout - a preferred maximum, not a fixed count (see minItemWidth). `"auto"` drops the column-count formula entirely: every column is exactly minItemWidth wide, and however many fit is however many render.',
    },
    minItemWidth: {
      attribute: "min-item-width",
      kind: "number",
      default: 200,
      min: 1,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'The floor "grid" layout\'s column width never shrinks below (px) before wrapping to fewer columns instead - also the fixed column width when columns="auto".',
    },
    gap: {
      attribute: "gap",
      kind: "string",
      presets: ["none", "xs", "sm", "md", "lg", "xl", "2xl"],
      jsxType:
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
        '"none" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | `${number}` | number | string',
      configurableDefault: true,
      inheritable: false,
      security: "plain-text",
      description:
        'Space between images, in every layout (grid, row, justified, masonry, strip). Presets `none`, `xs` (0.25rem), `sm` (0.4rem), `md` (0.65rem, the default), `lg` (1rem), `xl` (1.5rem), `2xl` (2.25rem); or an exact value - a bare number is pixels (`"12"`), or any CSS length (`"1rem"`, `"2%"`, `"clamp(4px, 1cqi, 16px)"`). Invalid values are ignored.',
    },
    layout: {
      attribute: "layout",
      kind: "enum",
      values: ["grid", "row", "justified", "masonry", "strip"],
      // `column` is how many pages describe a column grid.
      aliases: { column: "grid" },
      default: "grid",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        '"grid": fixed column count. "row": a single balanced row of complete figures - each image keeps its own real aspect ratio, each caption is constrained to its own image\'s width, and every item\'s total rendered height (image + caption) is solved to match, so figures align at both edges; never wraps by accident, and falls back to a one-column stack at a genuinely narrow container width. "justified": a real justified-gallery algorithm packs images (equal height per row) into as many full-width rows as needed. "masonry": balanced columns (up to `columns`, each at least `min-item-width`) where every image keeps its own height - no cropping, no ragged row gaps. "strip": one horizontal, swipeable row that snaps to each image - compact on a phone, keyboard-scrollable.',
    },
    responsive: {
      attribute: "responsive",
      kind: "enum",
      values: ["scroll", "stack"],
      default: "scroll",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'What the grid does when its own width is below `scroll-below`: `"scroll"` (default) becomes a horizontal, snap-scrolling gallery - each image shown large with the next one peeking in, swipeable on touch, scrollable with the keyboard - instead of shrinking panels or stacking them; `"stack"` stacks them in one column. Applies to the grid, row, masonry and strip layouts; `layout="justified"` keeps packing its rows.',
    },
    scrollBelow: {
      attribute: "scroll-below",
      kind: "enum",
      values: ["sm", "md", "lg"],
      default: "sm",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "The grid's own width below which `responsive` applies: `sm` 30rem (phones, default), `md` 40rem, `lg` 48rem. Measured on the grid, so a grid in a narrow column adapts on a wide screen too.",
    },
    targetRowHeight: {
      attribute: "target-row-height",
      attributeAliases: ["row-height"],
      kind: "number",
      min: 0,
      default: 220,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'The justified-gallery row-packing algorithm\'s target row height, in px. Only meaningful when `layout="justified"` - `layout="row"` has no equivalent fixed/target height; it solves each item\'s own total rendered height to match the others instead.',
    },
    ...withoutInheritance(FRAME_PROP_CONTRACT),
    // On by default, matching <met-figure>: a grid is a shared gallery.
    // Context-dependent like Figure's: a legacy `images[]` entry with its
    // own `href` keeps its link unless the grid sets `lightbox` itself.
    lightbox: {
      ...withoutInheritance(FRAME_PROP_CONTRACT).lightbox,
      default: true,
      contextDependent: true,
    },
    zoomable: {
      ...withoutInheritance(FRAME_PROP_CONTRACT).zoomable,
      default: true,
    },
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
    {
      name: "lightbox",
      description:
        "The shared gallery lightbox's own `<dialog>` element, present only while it's open (see `shared/Lightbox.tsx`).",
    },
    {
      name: "lightbox-frame",
      description: "The lightbox's image+caption `<figure>` wrapper.",
    },
    {
      name: "lightbox-image",
      description: "The full-resolution `<img>` shown inside the lightbox.",
    },
    {
      name: "lightbox-caption",
      description: "The lightbox's own `<figcaption>`, when shown.",
    },
    {
      name: "lightbox-close",
      description: "The lightbox's close button.",
    },
  ],
});
