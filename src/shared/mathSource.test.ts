import { describe, expect, it } from "vitest";
import { mapProse, mathSource, previewCaption } from "./mathSource";
import { toPlainText } from "./plainText";
import { referenceRecordFromAttributes } from "./referenceMetadata";
import { readableContent } from "./scholarHostLabel";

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

it("keeps TeX comments and normalizes prose in titles and captions", () => {
  const tex = "\\[a  % comment\n + b\\]";
  const title = `Flux   ${tex}`;
  expect(toPlainText(title)).toBe(`Flux ${tex}`);
  const root = document.createElement("span");
  root.innerHTML = `<code>$x$</code> ${title} <span contenteditable>$y$</span>`;
  const result = readableContent(root);
  expect(result.text).toBe(`$x$ Flux ${tex} $y$`);
  expect(result.matches.map((m) => result.text.slice(m.start, m.end))).toEqual([
    tex,
  ]);
  const metadata = referenceRecordFromAttributes(
    (key) => (key.endsWith("title") ? title : undefined),
    "test",
  );
  expect(metadata.title).toBe(`Flux ${tex}`);
  expect(metadata.containerTitle).toBe(`Flux ${tex}`);
});
