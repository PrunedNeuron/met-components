import { describe, expect, it } from "vitest";
import { convertWikiMarkup } from "./wikiMarkupConvert";

describe("convertWikiMarkup", () => {
  it("Recipes.mdx equation-caption figure", () => {
    const source = `<met figure
  src="analysis_2024-06-14_00z.png"
  title="Fig. 2"
  caption="Surface potential temperature $\\theta = T(p_0/p)^{R_d/c_p}$, contoured at 2 K intervals."
  width="700"
  modifiers="card"
  caption-align="center">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.html.code).toBe(
      [
        "<met-figure",
        '  src="analysis_2024-06-14_00z.png"',
        '  title="Fig. 2"',
        '  caption="Surface potential temperature $\\theta = T(p_0/p)^{R_d/c_p}$, contoured at 2 K intervals."',
        '  width="700"',
        '  modifiers="card"',
        '  caption-align="center"',
        "></met-figure>",
      ].join("\n"),
    );
    expect(result.jsx.code).toBe(
      [
        "<Figure",
        '  src="analysis_2024-06-14_00z.png"',
        '  title="Fig. 2"',
        '  caption="Surface potential temperature $\\theta = T(p_0/p)^{R_d/c_p}$, contoured at 2 K intervals."',
        "  width={700}",
        '  modifiers="card"',
        '  captionAlign="center"',
        "/>",
      ].join("\n"),
    );
  });

  it("boolean true (bare) and false (explicit) plus JSON images", () => {
    const source = `<met figure-grid
  images='[{"src":"a.jpg","alt":"A"},{"src":"b.jpg","alt":"B"}]'
  columns="2"
  lightbox
  zoomable="0">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    // Bare `lightbox` -> "true" -> emitted as lightbox="true" in HTML, bare `lightbox` in JSX.
    expect(result.html.code).toContain('lightbox="true"');
    expect(result.jsx.code).toMatch(/(^|\n)\s*lightbox(\n|,|\s)/);
    // zoomable="0" -> r2wc boolean parse is false -> omitted in HTML, {false} in JSX.
    expect(result.html.code).not.toContain("zoomable");
    expect(result.jsx.code).toContain("zoomable={false}");
    // images JSON reformatted as a real multi-line object/array literal.
    expect(result.jsx.code).toContain('images={[\n    {\n      "src": "a.jpg"');
    expect(result.jsx.warnings).toEqual([]);
    expect(result.html.code).toContain(
      `images='[{"src":"a.jpg","alt":"A"},{"src":"b.jpg","alt":"B"}]'`,
    );
  });

  it("a value containing an apostrophe stays double-quoted in both tabs", () => {
    // A value may contain the OTHER quote character (matches syntax.php's
    // own quote-backreference grammar) - it just can't contain both, since
    // that combination isn't representable in wiki markup at all (whichever
    // quote delimits the value, that same character can't appear inside it).
    const source = `<met figure src="a.jpg" caption="It${"'"}s fine">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.jsx.code).toBe(
      `<Figure\n  src="a.jpg"\n  caption="It${"'"}s fine"\n/>`,
    );
    expect(result.jsx.warnings).toEqual([]);
    expect(result.html.code).toBe(
      `<met-figure\n  src="a.jpg"\n  caption="It${"'"}s fine"\n></met-figure>`,
    );
  });

  it("a value containing a double quote is wrapped in single quotes instead", () => {
    const source = `<met figure src="a.jpg" caption='She said "hi"'>`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.jsx.code).toBe(
      `<Figure\n  src="a.jpg"\n  caption='She said "hi"'\n/>`,
    );
    expect(result.html.code).toBe(
      `<met-figure\n  src="a.jpg"\n  caption='She said "hi"'\n></met-figure>`,
    );
  });

  it("malformed markup surfaces an error", () => {
    const result = convertWikiMarkup(`<met figure src="unterminated`);
    expect(result.ok).toBe(false);
  });

  it("unknown component name surfaces an error", () => {
    const result = convertWikiMarkup(`<met carousel src="a.jpg">`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("carousel");
  });
});
