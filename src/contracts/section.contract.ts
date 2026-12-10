import { defineComponentContract } from "./componentContract";
import { plainTextProp } from "./entityMetadata.shared";
import {
  type CONTAINER_PADDINGS,
  type CONTAINER_SHADOWS,
  type CONTAINER_VARIANTS,
  enumProp,
  MEASURES,
  type Measure,
  sectionFrameProps,
} from "./layout.shared";
import { type SchemaProps, schemaProps } from "./structuredData.shared";

export type SectionProps = SchemaProps & {
  heading?: string;
  headingLevel?: "2" | "3" | "4" | "5" | "6";
  label?: string;
  width?: Measure;
  spacing?: "none" | "sm" | "md" | "lg";
  variant?: (typeof CONTAINER_VARIANTS)[number];
  shadow?: (typeof CONTAINER_SHADOWS)[number];
  padding?: (typeof CONTAINER_PADDINGS)[number];
  align?: "start" | "center";
};

/**
 * `<met section>` - a titled region of a page (homepage objectives, an
 * overview, a call to action). Compiled on the server to a native
 * `<section class="met-section">` whose heading is a real `<hN>` in the
 * document outline, named by `aria-labelledby` - no custom element, no
 * JavaScript.
 */
export const sectionContract = defineComponentContract<SectionProps>()({
  name: "section",
  tag: "met-section",
  dokuwiki: { content: "flow", paragraph: "stack", element: "section" },
  props: {
    ...schemaProps("the section's heading, as a named part of the page"),
    heading: {
      attribute: "heading",
      ...plainTextProp(
        "The visible section heading, emitted as a native heading that names the region and gets a stable, linkable id.",
      ),
    },
    headingLevel: enumProp(
      "heading-level",
      ["2", "3", "4", "5", "6"],
      "2",
      "Heading level - `2` (default) under the page's `<h1>`; deeper for a nested section.",
    ),
    label: {
      attribute: "label",
      ...plainTextProp(
        "Accessible name for a section without a visible `heading`.",
      ),
    },
    width: enumProp(
      "width",
      MEASURES,
      "reading",
      "Responsive measure, shared with `<met hero>`: `reading` (70% of the column, at most 70rem), `wide` (at most 82rem) or `full`. Always the full column on small screens.",
    ),
    spacing: enumProp(
      "spacing",
      ["none", "sm", "md", "lg"],
      "md",
      "Space above the section (`md` 2rem); the section's own bottom margin collapses with the next block.",
    ),
    ...sectionFrameProps({ variantDefault: "plain" }),
  },
});
