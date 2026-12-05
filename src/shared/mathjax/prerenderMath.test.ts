import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cacheKey,
  configFingerprint,
  extractMath,
  prerender,
} from "../../../scripts/prerender-math.mjs";

function page(source: string): string {
  const dir = mkdtempSync(`${process.env.TMPDIR ?? "/tmp"}/pm-`);
  writeFileSync(`${dir}/p.txt`, source);
  return `${dir}/p.txt`;
}

describe("prerender-math", () => {
  it("keys expressions exactly as the DokuWiki plugin does (sha1 of D|/I| + tex)", () => {
    expect(cacheKey("x^2", false)).toBe(
      createHash("sha1").update("I|x^2").digest("hex"),
    );
    expect(cacheKey(" y\n", true)).toBe(
      createHash("sha1").update("D|y").digest("hex"),
    );
    // Only ASCII whitespace is trimmed (PHP trimHtmlSpace), not U+00A0.
    expect(cacheKey("\u00a0y", true)).toBe(
      createHash("sha1").update("D|\u00a0y").digest("hex"),
    );
  });

  it("reads attributes like the plugin's parseAttrs/boolAttr", () => {
    const found = extractMath(
      [
        '<met math tex="a+b">',
        "<wiki-math tex='\\alpha' display>",
        '<met math tex="c" display="false">',
        '<met math tex="x &lt; y" display="yes">',
        '<met math tex="d" display="on">',
        '<met math tex="e" display tag="1">',
        '<met math tex="  ">',
        '<met figure src="x.png">',
      ].join("\n"),
    );
    expect(found).toEqual([
      { tex: "a+b", display: false, tag: false },
      { tex: "\\alpha", display: true, tag: false },
      { tex: "c", display: false, tag: false },
      // Verbatim, never entity-decoded (the plugin doesn't decode either).
      { tex: "x &lt; y", display: true, tag: false },
      // "on" is not a boolAttr true value.
      { tex: "d", display: false, tag: false },
      { tex: "e", display: true, tag: true },
    ]);
  });

  it("reads delimited math in pages that use components, not code or attributes", () => {
    const found = extractMath(
      [
        '<met text caption="$cap$">',
        "Energy $E=mc^2$, prices $5 and $10, \\[ \\int f \\]",
        "<code>$code$</code> %%$raw$%%",
        "</met>",
      ].join("\n"),
    );
    expect(found).toEqual([
      { tex: "E=mc^2", display: false, tag: false },
      { tex: "\\int f", display: true, tag: false },
    ]);
    // A page with no component renders no delimited math.
    expect(extractMath("plain $x$ page")).toEqual([]);
  });

  it("renders valid TeX to MathML and skips mistakes", async () => {
    const { cache, failed } = await prerender([
      page(
        '<met math tex="x^2">\n<met math tex="\\frac{1}{">\n<met math tex="\\nosuchmacro">\n',
      ),
    ]);
    expect(Object.keys(cache)).toEqual([cacheKey("x^2", false)]);
    expect(cache[cacheKey("x^2", false)]).toMatch(/^<math /);
    expect(failed).toBe(2);
  });

  it("never caches attribute-injecting TeX", async () => {
    const tex =
      '\\mmlToken{mi}[href="javascript:alert(1)" style="position:fixed" class="x" id="y"]{x}';
    const { cache } = await prerender([page(`<met math tex='${tex}'>`)]);
    const mml = cache[cacheKey(tex, false)] ?? "";
    expect(mml).not.toMatch(/href|style|class=|id=|javascript/i);
  });

  it("skips numbered and tagged equations (their number depends on the page)", async () => {
    const { cache, numbered } = await prerender([
      page(
        [
          '<met math display tex="\\begin{equation}a\\end{equation}">',
          '<met math display tex="b \\label{x}">',
          '<met math tex="\\eqref{x}">',
          '<met math display tag="2" tex="c">',
          '<met math display tex="\\begin{equation*}d\\end{equation*}">',
        ].join("\n"),
      ),
    ]);
    expect(numbered).toBe(4);
    expect(Object.keys(cache)).toEqual([
      cacheKey("\\begin{equation*}d\\end{equation*}", true),
    ]);
  });

  it("pre-renders optional packages on demand", async () => {
    const { cache } = await prerender([
      page('<met math tex="\\ce{H2O}">\n<met math tex="\\cancel{x}">'),
    ]);
    expect(cache[cacheKey("\\ce{H2O}", false)]).toContain("<msub>");
    expect(cache[cacheKey("\\cancel{x}", false)]).toContain(
      'notation="updiagonalstrike"',
    );
  });

  it("fingerprints the math configuration", () => {
    const a = configFingerprint({ mathMacros: {}, mathPackages: {} });
    const b = configFingerprint({
      mathMacros: { R: "\\mathbb{R}" },
      mathPackages: {},
    });
    expect(a).toMatch(/^[0-9a-f]{40}$/);
    expect(a).not.toBe(b);
  });
});
