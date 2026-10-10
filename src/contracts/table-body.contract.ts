import type { TablePartProps } from "../components/table/Table";
import { defineComponentContract } from "./componentContract";

/**
 * `<met table-body>` - Body rows (`<tbody>`). Every composed table needs at least one. Contains `table-row` children only. Authoring syntax only: the DokuWiki
 * plugin compiles it to a native `<tbody>`, so there is no custom element,
 * React component, or entry file. See `table.contract.ts`.
 */
export const tableBodyContract = defineComponentContract<TablePartProps>()({
  name: "table-body",
  tag: "met-table-body",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["table-row"],
    allowedParents: ["table"],
    partOf: "table",
    element: "tbody",
    onInvalid: "suppress",
  },
  props: {},
});
