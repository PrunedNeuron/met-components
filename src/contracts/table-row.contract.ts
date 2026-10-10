import type { TablePartProps } from "../components/table/Table";
import { defineComponentContract } from "./componentContract";

/**
 * `<met table-row>` - one table row (`<tr>`). Contains `table-cell`
 * children only, and must sit directly inside `table-head`, `table-body`
 * or `table-foot`. Authoring syntax only (compiled to native `<tr>`). See
 * `table.contract.ts`.
 */
export const tableRowContract = defineComponentContract<TablePartProps>()({
  name: "table-row",
  tag: "met-table-row",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["table-cell"],
    allowedParents: ["table-head", "table-body", "table-foot"],
    partOf: "table",
    element: "tr",
    onInvalid: "suppress",
  },
  props: {},
});
