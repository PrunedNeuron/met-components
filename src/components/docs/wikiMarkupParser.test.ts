import { describe, expect, it } from "vitest";
import { parseWikiMarkup } from "./wikiMarkupParser";

describe("parseWikiMarkup", () => {
  it("still parses a plain self-closing leaf tag exactly as before", () => {
    const result = parseWikiMarkup(`<met figure src="a.jpg" width="400">`);
    if (!result.ok) throw new Error(result.error);
    expect(result.tag).toEqual({
      name: "figure",
      attrs: { src: "a.jpg", width: "400" },
    });
  });

  it("parses a rich open/close tag's body separately from its attrs", () => {
    const result = parseWikiMarkup(
      `<met carousel-slide src="a.jpg" title="T">\n  A caption with <strong>HTML</strong>.\n</met>`,
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.tag.name).toBe("carousel-slide");
    expect(result.tag.attrs).toEqual({ src: "a.jpg", title: "T" });
    expect(result.tag.body).toBe("A caption with <strong>HTML</strong>.");
    expect(result.tag.children).toBeUndefined();
  });

  it("parses a container's nested children, mixing rich and compact-attribute slides", () => {
    const source = `<met carousel label="Loop">
    <met carousel-slide src="a.jpg" title="Frame 1">
        Rich body caption.
    </met>
    <met carousel-slide src="b.jpg" title="Frame 2" caption="Compact caption attribute"></met>
</met>`;
    const result = parseWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.tag.name).toBe("carousel");
    expect(result.tag.attrs).toEqual({ label: "Loop" });
    expect(result.tag.children).toHaveLength(2);
    expect(result.tag.children?.[0]).toEqual({
      name: "carousel-slide",
      attrs: { src: "a.jpg", title: "Frame 1" },
      body: "Rich body caption.",
    });
    expect(result.tag.children?.[1]).toEqual({
      name: "carousel-slide",
      attrs: {
        src: "b.jpg",
        title: "Frame 2",
        caption: "Compact caption attribute",
      },
    });
  });

  it("closes the outer container on the LAST </met>, not a child's own", () => {
    const source = `<met carousel label="Loop"><met carousel-slide src="a.jpg">caption text</met></met>`;
    const result = parseWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.tag.name).toBe("carousel");
    expect(result.tag.children).toHaveLength(1);
    expect(result.tag.children?.[0]?.body).toBe("caption text");
  });

  it("rejects an unterminated open/close tag with no matching </met>", () => {
    const result = parseWikiMarkup(
      `<met carousel-slide src="a.jpg">no closing tag`,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects a rich-content child (carousel-slide) missing its own </met>, rather than silently treating it as a bodyless leaf", () => {
    // Only ONE </met> in the whole source - the outer OPEN_CLOSE_PATTERN
    // greedily consumes it as the carousel's own close, leaving the
    // nested carousel-slide with no closing tag of its own at all.
    const source = `<met carousel label="Loop">
    <met carousel-slide src="a.jpg" title="Frame 1">
        Never actually closed
</met>`;
    const result = parseWikiMarkup(source);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("carousel-slide");
    expect(result.error).toContain("</met>");
  });

  it("still allows a leaf-content child (figure) with no closing tag at all, nested in a container", () => {
    const source = `<met figure-grid columns="2">
    <met figure src="a.jpg" alt="A">
    <met figure src="b.jpg" alt="B">
</met>`;
    const result = parseWikiMarkup(source);
    if (!result.ok) throw new Error(result.error);
    expect(result.tag.children).toHaveLength(2);
    expect(result.tag.children?.[0]).toEqual({
      name: "figure",
      attrs: { src: "a.jpg", alt: "A" },
    });
  });

  it("rejects empty input", () => {
    const result = parseWikiMarkup("   ");
    expect(result.ok).toBe(false);
  });
});
