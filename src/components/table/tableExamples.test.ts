import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tableSpecToNode } from "../docs/descriptors/table.docs";
import { compile } from "../docs/model/compile";
import { canonicalize, parseHtmlFragment, printHtml } from "../docs/model/hast";
import { printDokuWiki } from "../docs/model/printDokuWiki";
import {
  FOOTER_TABLE,
  GROUP_COLORS_TABLE,
  GROUPS_TABLE,
  LONG_LABELS_TABLE,
  P4_TABLE,
  SIMPLE_TABLE,
  type TableSpec,
} from "./tableExamples";

const html = (spec: TableSpec) =>
  printHtml(compile(tableSpecToNode(spec)).nodes);
const canonical = (markup: string) =>
  canonicalize(parseHtmlFragment(markup, document));

describe("table examples through the shared docs pipeline", () => {
  it("the P4 example compiles to exactly the DOM the DokuWiki plugin renders (golden fixture verified by test-syntax.php in CI)", () => {
    const golden = readFileSync(
      "tests/browser/fixtures/table-composed.golden.html",
      "utf8",
    );
    expect(canonical(html(P4_TABLE))).toEqual(canonical(golden));
  });

  it("the P4 example has three scenarios of twelve values and grouped headers", () => {
    expect(P4_TABLE.head).toHaveLength(2);
    expect(P4_TABLE.body).toHaveLength(3);
    for (const row of P4_TABLE.body) expect(row).toHaveLength(13);
    const out = html(P4_TABLE);
    expect(out).toContain('<th scope="colgroup" colspan="6">');
    expect(out).toContain('<th scope="col" rowspan="2">Scenario</th>');
  });

  it("composed source uses only table parts, never DokuWiki table separators", () => {
    const source = printDokuWiki(tableSpecToNode(P4_TABLE)).code;
    expect(source).toContain("<met table-head>");
    expect(source).toMatch(
      /<met table-cell header scope="col" rowspan="2">Scenario<\/met>/,
    );
    expect(source).not.toMatch(/^[\^|]/m);
  });

  it("emits a footer only when given one", () => {
    expect(html(SIMPLE_TABLE)).not.toContain("<tfoot>");
    expect(html(FOOTER_TABLE)).toContain("<tfoot>");
  });

  it("every example is a rectangular grid once rowspans and colspans are counted", () => {
    for (const spec of [
      P4_TABLE,
      SIMPLE_TABLE,
      FOOTER_TABLE,
      GROUPS_TABLE,
      LONG_LABELS_TABLE,
      GROUP_COLORS_TABLE,
    ]) {
      const rows = [...(spec.head ?? []), ...spec.body, ...(spec.foot ?? [])];
      const carried: number[] = [];
      const widths = rows.map((row) => {
        let width = 0;
        for (const cell of row)
          width += typeof cell === "string" ? 1 : (cell.colspan ?? 1);
        const occupied = carried.filter((n) => n > 0).length;
        for (let i = 0; i < carried.length; i++) {
          if ((carried[i] ?? 0) > 0) carried[i] = (carried[i] as number) - 1;
        }
        for (const cell of row) {
          const c: { colspan?: number; rowspan?: number } =
            typeof cell === "string" ? {} : cell;
          if ((c.rowspan ?? 1) > 1)
            for (let k = 0; k < (c.colspan ?? 1); k++)
              carried.push((c.rowspan as number) - 1);
        }
        return width + occupied;
      });
      expect(new Set(widths).size, JSON.stringify(spec.attrs)).toBe(1);
    }
  });
});
