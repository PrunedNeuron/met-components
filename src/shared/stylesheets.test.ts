import { afterEach, describe, expect, it, vi } from "vitest";
import { adoptIntoShadowRoot, updateSheet } from "./stylesheets";

describe("updateSheet", () => {
  afterEach(() => vi.restoreAllMocks());

  it("parses unchanged CSS only once, however often it is reported", () => {
    const replace = vi.spyOn(CSSStyleSheet.prototype, "replaceSync");
    const first = updateSheet("test-unchanged", "mjx-c::before{content:'a'}");
    updateSheet("test-unchanged", "mjx-c::before{content:'a'}");
    updateSheet("test-unchanged", "mjx-c::before{content:'a'}");
    expect(replace).toHaveBeenCalledTimes(1);
    expect(updateSheet("test-unchanged", "mjx-c::before{content:'a'}")).toBe(
      first,
    );
  });

  it("re-parses changed CSS into the same, already-adopted sheet", () => {
    const replace = vi.spyOn(CSSStyleSheet.prototype, "replaceSync");
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    // jsdom has no adoptedStyleSheets; give the roots the browser's default.
    root.adoptedStyleSheets = [];
    const node = document.createElement("span");
    root.append(node);

    const sheet = updateSheet("test-grow", "a{}");
    adoptIntoShadowRoot(node, sheet);
    // A newly typeset glyph grows the cumulative CSS.
    expect(updateSheet("test-grow", "a{}b{}")).toBe(sheet);
    expect(replace).toHaveBeenLastCalledWith("a{}b{}");
    expect(replace).toHaveBeenCalledTimes(2);
    expect(root.adoptedStyleSheets).toEqual([sheet]);

    // A root mounted later adopts the up-to-date sheet, with no reparse.
    const other = document.createElement("div").attachShadow({ mode: "open" });
    other.adoptedStyleSheets = [];
    const late = document.createElement("span");
    other.append(late);
    adoptIntoShadowRoot(late, updateSheet("test-grow", "a{}b{}"));
    expect(other.adoptedStyleSheets).toEqual([sheet]);
    expect(replace).toHaveBeenCalledTimes(2);
  });

  it("keeps separate keys independent", () => {
    const replace = vi.spyOn(CSSStyleSheet.prototype, "replaceSync");
    updateSheet("test-key-a", "x{}");
    updateSheet("test-key-b", "x{}");
    expect(replace).toHaveBeenCalledTimes(2);
  });
});
