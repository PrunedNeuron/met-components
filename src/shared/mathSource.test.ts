import { describe, expect, it } from "vitest";
import { mapProse, mathSource, previewCaption } from "./mathSource";
import { toPlainText } from "./plainText";

describe("preview source", () => {
  it.each([
    "$x+y$",
    String.raw`\(x+y\)`,
    String.raw`\begin{align}x&=y\end{align}`,
  ])("keeps %s intact across the preview limit", (math) => {
    const prefix = "x".repeat(235);
    expect(previewCaption(`${prefix}${math} followed by prose`)).toBe(
      `${prefix}${math}…`,
    );
  });
  it("preserves comparisons and punctuation", () => {
    expect(toPlainText("<i>Title</i> $x<y$")).toBe("Title $x<y$");
    expect(mapProse("1-2 $x-y$", (s) => s.replaceAll("-", "–"))).toBe(
      "1–2 $x-y$",
    );
  });
  it("reads only TeX from a math host with an SSR fallback", () => {
    const host = document.createElement("wiki-math");
    host.setAttribute("tex", "a+b");
    host.setAttribute("display", "");
    host.innerHTML = '<span slot="met-fallback">fallback</span>';
    expect(mathSource(host)).toBe(String.raw`\[a+b\]`);
  });
});
