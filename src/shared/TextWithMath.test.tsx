import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Card } from "../components/card/Card";
import { TextWithMath } from "./TextWithMath";

// The element itself is loaded lazily and is not under test here.
const loadMath = vi.hoisted(() => vi.fn());
vi.mock("../components/math/Math.element", () => {
  loadMath();
  return {};
});

describe("TextWithMath", () => {
  it("renders delimited math as <met-math>, loads the element and keeps everything else as text", async () => {
    const { container } = render(
      <TextWithMath text={"Flux $\\Phi$, $$E$$ costs $5 <b>x</b>"} />,
    );
    const maths = [...container.querySelectorAll("met-math")].map((m) => [
      m.getAttribute("tex"),
      m.hasAttribute("display"),
    ]);
    expect(maths).toEqual([
      ["\\Phi", false],
      ["E", true],
    ]);
    expect(container.querySelector("b")).toBeNull();
    await vi.waitFor(() => expect(loadMath).toHaveBeenCalled());
    expect(container.textContent).toBe("Flux ,  costs $5 <b>x</b>");
  });

  it("renders math in a card's title and subtitle", () => {
    const { container } = render(
      <Card title={"Ratio $\\gamma$"} subtitle="Plain $5 text" />,
    );
    expect(
      container.querySelector(".met-card__title met-math")?.getAttribute("tex"),
    ).toBe("\\gamma");
    expect(container.querySelector(".met-card__subtitle")?.innerHTML).toBe(
      "Plain $5 text",
    );
  });

  it("leaves the text alone when the page turns delimiter math off", () => {
    const meta = document.createElement("meta");
    meta.name = "met-math-delimiters";
    meta.content = "off";
    document.head.append(meta);
    try {
      const { container } = render(<TextWithMath text="Ratio $x$" />);
      expect(container.querySelector("met-math")).toBeNull();
      expect(container.textContent).toBe("Ratio $x$");
    } finally {
      meta.remove();
    }
  });
});
