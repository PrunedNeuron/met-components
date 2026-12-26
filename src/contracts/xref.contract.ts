import type { XrefProps } from "../components/xref/Xref";
import { defineComponentContract } from "./componentContract";

export const xrefContract = defineComponentContract<XrefProps>()({
  name: "xref",
  tag: "met-xref",
  dokuwiki: { content: "leaf", paragraph: "normal" },
  props: {
    target: {
      attribute: "target",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Stable id of the referenced document target.",
    },
    text: {
      attribute: "text",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Exact visible cross-reference label.",
    },
    format: {
      attribute: "format",
      kind: "enum",
      values: ["full", "short"],
      default: "full",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'The derived label\'s length - the full title, or the short form journals use in running text: "Figure 2" -> "Fig. 2", "Figures" -> "Figs.", "Equation" -> "Eq.", "Section" -> "Sect." ("Table" is not abbreviated). Labels are derived from the target: a heading\'s own text, or the title, label or heading of a figure, figure grid, table, tab, bibliography or project section.',
    },
    preview: {
      attribute: "preview",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Enables the hover and focus preview of a figure (picture, title, caption), a figure grid (its first four pictures and the shared caption) or a table (title and caption). Other targets have none.",
    },
    smooth: {
      attribute: "smooth",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Smoothly scrolls to the target unless reduced motion is requested.",
    },
    highlight: {
      attribute: "highlight",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description: "Briefly highlights the revealed document target.",
    },
  },
  cssParts: [
    { name: "link", description: "The real fragment cross-reference link." },
    {
      name: "preview",
      description: "The read-only contextual preview surface.",
    },
  ],
  cssProperties: [
    {
      name: "--met-scholar-accent",
      description: "Cross-reference accent and focus color.",
      default: "var(--met-color-accent)",
    },
    {
      name: "--met-scholar-surface",
      description: "Opaque theme-derived preview surface.",
      default: "var(--met-color-surface-elevated)",
    },
    {
      name: "--met-scholar-border",
      description: "Divider under a figure preview's image.",
    },
    {
      name: "--met-scholar-muted",
      description: "Secondary preview metadata color.",
      default: "var(--met-color-text-muted)",
    },
    {
      name: "--met-scholar-preview-width",
      description: "Maximum preview width.",
      default: "420px",
    },
    {
      name: "--met-scholar-preview-radius",
      description: "Preview corner radius.",
      default: "var(--met-radius-lg)",
    },
    {
      name: "--met-scholar-preview-shadow",
      description: "Compact preview elevation.",
    },
    {
      name: "--met-scholar-preview-enter-duration",
      description: "Open transition duration.",
      default: "160ms",
    },
    {
      name: "--met-scholar-preview-exit-duration",
      description:
        "Close transition duration, after the interaction grace period.",
      default: "135ms",
    },
  ],
});
