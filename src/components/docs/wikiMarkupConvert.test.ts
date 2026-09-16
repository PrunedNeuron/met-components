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

  it("boolean true (bare) and explicit false plus JSON images", () => {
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
    // zoomable="0" is an explicit value a real author wrote - syntax.php
    // (and this converter) passes it through unchanged in HTML, exactly
    // like any other attribute; only the JSX tab needs to interpret it
    // as a real boolean, since {false} vs. bare are different JS syntax.
    expect(result.html.code).toContain('zoomable="0"');
    expect(result.jsx.code).toContain("zoomable={false}");
    // images JSON reformatted as a real multi-line object/array literal.
    expect(result.jsx.code).toContain('images={[\n    {\n      "src": "a.jpg"');
    // columns is kind:"numberOrAuto" on the contract (not plain "number"),
    // so it needs its own toJsx branch - a real bug this test used to
    // miss entirely (it exercised columns="2" above but never asserted
    // its JSX output): without that branch, this emitted the string
    // columns="2" instead of the real number columns={2}, which doesn't
    // type-check against FigureGridProps' own `number | "auto"`.
    expect(result.jsx.code).toContain("columns={2}");
    expect(result.jsx.code).not.toContain('columns="2"');
    expect(result.jsx.warnings).toEqual([]);
    // The HTML tab matches real syntax.php output: htmlspecialchars(ENT_QUOTES)
    // escapes the JSON's embedded double quotes rather than preserving them
    // via a single-quoted delimiter - this is genuinely uglier than the
    // DokuWiki tab's source, but that ugliness is exactly what a real
    // rendered wiki page's HTML source looks like.
    expect(result.html.code).toContain(
      'images="[{&quot;src&quot;:&quot;a.jpg&quot;,&quot;alt&quot;:&quot;A&quot;},{&quot;src&quot;:&quot;b.jpg&quot;,&quot;alt&quot;:&quot;B&quot;}]"',
    );
  });

  it('columns="auto" stays a real string literal in JSX, not the number NaN', () => {
    const source = `<met figure-grid
  images='[{"src":"a.jpg","alt":"A"}]'
  columns="auto">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.jsx.code).toContain('columns="auto"');
    expect(result.jsx.warnings).toEqual([]);
  });

  it("HTML tab always double-quotes and fully HTML-escapes, matching htmlspecialchars(ENT_QUOTES)", () => {
    const source = `<met figure src="a.jpg" caption="Rain & Snow, it${"'"}s cold">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.html.code).toBe(
      `<met-figure\n  src="a.jpg"\n  caption="Rain &amp; Snow, it&#039;s cold"\n></met-figure>`,
    );
  });

  it("JSX tab picks a quote delimiter for a value containing only one quote character", () => {
    const apostrophe = convertWikiMarkup(
      `<met figure src="a.jpg" caption="It${"'"}s fine">`,
    );
    if (!apostrophe.ok) throw new Error(apostrophe.error);
    expect(apostrophe.jsx.code).toBe(
      `<Figure\n  src="a.jpg"\n  caption="It${"'"}s fine"\n/>`,
    );
    expect(apostrophe.jsx.warnings).toEqual([]);

    const doubleQuote = convertWikiMarkup(
      `<met figure src="a.jpg" caption='She said "hi"'>`,
    );
    if (!doubleQuote.ok) throw new Error(doubleQuote.error);
    expect(doubleQuote.jsx.code).toBe(
      `<Figure\n  src="a.jpg"\n  caption='She said "hi"'\n/>`,
    );
  });

  it("drops on* event-handler attributes and unsafe URL schemes from the HTML tab, matching syntax.php", () => {
    const source = `<met figure src="javascript:alert(1)" href="javascript:alert(1)" onerror="alert(1)" title="still shown">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.html.code).not.toContain("javascript:");
    expect(result.html.code).not.toContain("onerror");
    expect(result.html.code).toContain('title="still shown"');
  });

  it("keeps safe URL schemes (including data: for src) and relative paths in the HTML tab", () => {
    const source = `<met figure src="data:image/png;base64,AAAA" href="https://example.org" full-src="relative/path.png">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.html.code).toContain('src="data:image/png;base64,AAAA"');
    expect(result.html.code).toContain('href="https://example.org"');
    expect(result.html.code).toContain('full-src="relative/path.png"');
  });

  it("drops the whole srcset attribute if any one candidate URL is unsafe", () => {
    const source = `<met figure src="a.jpg" srcset="a.jpg 480w, javascript:alert(1) 900w">`;
    const result = convertWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.html.code).not.toContain("srcset");
  });

  it("warns on the React tab (but still renders) for an attribute not in the component's schema", () => {
    const result = convertWikiMarkup(`<met figure src="a.jpg" widht="700">`);
    if (!result.ok) throw new Error(result.error);
    expect(result.jsx.warnings.some((w) => w.includes("widht"))).toBe(true);
    expect(result.jsx.code).toContain('widht="700"');
  });

  it("malformed markup surfaces an error", () => {
    const result = convertWikiMarkup(`<met figure src="unterminated`);
    expect(result.ok).toBe(false);
  });

  it("unknown component name surfaces an error", () => {
    const result = convertWikiMarkup(`<met unknown-widget src="a.jpg">`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("unknown-widget");
  });
});
