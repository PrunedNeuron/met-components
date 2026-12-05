import { afterEach, describe, expect, it } from "vitest";
import { scanDelimitedMathOnConnect } from "./delimiterMath";
import { renderDelimitedMath } from "./delimiterMathScan";

const flowTags = new Set(["met-text", "met-card-section"]);

function root(html: string): HTMLElement {
  const element = document.createElement("met-text");
  element.innerHTML = html;
  document.body.append(element);
  return element;
}

const maths = (element: Element) =>
  [...element.querySelectorAll("met-math")].map((math) => [
    math.getAttribute("tex"),
    math.hasAttribute("display"),
  ]);

afterEach(() => {
  document.body.replaceChildren();
});

describe("renderDelimitedMath", () => {
  it("wraps each delimited expression in a <met-math>, keeping the text around it", () => {
    const element = root(
      "<p>Let $x^2$ and <b>$$\\int f$$</b> cost $5 and $10.</p>",
    );
    renderDelimitedMath(element, flowTags);
    expect(maths(element)).toEqual([
      ["x^2", false],
      ["\\int f", true],
    ]);
    expect(element.textContent).toBe("Let  and  cost $5 and $10.");
  });

  it("leaves code, opted-out content, fallbacks and other components' light DOM alone", () => {
    const element = root(
      [
        "<code>$a$</code>",
        "<pre>$b$</pre>",
        "<span data-no-math>$c$</span>",
        '<span slot="met-fallback">$d$</span>',
        "<met-table><table><tr><td>$e$</td></tr></table></met-table>",
        "<met-card-section>$f$</met-card-section>",
      ].join(""),
    );
    renderDelimitedMath(element, flowTags);
    expect(maths(element)).toEqual([["f", false]]);
  });

  it("renders math in text added later", async () => {
    const element = root("<p>none</p>");
    renderDelimitedMath(element, flowTags);
    const added = document.createElement("p");
    added.textContent = "now $y$";
    element.append(added);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(maths(element)).toEqual([["y", false]]);
  });
});

describe("scanDelimitedMathOnConnect", () => {
  it("scans only prose components, and only text that may hold math", async () => {
    const prose = root("<p>$z$</p>");
    const table = root("<p>$t$</p>");
    scanDelimitedMathOnConnect(prose, {
      tag: "met-text",
      dokuwiki: { content: "flow", paragraph: "stack" },
    });
    scanDelimitedMathOnConnect(table, {
      tag: "met-table",
      dokuwiki: { content: "flow", paragraph: "stack" },
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(maths(prose)).toEqual([["z", false]]);
    expect(maths(table)).toEqual([]);
  });
});
