import { afterEach, describe, expect, it, vi } from "vitest";

const typesetMath = vi.fn();
vi.mock("../../shared/RichCaption", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/RichCaption")>()),
  typesetMath: (...args: unknown[]) => typesetMath(...args),
  postProcess: vi.fn(),
}));

import "./Table.element";

const GROUPED = `<div class="table"><table class="inline">
<tr><th rowspan="2">Scenario</th><th colspan="2">Group</th></tr>
<tr><th>a</th><th>b</th></tr>
<tr><td>Run</td><td>1</td><td>2</td></tr>
</table></div>`;

function mount(attrs: Record<string, string> = {}, html = GROUPED) {
  const el = document.createElement("met-table");
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

describe("<met-table>", () => {
  afterEach(() => {
    document.body.replaceChildren();
    typesetMath.mockClear();
  });

  it("registers, attaches no shadow root and keeps real table semantics", () => {
    expect(customElements.get("met-table")).toBeDefined();
    const el = mount();
    expect(el.shadowRoot).toBeNull();
    expect(el.querySelectorAll("table")).toHaveLength(1);
    expect(el.querySelector("th[rowspan='2']")).not.toBeNull();
    expect(el.querySelector("th[colspan='2']")).not.toBeNull();
    expect(el.querySelectorAll("td")).toHaveLength(3);
  });

  it("reuses DokuWiki's div.table as the scroll frame, or wraps a bare table", () => {
    const wrapped = mount();
    const frame = wrapped.querySelector("table")?.parentElement;
    expect(frame?.className).toContain("table");
    expect(frame?.classList.contains("met-table__frame")).toBe(true);

    const bare = mount({}, "<table><tr><td>x</td></tr></table>");
    const bareFrame = bare.querySelector("table")?.parentElement;
    expect(bareFrame?.tagName).toBe("DIV");
    expect(bareFrame?.classList.contains("met-table__frame")).toBe(true);
    expect(bareFrame?.parentElement).toBe(bare);
  });

  it("generates a caption sibling of the frame, below by default, above on request", () => {
    const el = mount({ title: "Table 1.", caption: "Peak <em>values</em>" });
    const frame = el.querySelector(".met-table__frame");
    const caption = el.querySelector(".met-table__caption");
    expect(caption?.innerHTML).toBe(
      "<strong>Table 1.</strong>: Peak <em>values</em>",
    );
    expect(frame?.nextElementSibling).toBe(caption);
    expect(caption?.parentElement).toBe(frame?.parentElement);
    expect(el.querySelector("table")?.getAttribute("aria-labelledby")).toBe(
      caption?.id,
    );

    el.setAttribute("caption-position", "top");
    expect(caption?.nextElementSibling).toBe(frame);
  });

  it("sanitizes caption markup and removes the caption when cleared", () => {
    const el = mount({
      caption: "ok<img src=x onerror=alert(1)><script>1</script>",
    });
    const caption = el.querySelector(".met-table__caption");
    expect(caption?.innerHTML).not.toContain("onerror");
    expect(caption?.innerHTML).not.toContain("script");

    el.removeAttribute("caption");
    expect(el.querySelector(".met-table__caption")).toBeNull();
    expect(el.querySelector("table")?.hasAttribute("aria-labelledby")).toBe(
      false,
    );
  });

  it("maps explicit props to private custom properties and ignores invalid ones", () => {
    const el = mount({
      width: "fit",
      "max-width": "800",
      "border-color": "#ff0000",
      "border-width": "3",
      radius: "0",
      shadow: "strong",
      background: "url(javascript:alert(1))",
      "header-background": "rgb(1, 2, 3)",
    });
    const get = (n: string) =>
      el.style.getPropertyValue(`--met-table-${n}-attr`);
    expect(get("width")).toBe("fit-content");
    expect(get("max-width")).toBe("800px");
    expect(get("border-width")).toBe("3px");
    expect(get("radius")).toBe("0px");
    expect(get("shadow")).toContain("rgba");
    expect(get("background")).toBe("");

    el.setAttribute("width", "50%");
    expect(get("width")).toBe("50%");
    el.setAttribute("width", "300");
    expect(get("width")).toBe("300px");
    el.setAttribute("width", "bogus");
    expect(get("width")).toBe("");
    el.setAttribute("max-width", "-4");
    expect(get("max-width")).toBe("");
  });

  it("builds a colgroup from column-widths", () => {
    const el = mount({ "column-widths": "12rem - 80" });
    const cols = [...el.querySelectorAll("colgroup[data-met-generated] > col")];
    expect(cols.map((c) => (c as HTMLElement).style.width)).toEqual([
      "12rem",
      "",
      "80px",
    ]);
    el.removeAttribute("column-widths");
    expect(el.querySelector("colgroup")).toBeNull();
  });

  it("aligns columns across rowspan/colspan, skipping group headers and classed cells", () => {
    const el = mount(
      { "column-align": "left center right" },
      `<table>
<tr><th rowspan="2">S</th><th colspan="2">G</th></tr>
<tr><th>a</th><th>b</th></tr>
<tr><td>R</td><td class="leftalign">1</td><td>2</td></tr></table>`,
    );
    const align = (sel: string) =>
      el.querySelector(sel)?.getAttribute("data-met-align");
    expect(align("tr:nth-child(1) > th:nth-child(1)")).toBe("left");
    expect(align("tr:nth-child(1) > th:nth-child(2)")).toBeNull();
    expect(align("tr:nth-child(2) > th:nth-child(1)")).toBe("center");
    expect(align("tr:nth-child(2) > th:nth-child(2)")).toBe("right");
    expect(align("tr:nth-child(3) > td:nth-child(2)")).toBeNull();
    expect(align("tr:nth-child(3) > td:nth-child(3)")).toBe("right");
  });

  it("typesets cell math once per table", () => {
    const el = mount();
    expect(typesetMath).toHaveBeenCalledTimes(1);
    el.setAttribute("variant", "grid");
    el.setAttribute("caption", "x");
    expect(typesetMath).toHaveBeenCalledTimes(1);
  });

  it("enhances a table that arrives after the element connected", async () => {
    const el = document.createElement("met-table");
    el.setAttribute("caption", "Late");
    document.body.appendChild(el);
    expect(el.querySelector(".met-table__caption")).toBeNull();

    el.innerHTML = GROUPED;
    await vi.waitFor(() =>
      expect(el.querySelector(".met-table__caption")?.textContent).toBe("Late"),
    );
  });

  it("exposes typed properties that reflect to attributes", () => {
    const el = mount({
      striped: "",
      density: "compact",
      radius: "8",
    }) as HTMLElement & Record<string, unknown>;
    expect(el.striped).toBe(true);
    expect(el.density).toBe("compact");
    expect(el.radius).toBe(8);
    el.variant = "bands";
    expect(el.getAttribute("variant")).toBe("bands");
  });

  it("never hides its table when no animation is requested or an invalid one is given", () => {
    const el = mount({ "load-animation": "bogus" });
    expect(el.style.opacity).toBe("");
  });
});
