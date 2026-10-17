import { safeParse } from "valibot";
import { describe, expect, it, vi } from "vitest";
import { figureSpecSchema, parseFigureSpecs } from "./figureSpec.schema";

describe("figureSpecSchema", () => {
  it("accepts a minimal valid entry (src only)", () => {
    expect(safeParse(figureSpecSchema, { src: "a.png" }).success).toBe(true);
  });

  it("accepts an empty-string src (the deliberate broken-image test/authoring case)", () => {
    expect(safeParse(figureSpecSchema, { src: "" }).success).toBe(true);
  });

  it("accepts every optional field populated", () => {
    const full = {
      src: "a.png",
      alt: "A",
      fullSrc: "a-full.png",
      srcset: "a.png 1x, a@2x.png 2x",
      sizes: "100vw",
      width: 100,
      height: 80,
      title: "T",
      caption: "C",
      captionAlign: "center",
      captionStyle: "quote",
      captionTextWrap: "pretty",
      lightboxCaption: "LC",
      hideLightboxCaption: true,
      source: "S",
      credit: "Cr",
      license: "L",
    };
    expect(safeParse(figureSpecSchema, full).success).toBe(true);
  });

  it("rejects a missing src", () => {
    expect(safeParse(figureSpecSchema, { alt: "A" }).success).toBe(false);
  });

  it("rejects a non-string src", () => {
    expect(safeParse(figureSpecSchema, { src: 42 }).success).toBe(false);
  });

  it("accepts captionAlign: 'justify'", () => {
    expect(
      safeParse(figureSpecSchema, { src: "a.png", captionAlign: "justify" })
        .success,
    ).toBe(true);
  });

  it("rejects an unrecognized captionAlign value", () => {
    expect(
      safeParse(figureSpecSchema, { src: "a.png", captionAlign: "diagonal" })
        .success,
    ).toBe(false);
  });

  it("rejects an unrecognized captionStyle value", () => {
    expect(
      safeParse(figureSpecSchema, {
        src: "a.png",
        captionStyle: "not-a-real-style",
      }).success,
    ).toBe(false);
  });

  it("accepts every captionTextWrap value", () => {
    for (const value of ["wrap", "balance", "pretty", "stable", "nowrap"]) {
      expect(
        safeParse(figureSpecSchema, { src: "a.png", captionTextWrap: value })
          .success,
        value,
      ).toBe(true);
    }
  });

  it("rejects an unrecognized captionTextWrap value", () => {
    expect(
      safeParse(figureSpecSchema, {
        src: "a.png",
        captionTextWrap: "squeeze",
      }).success,
    ).toBe(false);
  });
});

describe("parseFigureSpecs", () => {
  it("returns [] for a non-array input", () => {
    expect(parseFigureSpecs(undefined)).toEqual([]);
    expect(parseFigureSpecs(null)).toEqual([]);
    expect(parseFigureSpecs({ src: "a.png" })).toEqual([]);
    expect(parseFigureSpecs("not an array")).toEqual([]);
  });

  it("returns [] for an empty array", () => {
    expect(parseFigureSpecs([])).toEqual([]);
  });

  it("keeps every valid entry, in order", () => {
    const specs = parseFigureSpecs([{ src: "a.png" }, { src: "b.png" }]);
    expect(specs).toEqual([{ src: "a.png" }, { src: "b.png" }]);
  });

  it("drops a malformed entry and keeps the rest, logging a diagnostic", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const specs = parseFigureSpecs([
      { src: "a.png" },
      { notSrc: "oops" },
      { src: "c.png" },
    ]);
    expect(specs).toEqual([{ src: "a.png" }, { src: "c.png" }]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[0]).toContain("images[1]");
    errorSpy.mockRestore();
  });

  it("drops every entry when all are malformed, without throwing", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => parseFigureSpecs([{}, { src: 1 }])).not.toThrow();
    expect(parseFigureSpecs([{}, { src: 1 }])).toEqual([]);
    errorSpy.mockRestore();
  });

  it("includes the offending index and tag name in the diagnostic", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    parseFigureSpecs([{ src: "a.png" }, {}], "wiki-figure-grid");
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("<wiki-figure-grid>"),
    );
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("images[1]"));
    errorSpy.mockRestore();
  });
});

describe("parseFigureSpecs URL policy (mirrors PHP sanitizeStructuredJsonUrls)", () => {
  it("drops unsafe URL fields but keeps the entry and its safe fields", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const input = {
      src: "a.png",
      fullSrc: " javascript:alert(1)",
      href: "java\tscript:alert(1)",
      srcset: "a.png 1x, \u0001javascript:alert(1) 2x",
      alt: "A",
    };
    expect(parseFigureSpecs([input])).toEqual([{ src: "a.png", alt: "A" }]);
    // The caller's object is never mutated.
    expect(input.href).toBe("java\tscript:alert(1)");
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("fullSrc, href, srcset dropped"),
    );
    errorSpy.mockRestore();
  });

  it("skips an entry whose src is unsafe; keeps data: image sources", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      parseFigureSpecs([
        { src: "javascript:alert(1)" },
        { src: "data:image/png;base64,AAAA" },
      ]),
    ).toEqual([{ src: "data:image/png;base64,AAAA" }]);
    errorSpy.mockRestore();
  });

  it("returns the same entry object when nothing is unsafe", () => {
    const entry = { src: "/_media/wiki:a.png", href: "https://example.com" };
    expect(parseFigureSpecs([entry])[0]).toEqual(entry);
  });
});
