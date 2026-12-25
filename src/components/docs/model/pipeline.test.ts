import { describe, expect, it } from "vitest";
import { documentOf, node, paragraph, text } from "./docNode";
import { parseDokuWiki } from "./parse";
import { renderDocument, renderSource } from "./pipeline";

/**
 * Behavior of the three code views beyond what the PHP differential
 * fixtures check (those pin the HTML itself): the React tab's spelling,
 * error reporting, and the guarantee that nothing is dropped silently.
 */
function outputs(markup: string) {
  const out = renderSource(markup);
  if (!out.doc)
    throw new Error(out.diagnostics.map((d) => d.message).join("; "));
  return out;
}

describe("React output", () => {
  it('writes boolean true bare and explicit false as the string "false"', () => {
    const { react } = outputs(
      '<met figure src="a.png" lightbox zoomable="false">',
    );
    expect(react).toContain(" lightbox");
    expect(react).toContain('zoomable="false"');
    expect(react).not.toContain("{false}");
  });

  it("writes numbers as numbers, auto as a string, JSON as JSON.stringify", () => {
    const { react } = outputs(
      `<met figure-grid columns="auto" width="420" images='[{"src":"a.png"}]'>`,
    );
    expect(react).toContain('columns="auto"');
    expect(react).toContain("width={420}");
    expect(react).toMatch(
      /images=\{JSON\.stringify\(\[\s*\{\s*"src": "a\.png"/,
    );
  });

  it("writes style as an object on custom elements too", () => {
    const { react } = outputs(
      '<met slider radius="4" label="S">\n<met slide src="a.png" alt="a"></met>\n</met>',
    );
    expect(react).toMatch(
      /style=\{\{ "--met-slider-radius-attr": "4px" \} as React\.CSSProperties\}/,
    );
  });

  it("writes <met-cite>'s ref attribute as Ref (React reserves ref)", () => {
    const { react } = outputs('See <met cite ref="smith2020">.');
    expect(react).toContain('Ref="smith2020"');
    expect(react).not.toMatch(/\sref=/);
  });

  it("uses a JS string expression for values JSX attribute strings cannot hold", () => {
    const { react } = outputs(
      `<met figure src="a.png" caption='A "quoted" & caption'>`,
    );
    expect(react).toContain('caption={"A \\"quoted\\" & caption"}');
  });

  it("spells out the <tbody> the HTML parser implies, and native attribute names", () => {
    const { react } = outputs(
      '<met table>\n<met table-body>\n<met table-row>\n<met table-cell colspan="2" align="right">x</met>\n</met>\n</met>\n</met>',
    );
    expect(react).toContain("<tbody>");
    expect(react).toContain("colSpan={2}");
    expect(react).toContain('className="rightalign"');
  });

  it("writes an accepted alias as the current value", () => {
    const out = outputs('<met figure src="a.png" fit="natural">');
    expect(out.react).toContain('fit="responsive"');
    expect(out.diagnostics).toEqual([]);
  });

  it("reports an enum value the types reject, without rewriting it", () => {
    const out = outputs('<met figure src="a.png" fit="stretch-it">');
    expect(out.react).toContain('fit="stretch-it"');
    expect(
      out.diagnostics.some((d) =>
        /fit="stretch-it" is not one of the current values.*generated React types reject it/.test(
          d.message,
        ),
      ),
    ).toBe(true);
  });

  it("keeps an unknown attribute and reports it instead of dropping it", () => {
    const out = outputs('<met figure src="a.png" mystery="1">');
    expect(out.react).toContain('mystery="1"');
    expect(out.html).toContain('mystery="1"');
    expect(
      out.diagnostics.some((d) =>
        /generated React types reject it/.test(d.message),
      ),
    ).toBe(true);
  });
});

describe("HTML output", () => {
  it("escapes like htmlspecialchars(ENT_QUOTES) and drops on* and unsafe URLs", () => {
    const { html } = outputs(
      `<met figure src="javascript:x" href="data:x" caption="a <b> & 'q'" onclick="evil()">`,
    );
    expect(html).toBe(
      '<met-figure caption="a &lt;b&gt; &amp; &#039;q&#039;">\n  <p slot="met-fallback" data-met-fallback-text>a &amp; &#039;q&#039;</p>\n</met-figure>',
    );
  });
});

describe("errors are reported, never silently repaired", () => {
  it("an unclosed container", () => {
    const parsed = parseDokuWiki('<met figure-grid>\n<met figure src="a.png">');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok)
      expect(parsed.diagnostics.at(-1)?.message).toMatch(
        /Missing closing <\/met>/,
      );
  });

  it("an unknown component, with its position", () => {
    const parsed = parseDokuWiki('Text\n<met widget foo="1">');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      const d = parsed.diagnostics.find((x) => x.severity === "error");
      expect(d?.message).toMatch(/Unknown component "widget"/);
      expect(d?.start).toBe(5);
    }
  });

  it("a rich child without its own </met> claims the container's close (as in PHP)", () => {
    expect(
      parseDokuWiki('<met slider>\n<met slide src="a.png">\n</met>').ok,
    ).toBe(false);
  });

  it("a leaf child needs no close, and the outer container closes on its own </met>", () => {
    const parsed = parseDokuWiki(
      '<met figure-grid>\n<met figure src="a.png">\n<met figure src="b.png">\n</met>',
    );
    expect(parsed.ok).toBe(true);
  });

  it("DokuWiki-only content is kept and marked unsupported - no approximated HTML", () => {
    const out = outputs("A smiley :-) here");
    expect(out.html).toBeNull();
    expect(out.react).toBeNull();
    expect(out.dokuwiki).toBe("A smiley :-) here");
  });

  it("text a control produced that DokuWiki would read as markup is flagged", () => {
    const doc = documentOf(paragraph(text("not **bold** really")));
    const out = renderDocument(
      documentOf(node("figure", { caption: "fine" }), paragraph(text("**x"))),
    );
    expect(
      out.diagnostics.some((d) => /markup characters/.test(d.message)),
    ).toBe(true);
    expect(
      renderDocument(doc).diagnostics.some((d) =>
        /markup characters/.test(d.message),
      ),
    ).toBe(true);
  });
});

describe("sorted card grids (component.php sortCardGridChildren())", () => {
  const order = (grid: string, keys: Record<string, string | null>) => {
    const cards = Object.entries(keys)
      .map(
        ([title, key]) =>
          `<met card title="${title}"${key === null ? "" : ` data-k="${key}"`}>\n</met>\n`,
      )
      .join("");
    const { html } = outputs(`<met card-grid ${grid}>\n${cards}</met>`);
    return [...(html ?? "").matchAll(/<met-card title="([^"]+)"/g)]
      .map((m) => m[1])
      .join(",");
  };

  it("emits date and number sorts in the browser's final order, invalid keys last", () => {
    expect(
      order('sort="asc" sort-by="k" sort-type="date"', {
        a: "2021-03-01",
        b: "2023-02-29",
        c: "2019-06-16",
        d: null,
        e: "2021-03-01",
        f: "2020-02-29",
      }),
    ).toBe("c,f,a,e,b,d");
    expect(
      order('sort="desc" sort-by="k" sort-type="number"', {
        a: "2",
        b: "n/a",
        c: "10",
        d: " 2.5 ",
        e: "-1e1",
      }),
    ).toBe("c,d,a,e,b");
  });

  it("leaves text sorts and JavaScript-only number keys to the browser", () => {
    expect(order('sort="asc" sort-by="k"', { b: "beta", a: "alpha" })).toBe(
      "b,a",
    );
    expect(
      order('sort="asc" sort-by="k" sort-type="number"', { a: "0x10", b: "3" }),
    ).toBe("a,b");
  });

  it("makes the first card after sorting the one whose image loads eagerly", () => {
    const { html } = outputs(
      '<met card-grid sort="asc" sort-by="k" sort-type="number">\n<met card title="late" image="late.png" data-k="9">\n</met>\n<met card title="early" image="early.png" data-k="1">\n</met>\n</met>',
    );
    expect(html).toContain(
      'src="early.png" alt="early" fetchpriority="high" loading="eager"',
    );
  });
});
