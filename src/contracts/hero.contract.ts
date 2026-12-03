import type { HeroProps } from "../components/hero/Hero";
import { defineComponentContract } from "./componentContract";

export const heroContract = defineComponentContract<HeroProps>()({
  name: "hero",
  tag: "met-hero",
  dokuwiki: { content: "flow", paragraph: "stack" },
  props: {
    title: {
      attribute: "title",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Visible page title, rendered as the page's single level-one heading.",
    },
    summary: {
      attribute: "summary",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Optional introductory summary shown below the title.",
    },
    align: {
      attribute: "align",
      kind: "enum",
      values: ["start", "center"],
      default: "center",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Heading alignment; defaults to centered to match the research-site homepages.",
    },
    width: {
      attribute: "width",
      kind: "enum",
      values: ["reading", "wide", "full"],
      default: "wide",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Responsive maximum measure. The element always shrinks to its container.",
    },
  },
});
