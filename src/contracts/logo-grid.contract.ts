import { defineComponentContract } from "./componentContract";
import { plainTextProp } from "./entityMetadata.shared";
import { enumProp } from "./layout.shared";

export type LogoGridProps = {
  label?: string;
  columns?: "2" | "3" | "4" | "5" | "6";
  gap?: "sm" | "md" | "lg";
  variant?: "plain" | "card" | "muted";
  logoHeight?: "auto" | "sm" | "md" | "lg";
};

/**
 * `<met logo-grid>` - a responsive row of partner, funder or programme
 * logos, each a `<met logo>`. Compiled on the server to a native, labelled
 * list (`<ul role="list" aria-label>` of `<li>`s) - no custom element, no
 * JavaScript. Columns step down with the grid's own width in a narrow
 * column, and below 48em the logos stack in one centred column, in order.
 */
export const logoGridContract = defineComponentContract<LogoGridProps>()({
  name: "logo-grid",
  tag: "met-logo-grid",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    element: "ul",
    allowedChildren: ["logo"],
  },
  props: {
    label: {
      attribute: "label",
      ...plainTextProp(
        'Accessible name of the list (default "Partner and funder logos").',
      ),
      default: "Partner and funder logos",
    },
    columns: enumProp(
      "columns",
      ["2", "3", "4", "5", "6"],
      "3",
      "Columns where there is room. The grid steps down to fewer columns as its own width shrinks, and below 48em stacks the logos in one centred column, in source order.",
    ),
    gap: enumProp(
      "gap",
      ["sm", "md", "lg"],
      "md",
      "Space between logos: `sm` 1rem, `md` 2rem, `lg` 3rem.",
    ),
    variant: enumProp(
      "variant",
      ["plain", "card", "muted"],
      "plain",
      "`plain` logos on the page; `card` each logo on a bordered tile; `muted` grayscale logos that regain their color on hover and focus.",
    ),
    logoHeight: enumProp(
      "logo-height",
      ["auto", "sm", "md", "lg"],
      "auto",
      "Uniform optical height for logos of different proportions (`sm` 3rem, `md` 4.5rem, `lg` 6rem); `auto` keeps each logo's own size.",
    ),
  },
});
