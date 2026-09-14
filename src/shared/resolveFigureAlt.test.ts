import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resolveFigureAlt,
  warnIfMissingFigureAltText,
} from "./resolveFigureAlt";

describe("resolveFigureAlt", () => {
  it("returns an explicit alt as-is", () => {
    expect(resolveFigureAlt({ alt: "A radar composite" })).toBe(
      "A radar composite",
    );
  });

  it("respects an explicit empty alt, never falling through to caption/title", () => {
    expect(
      resolveFigureAlt({ alt: "", caption: "A caption", title: "A title" }),
    ).toBe("");
  });

  it("derives plain text from caption when alt is omitted", () => {
    expect(resolveFigureAlt({ caption: "<strong>Bold</strong> caption" })).toBe(
      "Bold caption",
    );
  });

  it("falls back to title when neither alt nor caption is given", () => {
    expect(resolveFigureAlt({ title: "Figure 1" })).toBe("Figure 1");
  });

  it("prefers caption over title when both are given and alt is omitted", () => {
    expect(
      resolveFigureAlt({ caption: "The caption", title: "The title" }),
    ).toBe("The caption");
  });

  it("returns an empty string when nothing at all is given", () => {
    expect(resolveFigureAlt({})).toBe("");
  });

  it("decorative always wins, regardless of alt/caption/title", () => {
    expect(
      resolveFigureAlt({
        decorative: true,
        alt: "ignored",
        caption: "ignored too",
      }),
    ).toBe("");
  });
});

describe("warnIfMissingFigureAltText", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns once when no alt/caption/title/decorative is given", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnIfMissingFigureAltText("<met-figure>", { src: "unique-a.png" });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain("unique-a.png");
  });

  it("does not warn again for the same src", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnIfMissingFigureAltText("<met-figure>", { src: "unique-b.png" });
    warnIfMissingFigureAltText("<met-figure>", { src: "unique-b.png" });
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("does not warn when decorative is set", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnIfMissingFigureAltText("<met-figure>", {
      src: "unique-c.png",
      decorative: true,
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("does not warn when an explicit alt (even empty) is given", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnIfMissingFigureAltText("<met-figure>", {
      src: "unique-d.png",
      alt: "",
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("does not warn when a caption or title is given", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnIfMissingFigureAltText("<met-figure>", {
      src: "unique-e.png",
      caption: "x",
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
