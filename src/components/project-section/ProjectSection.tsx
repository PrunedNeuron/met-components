import type { SchemaProps } from "../../contracts/structuredData.shared";
export type ProjectSectionKind =
  | "prose"
  | "references"
  | "summary"
  | "notes"
  | "aside"
  | "appendix";

export type ProjectSectionProps = SchemaProps & {
  /** What the section holds - sets its typography, semantics and defaults. */
  kind?: ProjectSectionKind;
  /** Optional visible heading, rendered server-side as a real `<hN>`. */
  heading?: string;
  /** Level of `heading` (default 3). */
  headingLevel?: "2" | "3" | "4" | "5" | "6";
  /** Accessible name when there is no visible heading (makes it a landmark). */
  label?: string;
  /** Justifies the running prose (smart and responsive). */
  justify?: boolean;
  /** With `justify`: running prose only (default), or everything. */
  justifyScope?: "prose" | "all";
  /** With `justify`: the narrowest column that stays justified. */
  justifyMin?: "none" | "sm" | "md" | "lg";
  /** Sets `hyphens` on the section's text. */
  hyphens?: "auto" | "manual" | "none";
  /** Full width (default) or a comfortable reading measure for prose. */
  measure?: "none" | "reading";
  /** Text size: `sm` (references' default) or `md` (everything else). */
  size?: "sm" | "md";
  /** Spacing between list entries. */
  density?: "compact" | "comfortable";
  /** Numbers a plain reference list ([1], [2], ...). */
  numbered?: boolean;
  /** Visual surface behind the section. */
  surface?: "none" | "subtle" | "card" | "rule";
  /** Container appearance, shared with `<met section>` (overrides `surface`). */
  variant?: "plain" | "card" | "outlined" | "elevated" | "tinted";
  /** Overrides the variant's elevation. */
  shadow?: "none" | "subtle" | "medium" | "strong";
  /** Overrides the variant's inner padding. */
  padding?: "none" | "sm" | "md" | "lg";
  /** Alignment of the heading (and the content, with `center`). */
  align?: "start" | "center";
  /** Vertical space around the section. */
  spacing?: "none" | "sm" | "md" | "lg";
  /** A `#` permalink beside the heading, shown on hover and focus. */
  anchor?: boolean;
  /** Lets readers collapse the section (content stays findable). */
  collapsible?: boolean;
  /** With `collapsible`: starts expanded. */
  open?: boolean;
};

// `<met-project-section>` (and its two presets `<met-project-body>` /
// `<met-project-references>`) has deliberately no React component and no
// Shadow DOM: the authored content it wraps IS the point, and almost all
// of its effect is attribute-selector CSS in
// dokuwiki-plugin/metcomponents/inc/project.css (plus the shared
// justification policy in inc/text.css), which works before any script
// runs. Its heading and landmark role are rendered server-side by
// syntax/flow.php; ProjectSection.element.ts only adds the optional
// collapse toggle and fills them in for content authored as raw HTML.
