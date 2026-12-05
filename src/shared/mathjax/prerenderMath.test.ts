import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  cacheKey,
  extractMath,
  prerender,
} from "../../../scripts/prerender-math.mjs";

describe("prerender-math", () => {
  it("keys expressions exactly as the DokuWiki plugin does (sha1 of D|/I| + tex)", () => {
    expect(cacheKey("x^2", false)).toBe(
      createHash("sha1").update("I|x^2").digest("hex"),
    );
    expect(cacheKey(" y ", true)).toBe(
      createHash("sha1").update("D|y").digest("hex"),
    );
  });

  it("finds math in every authoring spelling and reads display", () => {
    const found = extractMath(
      [
        '<met math tex="a+b">',
        "<wiki-math tex='\\alpha' display>",
        '<met math tex="c" display="false">',
        '<met math tex="x &lt; y" display="true">',
        '<met figure src="x.png">',
      ].join("\n"),
    );
    expect(found).toEqual([
      { tex: "a+b", display: false },
      { tex: "\\alpha", display: true },
      { tex: "c", display: false },
      { tex: "x < y", display: true },
    ]);
  });

  it("renders valid TeX to MathML and skips mistakes", async () => {
    const dir = await import("node:fs").then((fs) => {
      const d = fs.mkdtempSync(`${process.env.TMPDIR ?? "/tmp"}/pm-`);
      fs.writeFileSync(
        `${d}/p.txt`,
        '<met math tex="x^2">\n<met math tex="\\frac{1}{">\n',
      );
      return `${d}/p.txt`;
    });
    const { cache, failed } = await prerender([dir]);
    expect(Object.keys(cache)).toEqual([cacheKey("x^2", false)]);
    expect(cache[cacheKey("x^2", false)]).toMatch(/^<math /);
    expect(failed).toBe(1);
  });
});
