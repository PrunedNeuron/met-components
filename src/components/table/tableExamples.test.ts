import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FOOTER_TABLE,
  GROUP_COLORS_TABLE,
  GROUPS_TABLE,
  LONG_LABELS_TABLE,
  P4_TABLE,
  SIMPLE_TABLE,
  type TableSpec,
  toComposedSource,
  toNativeHtml,
} from "./tableExamples";

describe("tableExamples serializers", () => {
  it("the P4 example's native HTML is exactly what the DokuWiki plugin renders (golden fixture verified by test-syntax.php in CI)", () => {
    const golden = readFileSync(
      "tests/browser/fixtures/table-composed.golden.html",
      "utf8",
    ).trim();
    expect(toNativeHtml(P4_TABLE)).toBe(golden);
  });

  it("the P4 example has three scenarios of twelve values and grouped headers", () => {
    expect(P4_TABLE.head).toHaveLength(2);
    expect(P4_TABLE.body).toHaveLength(3);
    for (const row of P4_TABLE.body) expect(row).toHaveLength(13);
    const html = toNativeHtml(P4_TABLE);
    expect(html).toContain('<th scope="colgroup" colspan="6">');
    expect(html).toContain('<th scope="col" rowspan="2">Scenario</th>');
  });

  it("composed source uses only table parts, never DokuWiki table separators", () => {
    const source = toComposedSource(P4_TABLE);
    expect(source).toContain("<met table-head>");
    expect(source).toContain('<met table-cell header scope="col" rowspan="2">');
    expect(source).not.toMatch(/^[\^|]/m);
  });

  it("emits a footer only when given one", () => {
    expect(toNativeHtml(SIMPLE_TABLE)).not.toContain("<tfoot>");
    expect(toNativeHtml(FOOTER_TABLE)).toContain(
      '<tfoot><tr><th scope="row">Total</th><td>2.0</td></tr></tfoot>',
    );
  });

  it("every example is a rectangular grid once rowspans and colspans are counted", () => {
    const examples: TableSpec[] = [
      P4_TABLE,
      SIMPLE_TABLE,
      FOOTER_TABLE,
      GROUPS_TABLE,
      LONG_LABELS_TABLE,
      GROUP_COLORS_TABLE,
    ];
    for (const spec of examples) {
      const rows = [...(spec.head ?? []), ...spec.body, ...(spec.foot ?? [])];
      const carried: number[] = [];
      const widths = rows.map((row) => {
        let width = 0;
        for (const cell of row) {
          const c: { colspan?: number; rowspan?: number } =
            typeof cell === "string" ? {} : cell;
          width += c.colspan ?? 1;
        }
        // Columns still occupied by a rowspan from an earlier row.
        const occupied = carried.filter((n) => n > 0).length;
        for (let i = 0; i < carried.length; i++) {
          if ((carried[i] ?? 0) > 0) carried[i] = (carried[i] as number) - 1;
        }
        for (const cell of row) {
          const c: { colspan?: number; rowspan?: number } =
            typeof cell === "string" ? {} : cell;
          if ((c.rowspan ?? 1) > 1) {
            for (let k = 0; k < (c.colspan ?? 1); k++) {
              carried.push((c.rowspan as number) - 1);
            }
          }
        }
        return width + occupied;
      });
      expect(new Set(widths).size, JSON.stringify(spec.attrs)).toBe(1);
    }
  });
});
