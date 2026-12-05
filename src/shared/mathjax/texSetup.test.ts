import { describe, expect, it } from "vitest";
import {
  equationId,
  sanitizeMathml,
  texOptions,
  usesNumbering,
} from "./texSetup.mjs";

describe("sanitizeMathml", () => {
  const ns = 'xmlns="http://www.w3.org/1998/Math/MathML"';

  it("keeps presentation MathML and strips everything else", () => {
    expect(
      sanitizeMathml(
        `<math ${ns} display="block" data-latex="x">\n  <mi href="javascript:alert(1)" style="color:red" class="a" id="b" mathvariant="bold" onclick="x()">x</mi>\n</math>`,
      ),
    ).toBe(
      `<math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><mi mathvariant="bold">x</mi></math>`,
    );
  });

  it("rejects unknown elements, comments and non-MathML roots", () => {
    expect(sanitizeMathml(`<math ${ns}><script>x</script></math>`)).toBeNull();
    expect(sanitizeMathml(`<math ${ns}><!-- x --></math>`)).toBeNull();
    expect(sanitizeMathml(`<div>x</div>`)).toBeNull();
    expect(
      sanitizeMathml(`<math ${ns}><mi>x</mi></math><img src=x>`),
    ).toBeNull();
  });

  it("drops attribute values outside the safe character set", () => {
    expect(
      sanitizeMathml(
        `<math ${ns}><mi mathcolor="url(javascript:x)">x</mi></math>`,
      ),
    ).toBe(
      `<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>`,
    );
    expect(sanitizeMathml(`<math xmlns="http://evil"><mi>x</mi></math>`)).toBe(
      `<math><mi>x</mi></math>`,
    );
  });
});

describe("texOptions", () => {
  it("neutralises \\mmlToken even if a site macro redefines it", () => {
    const options = texOptions({ macros: { mmlToken: "\\href" } });
    expect(options.macros.mmlToken).toEqual(["", 1]);
  });

  it("maps math.numbering to the host-id tag classes", () => {
    expect(texOptions().tags).toBe("none");
    expect(texOptions({ numbering: "ams" }).tags).toBe("met-ams");
    expect(texOptions({ numbering: "all" }).tags).toBe("met-all");
    expect(texOptions({ numbering: "ams" }).ignoreDuplicateLabels).toBe(true);
  });
});

describe("usesNumbering", () => {
  it("detects labels, refs, tags and numbered environments", () => {
    expect(usesNumbering("a \\label{x}", false, "ams")).toBe(true);
    expect(usesNumbering("see \\eqref{x}", false, "ams")).toBe(true);
    expect(usesNumbering("\\begin{align}a\\end{align}", true, "ams")).toBe(
      true,
    );
    expect(usesNumbering("\\begin{align*}a\\end{align*}", true, "ams")).toBe(
      false,
    );
    expect(usesNumbering("\\begin{aligned}a\\end{aligned}", true, "ams")).toBe(
      false,
    );
    expect(usesNumbering("x", true, "ams")).toBe(false);
    expect(usesNumbering("x", true, "all")).toBe(true);
    expect(usesNumbering("x", false, "all")).toBe(false);
    expect(usesNumbering("\\label{x}", true, "none")).toBe(false);
    expect(usesNumbering("\\labelled", true, "ams")).toBe(false);
  });
});

describe("equationId", () => {
  it("slugs labels into document ids", () => {
    expect(equationId("Energy cons.")).toBe("eq-energy-cons");
    expect(equationId("eq:Schrödinger")).toBe("eq-eq-schrodinger");
    expect(equationId("3")).toBe("eq-3");
    expect(equationId("***")).toBe("eq-x");
  });
});

describe("PHP mirror (inc/component.php)", () => {
  it("allows exactly the same MathML elements, attributes and values", async () => {
    const { readFileSync } = await import("node:fs");
    const { MATHML_ATTRIBUTES, MATHML_ELEMENTS, MATHML_VALUE } = await import(
      "./texSetup.mjs"
    );
    const php = readFileSync(
      `${process.cwd()}/dokuwiki-plugin/metcomponents/inc/component.php`,
      "utf8",
    );
    const list = (name: string) => {
      const body = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(php)?.[1];
      return [...(body ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
    };
    expect(list("MATHML_ELEMENTS")).toEqual([...MATHML_ELEMENTS]);
    expect(list("MATHML_ATTRIBUTES")).toEqual([...MATHML_ATTRIBUTES]);
    expect(/MATHML_VALUE = '\/(.*)\/';/.exec(php)?.[1]).toBe(
      MATHML_VALUE.source,
    );
  });
});
