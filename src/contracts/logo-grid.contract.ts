import type { LogoGridProps } from "../components/logo-grid/LogoGrid";
import { defineComponentContract } from "./componentContract";

export const logoGridContract = defineComponentContract<LogoGridProps>()({
  name: "logo-grid",
  tag: "met-logo-grid",
  dokuwiki: { content: "flow", paragraph: "stack" },
  props: {
    columns: {
      attribute: "columns",
      kind: "enum",
      values: ["2", "3", "4", "5"],
      default: "3",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Maximum column count; container-width breakpoints reduce it on smaller screens.",
    },
    label: {
      attribute: "label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Accessible name for the list of partner or funder logos.",
    },
  },
});
