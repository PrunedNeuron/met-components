import { describe, expect, it } from "vitest";
import { listNodes, nodeAt, pathKey, setAttr } from "./edit";
import { parseDokuWiki } from "./parse";
import { printDokuWiki } from "./printDokuWiki";

function docOf(markup: string) {
  const parsed = parseDokuWiki(markup);
  if (!parsed.ok)
    throw new Error(parsed.diagnostics.map((d) => d.message).join("; "));
  return parsed.doc;
}

/**
 * Every place the parser puts an inline component is addressable: the
 * builder's tree lists it, and a control edits that exact node.
 */
describe("paths reach inline components wherever the parser puts them", () => {
  it.each([
    ["a list item", '  * Rate <met math tex="x">\n  * other'],
    ["a nested list item", '  * outer\n    * inner <met math tex="x">'],
    ["a legacy table cell", '^ H ^\n| v <met math tex="x"> |'],
    ["bold text", 'Some **bold <met math tex="x">** text'],
  ])("%s", (_where, markup) => {
    const doc = docOf(markup);
    const found = listNodes(doc).filter((n) => n.node.name === "math");
    expect(found).toHaveLength(1);
    const path = (found[0] as (typeof found)[number]).path;
    expect(nodeAt(doc, path)?.attrs.tex).toBe("x");
    const edited = setAttr(doc, path, "tex", "y");
    expect(nodeAt(edited, path)?.attrs.tex).toBe("y");
    const printed = printDokuWiki(edited).code;
    expect(printed).toContain('<met math tex="y">');
    expect(printed).not.toContain('tex="x"');
    // Nothing else changed: the edit round-trips to the same shape.
    expect(listNodes(docOf(printed)).map((n) => pathKey(n.path))).toEqual(
      listNodes(doc).map((n) => pathKey(n.path)),
    );
  });
});
