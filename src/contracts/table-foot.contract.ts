import type { TablePartProps } from "../components/table/Table";
import { defineComponentContract } from "./componentContract";

/**
 * `<met table-foot>` - Optional footer rows (`<tfoot>`). Contains `table-row` children only. Authoring syntax only: the DokuWiki
 * plugin compiles it to a native `<tfoot>`, so there is no custom element,
 * React component, or entry file. See `table.contract.ts`.
 */
export const tableFootContract = defineComponentContract<TablePartProps>()({
  name: "table-foot",
  tag: "met-table-foot",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["table-row"],
    allowedParents: ["table"],
    partOf: "table",
    element: "tfoot",
    onInvalid: "suppress",
  },
  props: {},
});
