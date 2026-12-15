import { describe, expect, it } from "vitest";
import {
  DELIMITER_PATTERNS,
  findDelimitedMath,
  hasDelimitedMath,
} from "./mathDelimiters.mjs";

const found = (text: string) =>
  findDelimitedMath(text).map(({ tex, display }) => [tex, display]);

describe("findDelimitedMath", () => {
  it.each([
    ["costs $5 and $10", []],
    [String.raw`\$$x$$`, []],
    [String.raw`\\begin{align}x\\end{align}`, []],
    ["between $5 and $10 dollars", []],
    [
      "$x$ and $5$",
      [
        ["x", false],
        ["5", false],
      ],
    ],
    ["a \\$ b $y$", [["y", false]]],
    ["$x$5", []],
    ["$ x $", []],
    ["$$ $$", []],
    [
      "$a_{b}$, $\\$x$",
      [
        ["a_{b}", false],
        ["\\$x", false],
      ],
    ],
    ["$$a\nb$$ c", [["a\nb", true]]],
    [
      "\\(a\\) \\[b\\]",
      [
        ["a", false],
        ["b", true],
      ],
    ],
    ["\\\\(not math\\)", []],
    [
      "x \\begin{align*}a&=b\\end{align*} y",
      [["\\begin{align*}a&=b\\end{align*}", true]],
    ],
    [
      "\\begin{equation}E\\end{equation}",
      [["\\begin{equation}E\\end{equation}", true]],
    ],
    [
      "$a$\n$b$",
      [
        ["a", false],
        ["b", false],
      ],
    ],
    ["$a\nb$", []],
    [
      "$$x$$ then $y$",
      [
        ["x", true],
        ["y", false],
      ],
    ],
  ])("%j", (text, expected) => {
    expect(found(text)).toEqual(expected);
  });

  it("reports offsets of the whole delimited match", () => {
    const text = "see $x^2$ here";
    const [match] = findDelimitedMath(text);
    expect(text.slice(match?.start, match?.end)).toBe("$x^2$");
  });

  it("hasDelimitedMath agrees with findDelimitedMath", () => {
    expect(hasDelimitedMath("costs $5 and $10")).toBe(false);
    expect(hasDelimitedMath("$$ $$")).toBe(false);
    expect(hasDelimitedMath("let $x$ be")).toBe(true);
    expect(hasDelimitedMath("no math")).toBe(false);
  });
});

describe("PHP mirror (inc/component.php MATH_DELIMITERS)", () => {
  it("lists the same patterns, display modes and delimiter lengths in the same order", async () => {
    const { readFileSync } = await import("node:fs");
    const php = readFileSync(
      `${process.cwd()}/dokuwiki-plugin/metcomponents/inc/component.php`,
      "utf8",
    );
    const block = /public const MATH_DELIMITERS = \[([\s\S]*?)\n {4}\];/.exec(
      php,
    )?.[1];
    expect(block).toBeDefined();
    // Each entry: ['<single-quoted PCRE>', true|false, <int>],
    const entries = [
      ...(block ?? "").matchAll(
        /\['((?:\\.|[^'\\])*)', (true|false), (\d+)\]/g,
      ),
    ].map(([, source = "", display, strip]) => ({
      source: source.replace(/\\(['\\])/g, "$1"),
      display: display === "true",
      strip: Number(strip),
    }));
    expect(entries).toEqual(
      DELIMITER_PATTERNS.map(({ source, display, strip }) => ({
        source,
        display,
        strip,
      })),
    );
  });
});
