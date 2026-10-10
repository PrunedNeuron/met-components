import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FOOTER_TABLE,
  P4_TABLE,
  SIMPLE_TABLE,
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
});
