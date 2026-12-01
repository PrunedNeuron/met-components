import { describe, expect, it } from "vitest";
import { addUrlBreaks, splitUrlForBreaking } from "./urlBreaks";

describe("splitUrlForBreaking", () => {
  it("breaks after // and before single punctuation (Chicago style)", () => {
    expect(
      splitUrlForBreaking(
        "https://unileipzig.pageflow.io/dem-schnee-auf-der-spur",
      ),
    ).toEqual([
      "https://",
      "unileipzig",
      ".pageflow",
      ".io",
      "/dem",
      "-schnee",
      "-auf",
      "-der",
      "-spur",
    ]);
  });

  it("keeps the joined text identical to the input", () => {
    const url = "https://doi.org/10.5194/acp-26-3277-2026?a=1&b=2#x";
    expect(splitUrlForBreaking(url).join("")).toBe(url);
  });
});

describe("addUrlBreaks", () => {
  it("adds <wbr> to a long bare-URL link only, leaving its href and text intact", () => {
    const root = document.createElement("div");
    root.innerHTML =
      '<p><a href="https://doi.org/10.5194/amt-17-6547-2024">https://doi.org/10.5194/amt-17-6547-2024</a> ' +
      '<a href="https://sail.lbl.gov/">SAIL</a> ' +
      '<a href="https://example.org/">https://example.org/</a></p>';
    addUrlBreaks(root);
    const [doi, named, short] = root.querySelectorAll("a");
    expect(doi?.querySelectorAll("wbr").length).toBeGreaterThan(3);
    expect(doi?.textContent).toBe("https://doi.org/10.5194/amt-17-6547-2024");
    expect(doi?.getAttribute("href")).toBe(
      "https://doi.org/10.5194/amt-17-6547-2024",
    );
    expect(named?.innerHTML).toBe("SAIL");
    expect(short?.innerHTML).toBe("https://example.org/");
  });

  it("is idempotent and skips links with element children", () => {
    const root = document.createElement("div");
    root.innerHTML =
      '<a href="https://doi.org/10.5194/acp-26-3277-2026">https://doi.org/10.5194/acp-26-3277-2026</a>' +
      '<a href="https://doi.org/x"><em>https://doi.org/10.5194/acp-26-3277-2026</em></a>';
    addUrlBreaks(root);
    const once = root.innerHTML;
    addUrlBreaks(root);
    expect(root.innerHTML).toBe(once);
    expect(root.querySelectorAll("a")[1]?.querySelector("wbr")).toBeNull();
  });
});
