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
    preview: {
      attribute: "preview",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description: "Enables the target hover and focus preview.",
    },
  },
  cssParts: [
    { name: "link", description: "The real fragment cross-reference link." },
    {
      name: "preview",
      description: "The read-only contextual preview surface.",
    },
  ],
});
