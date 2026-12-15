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
  document.head.querySelector('meta[name="met-math-delimiters"]')?.remove();
});

const FLOW = {
  tag: "met-text",
  dokuwiki: { content: "flow", paragraph: "stack" },
} as const;
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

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

  it("honors data-no-math on the component itself and on regions around it", async () => {
    const own = root("<p>$a$</p>");
    own.setAttribute("data-no-math", "");
    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-no-math", "");
    const inner = document.createElement("met-text");
    inner.innerHTML = "<p>$b$</p>";
    wrapper.append(inner);
    document.body.append(wrapper);
    const plain = root("<p>$c$</p>");
    for (const host of [own, inner, plain])
      scanDelimitedMathOnConnect(host, FLOW);
    await settle();
    expect(maths(own)).toEqual([]);
    expect(maths(inner)).toEqual([]);
    expect(maths(plain)).toEqual([["c", false]]);
    // The scanner checks the same boundary when called directly.
    renderDelimitedMath(own, flowTags);
    expect(maths(own)).toEqual([]);
  });

  it("does nothing on a page whose plugin setting turns delimiter math off", async () => {
    const meta = document.createElement("meta");
    meta.name = "met-math-delimiters";
    meta.content = "off";
    document.head.append(meta);
    const host = root("<p>$d$</p>");
    scanDelimitedMathOnConnect(host, FLOW);
    await settle();
    expect(maths(host)).toEqual([]);
  });

  it("scans a leaf component's body caption, also inside a prose component", async () => {
    const FIGURE = {
      tag: "met-figure",
      dokuwiki: { content: "leaf", paragraph: "block" },
    } as const;
    const standalone = document.createElement("met-figure");
    standalone.innerHTML =
      '<span slot="met-fallback">$no$</span><span slot="caption">Flux $\\Phi$</span>';
    const noCaption = document.createElement("met-figure");
    noCaption.innerHTML = "<span>$x$</span>";
    const section = document.createElement("met-text");
    const nested = document.createElement("met-figure");
    nested.innerHTML = '<span slot="caption">Area $A$</span>';
    section.append(nested);
    document.body.append(standalone, noCaption, section);
    scanDelimitedMathOnConnect(standalone, FIGURE);
    scanDelimitedMathOnConnect(noCaption, FIGURE);
    scanDelimitedMathOnConnect(section, FLOW);
    scanDelimitedMathOnConnect(nested, FIGURE);
    await settle();
    expect(maths(standalone)).toEqual([["\\Phi", false]]);
    expect(maths(noCaption)).toEqual([]);
    expect(maths(nested)).toEqual([["A", false]]);
  });
});

it("observes initially plain prose and respects exclusions on updates", async () => {
  const el = root("<span data-no-math>pending</span>");
  scanDelimitedMathOnConnect(el, FLOW);
  await settle();
  const span = el.querySelector("span");
  if (!span) throw new Error("Missing span");
  span.textContent = "$x$";
  await settle();
  expect(maths(el)).toEqual([]);
  span.removeAttribute("data-no-math");
  await settle();
  expect(maths(el)).toEqual([["x", false]]);
});

it("rechecks nested owners when their ancestor becomes eligible", async () => {
  const outer = root("<div data-no-math><met-text>$x$</met-text></div>");
  const inner = outer.querySelector<HTMLElement>("met-text");
  if (!inner) throw new Error("Missing inner component");
  scanDelimitedMathOnConnect(outer, FLOW);
  scanDelimitedMathOnConnect(inner, FLOW);
  await settle();
  expect(maths(inner)).toEqual([]);
  inner.parentElement?.removeAttribute("data-no-math");
  await settle();
  expect(maths(inner)).toEqual([["x", false]]);
});
