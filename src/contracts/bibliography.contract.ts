import type { BibliographyProps } from "../components/bibliography/Bibliography";
import { defineComponentContract } from "./componentContract";

export const bibliographyContract =
  defineComponentContract<BibliographyProps>()({
    name: "bibliography",
    tag: "met-bibliography",
    dokuwiki: {
      content: "components",
      paragraph: "block",
      allowedChildren: ["reference"],
    },
    props: {
      id: {
        attribute: "id",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description: "Stable native HTML id for the bibliography section.",
      },
      label: {
        attribute: "label",
        kind: "string",
        configurableDefault: false,
        inheritable: false,
        security: "plain-text",
        description: "Visible bibliography heading.",
      },
      variant: {
        attribute: "variant",
        kind: "enum",
        values: ["plain", "soft", "legacy"],
        default: "plain",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Transparent rows, a subtly tinted section, or the compact legacy DokuWiki bullet-list look.",
      },
      numbered: {
        attribute: "numbered",
        kind: "boolean",
        default: true,
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description: "Shows quiet ordinal numbers beside entries.",
      },
      actions: {
        attribute: "actions",
        kind: "enum",
        values: ["auto", "none"],
        default: "auto",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Shows available DOI and copy/export actions automatically, or none.",
      },
      backlinks: {
        attribute: "backlinks",
        kind: "boolean",
        default: true,
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Shows citation counts linking back to the first citation.",
      },
      density: {
        attribute: "density",
        kind: "enum",
        values: ["compact", "comfortable"],
        default: "compact",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description: "Reference-row spacing density.",
      },
      headingLevel: {
        attribute: "heading-level",
        kind: "enum",
        values: ["none", "2", "3", "4", "5", "6"],
        default: "none",
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Renders label as a visible heading at this level, or not at all (the default) when the surrounding page already provides its own heading.",
      },
      previews: {
        attribute: "previews",
        kind: "boolean",
        default: true,
        configurableDefault: true,
        inheritable: false,
        security: "none",
        description:
          "Enables the read-only scholarly hover/focus preview popover for every met-cite/met-xref in this bibliography's own content scope (ordinary body text and Figure body captions alike). Click navigation, smooth scrolling, and target highlighting are unaffected either way.",
      },
    },
    slots: [
      {
        name: "",
        description:
          "Direct met-reference children; their authored flow content remains authoritative.",
      },
    ],
    cssParts: [
      {
        name: "heading",
        description: "The optional visible bibliography heading.",
      },
      {
        name: "list",
        description: "The semantic bibliography entry container.",
      },
    ],
    cssProperties: [
      {
        name: "--met-bibliography-border",
        description: "Thin row-separator color.",
      },
      {
        name: "--met-bibliography-muted",
        description: "Secondary bibliography text color.",
        default: "var(--met-color-text-muted)",
      },
      {
        name: "--met-bibliography-soft",
        description: "Subtle background used by the soft variant.",
      },
    ],
  });
