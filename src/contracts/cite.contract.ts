import type { CiteProps } from "../components/cite/Cite";
import { defineComponentContract } from "./componentContract";

export const citeContract = defineComponentContract<CiteProps>()({
  name: "cite",
  tag: "met-cite",
  dokuwiki: { content: "leaf", paragraph: "normal" },
  props: {
    ref: {
      attribute: "ref",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Stable id of the target met-reference.",
    },
    mode: {
      attribute: "mode",
      kind: "enum",
      values: ["parenthetical", "narrative", "bare"],
      default: "parenthetical",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Generated inline citation form.",
    },
    text: {
      attribute: "text",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Exact visible citation label and robust pre-upgrade fallback.",
    },
    preview: {
      attribute: "preview",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description: "Enables the bibliographic hover and focus preview.",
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
      description: "Briefly highlights the revealed bibliography target.",
    },
  },
  cssParts: [
    { name: "link", description: "The real fragment citation link." },
    {
      name: "preview",
      description: "The read-only contextual preview surface.",
    },
  ],
  cssProperties: [
    {
      name: "--met-scholar-accent",
      description: "Citation accent and focus color.",
      default: "var(--met-color-accent)",
    },
    {
      name: "--met-scholar-preview-width",
      description: "Maximum preview width.",
      default: "420px",
    },
    {
      name: "--met-scholar-surface",
      description: "Opaque theme-derived preview surface.",
      default: "var(--met-color-surface-elevated)",
    },
    {
      name: "--met-scholar-border",
      description: "Preview border color.",
    },
    {
      name: "--met-scholar-muted",
      description: "Secondary preview metadata color.",
      default: "var(--met-color-text-muted)",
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
