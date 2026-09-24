import { describe, expect, it } from "vitest";
import { extractReadableText, SCHOLAR_LABEL_ATTR } from "./scholarHostLabel";

describe("extractReadableText", () => {
  it("concatenates plain text nodes", () => {
    const el = document.createElement("div");
    el.innerHTML = "See <strong>the</strong> details.";
    expect(extractReadableText(el)).toBe("See the details.");
  });

  it("substitutes a descendant's data-met-label instead of recursing into its (empty) content", () => {
    const el = document.createElement("div");
    el.innerHTML = 'See <met-cite ref="x"></met-cite> for details.';
    const cite = el.querySelector("met-cite") as HTMLElement;
    cite.setAttribute(SCHOLAR_LABEL_ATTR, "(Doe, 2020)");
    expect(extractReadableText(el)).toBe("See (Doe, 2020) for details.");
  });

  it("never recurses into a labeled element even if it has stray light-DOM content", () => {
    const el = document.createElement("div");
    const cite = document.createElement("met-cite");
    cite.setAttribute(SCHOLAR_LABEL_ATTR, "(Doe, 2020)");
    cite.textContent = "should be ignored";
    el.appendChild(cite);
    expect(extractReadableText(el)).toBe("(Doe, 2020)");
  });

  it("collapses whitespace and trims", () => {
    const el = document.createElement("div");
    el.innerHTML = "  A   caption\nwith   line breaks.  ";
    expect(extractReadableText(el)).toBe("A caption with line breaks.");
  });

  it("returns an empty string for an empty subtree", () => {
    const el = document.createElement("div");
    expect(extractReadableText(el)).toBe("");
  });
});
