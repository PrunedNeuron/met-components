import { defineComponentContract } from "./componentContract";
import { plainTextProp } from "./entityMetadata.shared";
import { enumProp, MEASURES, type Measure } from "./layout.shared";

export type HeroProps = {
  /** The page's visible title, rendered as its single `<h1>`. */
  title?: string;
  /** A second title line inside the same `<h1>` (block-level, smaller). */
  subtitle?: string;
  /** A short label above the title (programme, acronym, category). */
  eyebrow?: string;
  /** An introductory paragraph below the title. */
  summary?: string;
  align?: "center" | "start";
  width?: Measure;
  titleSize?: "md" | "lg";
  tone?: "primary" | "neutral";
};

/**
 * `<met hero>` - the page's introductory banner: an optional eyebrow, the
 * page's single `<h1>` (title plus optional subtitle line), an optional
 * summary and any flow content (typically a `<met logo-grid>`).
 *
 * Compiled on the server to a native `<header class="met-hero">` (it sits
 * inside the page content, so it is not a page-wide `banner` landmark) -
 * no custom element, no JavaScript. Its title also becomes the page's
 * metadata title and its summary the meta description, when the page sets
 * neither itself.
 */
export const heroContract = defineComponentContract<HeroProps>()({
  name: "hero",
  tag: "met-hero",
  dokuwiki: { content: "flow", paragraph: "stack", element: "header" },
  props: {
    title: {
      attribute: "title",
      ...plainTextProp(
        "The visible page title, rendered as the page's single `<h1>`. Without it the page's metadata title (then the wiki title) is used.",
      ),
    },
    subtitle: {
      attribute: "subtitle",
      ...plainTextProp(
        "A second line of the same heading (a block `<span>` inside the `<h1>`), for a long programme title such as `Fusion of Radar Polarimetry and …`.",
      ),
    },
    eyebrow: {
      attribute: "eyebrow",
      ...plainTextProp(
        "A short label shown above the title (a programme acronym or category).",
      ),
    },
    summary: {
      attribute: "summary",
      ...plainTextProp(
        "An introductory paragraph below the title. Also the page's meta description when the page sets none.",
      ),
    },
    align: enumProp(
      "align",
      ["center", "start"],
      "center",
      "Text alignment of the eyebrow, title and summary.",
    ),
    width: enumProp(
      "width",
      MEASURES,
      "reading",
      "Responsive measure, shared with `<met section>`: `reading` (70% of the column, at most 70rem), `wide` (at most 82rem) or `full`. Always the full column on small screens.",
    ),
    titleSize: enumProp(
      "title-size",
      ["md", "lg"],
      "md",
      "Title scale: `md` (2em, 1.5em on small screens) or `lg` (fluid, up to 2.75rem).",
    ),
    tone: enumProp(
      "tone",
      ["primary", "neutral"],
      "primary",
      "Title colour: the site's primary brand colour, or the body text colour.",
    ),
  },
});
