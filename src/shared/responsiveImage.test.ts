import { describe, expect, it } from "vitest";
import { readFallbackImage, resolveSizes } from "./responsiveImage";

const host = (html: string): HTMLElement => {
  const el = document.createElement("met-figure");
  el.innerHTML = html;
  return el;
};

const PICTURE = `<picture slot="met-fallback">
  <source type="image/avif" srcset="a.avif 320w, b.avif 640w" sizes="auto, 100vw">
  <source type="image/webp" srcset="a.webp 320w" sizes="auto, 100vw">
  <img src="/x.jpg" srcset="/x-320.jpg 320w, /x.jpg 1600w" sizes="auto, 100vw" width="1600" height="900">
</picture>`;

describe("readFallbackImage", () => {
  it("reads sources, candidates and dimensions from a server <picture>", () => {
    expect(readFallbackImage(host(PICTURE), "/x.jpg")).toEqual({
      sources: [
        {
          type: "image/avif",
          srcset: "a.avif 320w, b.avif 640w",
          sizes: "auto, 100vw",
        },
        { type: "image/webp", srcset: "a.webp 320w", sizes: "auto, 100vw" },
      ],
      srcset: "/x-320.jpg 320w, /x.jpg 1600w",
      sizes: "auto, 100vw",
      width: 1600,
      height: 900,
    });
  });

  it("reads a bare <img> fallback with no sources", () => {
    const data = readFallbackImage(
      host('<img slot="met-fallback" src="/x.jpg" srcset="/x.jpg 1w">'),
      "/x.jpg",
    );
    expect(data?.sources).toEqual([]);
    expect(data?.srcset).toBe("/x.jpg 1w");
  });

  it("never lends another image's candidates to a changed src", () => {
    expect(readFallbackImage(host(PICTURE), "/other.jpg")).toBeUndefined();
  });

  it("ignores nested pictures and a missing fallback", () => {
    expect(
      readFallbackImage(
        host("<div><picture><img src='/x.jpg'></picture></div>"),
        "/x.jpg",
      ),
    ).toBeUndefined();
    expect(readFallbackImage(undefined, "/x.jpg")).toBeUndefined();
    expect(readFallbackImage(host(PICTURE), "")).toBeUndefined();
  });
});

describe("resolveSizes", () => {
  it("keeps `auto` for lazy images and strips it for eager ones", () => {
    expect(resolveSizes("auto, 100vw", true)).toBe("auto, 100vw");
    expect(resolveSizes("auto, 100vw", false)).toBe("100vw");
    expect(resolveSizes("auto", false)).toBeUndefined();
    expect(resolveSizes(undefined, false)).toBeUndefined();
    expect(resolveSizes("(min-width: 40rem) 50vw, 100vw", false)).toBe(
      "(min-width: 40rem) 50vw, 100vw",
    );
  });
});
