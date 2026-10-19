import { describe, expect, it, vi } from "vitest";
import { compile } from "../model/compile";
import { parseDokuWiki } from "../model/parse";
import { mountHNodes } from "./mountHNodes";

function nodesOf(markup: string) {
  const parsed = parseDokuWiki(markup);
  if (!parsed.ok) throw new Error("parse failed");
  return compile(parsed.doc).nodes;
}

describe("mountHNodes (live preview)", () => {
  it("builds DOM without innerHTML, so markup in text stays text", () => {
    const host = document.createElement("div");
    const spy = vi.spyOn(Element.prototype, "innerHTML", "set");
    mountHNodes(
      host,
      nodesOf(
        '<met figure src="a.png">Text <img src=x onerror="alert(1)"> end</met>',
      ),
      null,
    );
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    // The figure's own fallback image is the only <img>; the caption's
    // markup stayed text.
    expect(
      [...host.querySelectorAll("img")].map((img) => img.getAttribute("slot")),
    ).toEqual(["met-fallback"]);
    expect(host.querySelector("img[onerror]")).toBeNull();
    expect(host.querySelector('span[slot="caption"]')?.textContent).toContain(
      '<img src=x onerror="alert(1)">',
    );
  });

  it("patches attributes on the same element instances when only attributes change", () => {
    const host = document.createElement("div");
    const first = mountHNodes(
      host,
      nodesOf(
        '<met carousel label="A">\n<met carousel-slide src="a.png" title="One"></met>\n</met>',
      ),
      null,
    );
    const carousel = host.querySelector("met-carousel");
    const slide = host.querySelector("met-carousel-slide");
    mountHNodes(
      host,
      nodesOf(
        '<met carousel label="B">\n<met carousel-slide src="a.png" title="Two"></met>\n</met>',
      ),
      first,
    );
    expect(host.querySelector("met-carousel")).toBe(carousel);
    expect(host.querySelector("met-carousel-slide")).toBe(slide);
    expect(carousel?.getAttribute("label")).toBe("B");
    expect(slide?.getAttribute("title")).toBe("Two");
  });

  it("replaces a custom element whose own children change shape", () => {
    const host = document.createElement("div");
    const first = mountHNodes(
      host,
      nodesOf('<met carousel>\n<met carousel-slide src="a.png"></met>\n</met>'),
      null,
    );
    const carousel = host.querySelector("met-carousel");
    mountHNodes(
      host,
      nodesOf(
        '<met carousel>\n<met carousel-slide src="a.png"></met>\n<met carousel-slide src="b.png"></met>\n</met>',
      ),
      first,
    );
    expect(host.querySelector("met-carousel")).not.toBe(carousel);
    expect(host.querySelectorAll("met-carousel-slide")).toHaveLength(2);
  });

  it("inserts the <tbody> the HTML parser would, so the DOM matches a real page", () => {
    const host = document.createElement("div");
    mountHNodes(host, nodesOf("^ A ^ B ^\n| 1 | 2 |"), null);
    expect(host.querySelector("table > tbody > tr")).not.toBeNull();
  });

  it("only touches attributes it authored, never ones a component added itself", () => {
    const host = document.createElement("div");
    const first = mountHNodes(
      host,
      nodesOf('<met figure src="a.png" title="A">'),
      null,
    );
    const fig = host.querySelector("met-figure") as HTMLElement;
    fig.setAttribute("data-component-state", "x");
    mountHNodes(host, nodesOf('<met figure src="a.png" title="B">'), first);
    expect(fig.getAttribute("data-component-state")).toBe("x");
    expect(fig.getAttribute("title")).toBe("B");
  });
});
