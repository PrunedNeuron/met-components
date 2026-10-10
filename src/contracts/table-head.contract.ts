import type { TablePartProps } from "../components/table/Table";
import { defineComponentContract } from "./componentContract";

/**
 * `<met table-head>` - Header rows (`<thead>`). Contains `table-row` children only. Authoring syntax only: the DokuWiki
 * plugin compiles it to a native `<thead>`, so there is no custom element,
 * React component, or entry file. See `table.contract.ts`.
 */
export const tableHeadContract = defineComponentContract<TablePartProps>()({
  name: "table-head",
  tag: "met-table-head",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["table-row"],
    allowedParents: ["table"],
    partOf: "table",
    element: "thead",
    onInvalid: "suppress",
  },
  props: {},
});
