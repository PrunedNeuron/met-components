import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Card, type CardProps } from "./Card";

const PICTURE = `<picture slot="met-fallback">
  <source type="image/avif" srcset="a.avif 320w, b.avif 640w" sizes="auto, 50vw">
  <source type="image/webp" srcset="a.webp 320w, b.webp 640w" sizes="auto, 50vw">
  <img src="card.jpg" srcset="card-320.jpg 320w, card.jpg 1600w" sizes="auto, 50vw" width="1600" height="1000">
</picture>`;

function renderWithFallback(html: string, props: Partial<CardProps> = {}) {
  const host = document.createElement("div");
  host.innerHTML = html;
  const shadow = host.attachShadow({ mode: "open" });
  document.body.appendChild(host);
  render(<Card image="card.jpg" title="T" container={shadow} {...props} />, {
    container: shadow as unknown as HTMLElement,
  });
  return shadow;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Card with a server-rendered responsive fallback", () => {
  it("renders the server's sources, candidates and real size", () => {
    const shadow = renderWithFallback(PICTURE);
    const types = [...shadow.querySelectorAll("picture > source")].map((s) =>
      s.getAttribute("type"),
    );
    expect(types).toEqual(["image/avif", "image/webp"]);
    const img = shadow.querySelector("picture > img");
    expect(img?.getAttribute("srcset")).toBe(
      "card-320.jpg 320w, card.jpg 1600w",
    );
    expect(img?.getAttribute("width")).toBe("1600");
    expect(img?.getAttribute("height")).toBe("1000");
  });

  it("keeps `auto` while lazy and drops it from the image and every source when eager", () => {
    const lazy = renderWithFallback(PICTURE, { loading: "lazy" });
    expect(lazy.querySelector("picture > img")?.getAttribute("sizes")).toBe(
      "auto, 50vw",
    );
    const eager = renderWithFallback(PICTURE, { loading: "eager" });
    const sizes = [
      ...eager.querySelectorAll("picture > source, picture > img"),
    ].map((el) => el.getAttribute("sizes"));
    expect(sizes).toEqual(["50vw", "50vw", "50vw"]);
  });

  it("is a plain <img> for another image or without server sources", () => {
    const other = renderWithFallback(PICTURE, { image: "other.jpg" });
    expect(other.querySelector("picture")).toBeNull();
    expect(other.querySelector("img")?.getAttribute("srcset")).toBeNull();
  });
});
