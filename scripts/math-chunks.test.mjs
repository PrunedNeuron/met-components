import { describe, expect, it } from "vitest";
import {
  classifyMathChunk,
  hasMathEnginePayload,
  looksMathRelated,
  staticChunkImports,
} from "./math-chunks.mjs";

describe("math chunk classification", () => {
  it("classifies by payload markers and by engine file names", () => {
    expect(classifyMathChunk("katex-a1.js", "")).toBe("katex");
    expect(classifyMathChunk("x-a1.js", "@font-face{KaTeX_Main-Regular}")).toBe(
      "katex",
    );
    expect(classifyMathChunk("chtml-a1.js", "")).toBe("mathjax");
    expect(classifyMathChunk("x-a1.js", '"mjx-mtext"')).toBe("mathjax");
    expect(classifyMathChunk("x-a1.js", "KaTeX_Main-Regular mjx-c")).toBe(
      "ambiguous",
    );
  });

  it("does not treat our own mjx-container lookups as MathJax payload", () => {
    const shared = 'el.querySelectorAll("mjx-container")';
    expect(classifyMathChunk("RichText-a1.js", shared)).toBe("unrelated");
    expect(hasMathEnginePayload(shared)).toBe(false);
    expect(looksMathRelated("legacyRemoved-a1.js")).toBe(false);
  });

  it("collects static imports only, never dynamic import() targets", () => {
    const code =
      'import{a as b}from"./react-dom-1.js";import"./side-2.js";export{c}from "./re-3.js";' +
      'const k=()=>import("./katex-4.js");import{d}from"./chunks/loader-5.js";';
    expect([...staticChunkImports(code)].sort()).toEqual([
      "loader-5.js",
      "re-3.js",
      "react-dom-1.js",
      "side-2.js",
    ]);
  });
});
