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
      "<strong>Table 1.</strong> Peak <em>values</em>",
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

  it("resolves striping from the parsed boolean, whatever the false spelling", () => {
    const striped = (attrs: Record<string, string>) =>
      mount(attrs).getAttribute("data-met-striped");
    expect(striped({})).toBe("false");
    expect(striped({ striped: "" })).toBe("true");
    expect(striped({ variant: "bands" })).toBe("true");
    for (const off of ["false", "no", "0", "False"]) {
      expect(striped({ variant: "bands", striped: off })).toBe("false");
    }
  });

  it("re-enhances rows added to an already-enhanced table, ignoring unrelated edits", async () => {
    const el = mount({ "column-align": "left right" });
    const tbody = el.querySelector("table") as HTMLTableElement;
    const row = tbody.insertRow();
    row.insertCell().textContent = "x";
    row.insertCell().textContent = "y";
    await vi.waitFor(() =>
      expect(row.cells[1]?.getAttribute("data-met-align")).toBe("right"),
    );
    expect(typesetMath).toHaveBeenCalledTimes(2);

    typesetMath.mockClear();
    row.cells[0]?.append(document.createElement("span"));
    await new Promise((r) => setTimeout(r, 20));
    expect(typesetMath).not.toHaveBeenCalled();
  });

  it("keeps the scroll frame observed after being detached and re-attached", () => {
    const observed: Element[] = [];
    const Original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      observe(target: Element) {
        observed.push(target);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const el = mount();
      const frame = el.querySelector(".met-table__frame");
      el.remove();
      observed.length = 0;
      document.body.appendChild(el);
      expect(observed).toContain(frame);
    } finally {
      globalThis.ResizeObserver = Original;
    }
  });

  it("joins a title without closing punctuation to the caption with a colon", () => {
    const el = mount({ title: "Results", caption: "Peak" });
    expect(el.querySelector(".met-table__caption")?.innerHTML).toBe(
      "<strong>Results</strong>: Peak",
    );
  });

  it("enhances a table that arrives later inside an existing wrapper", async () => {
    const el = document.createElement("met-table");
    el.setAttribute("caption", "Late");
    el.innerHTML = '<div class="table"></div>';
    document.body.appendChild(el);
    const wrapper = el.querySelector(".table") as HTMLElement;
    expect(el.querySelector(".met-table__caption")).toBeNull();

    wrapper.innerHTML = "<table><tr><td>1</td></tr></table>";
    await vi.waitFor(() =>
      expect(el.querySelector(".met-table__caption")?.textContent).toBe("Late"),
    );
    expect(wrapper.classList.contains("met-table__frame")).toBe(true);
  });

  it("re-enhances a table replaced inside its frame", async () => {
    const el = mount({ "column-align": "left right" });
    const frame = el.querySelector(".met-table__frame") as HTMLElement;
    const oldTable = frame.querySelector("table") as HTMLTableElement;
    typesetMath.mockClear();

    const next = document.createElement("table");
    next.innerHTML = "<tr><td>a</td><td>b</td></tr>";
    frame.replaceChildren(next);

    await vi.waitFor(() =>
      expect(next.rows[0]?.cells[1]?.getAttribute("data-met-align")).toBe(
        "right",
      ),
    );
    expect(next.classList.contains("met-table__table")).toBe(true);
    expect(el.querySelector("table")).toBe(next);
    expect(oldTable.isConnected).toBe(false);
    expect(typesetMath).toHaveBeenCalledTimes(1);
  });

  it("drops the stale aria-labelledby when the caption is removed from an overflowing frame", () => {
    const el = mount({ caption: "Peak" });
    const frame = el.querySelector(".met-table__frame") as HTMLElement;
    // jsdom has no layout: fake an overflowing frame.
    Object.defineProperty(frame, "scrollWidth", { value: 500 });
    Object.defineProperty(frame, "clientWidth", { value: 100 });
    el.setAttribute("title", "x");
    expect(frame.getAttribute("aria-labelledby")).toMatch(/met-table-caption/);

    el.removeAttribute("caption");
    el.removeAttribute("title");
    expect(el.querySelector(".met-table__caption")).toBeNull();
    expect(frame.hasAttribute("aria-labelledby")).toBe(false);
    expect(frame.getAttribute("aria-label")).toBe("Scrollable table");
  });

  it("re-typesets a cell whose text gains math delimiters, but ignores edits inside typeset output", async () => {
    const el = mount();
    const cell = el.querySelector("td") as HTMLTableCellElement;
    typesetMath.mockClear();

    cell.textContent = "$x$";
    await vi.waitFor(() => expect(typesetMath).toHaveBeenCalledTimes(1));

    // What MathJax/KaTeX do to a cell: add typeset output, then touch it.
    typesetMath.mockClear();
    const math = document.createElement("mjx-container");
    cell.append(math);
    math.append(document.createTextNode("$not-authored$"));
    (math.firstChild as Text).data = "$still-not-authored$";
    await new Promise((r) => setTimeout(r, 20));
    expect(typesetMath).not.toHaveBeenCalled();

    // Plain text edits without delimiters do not retrigger either.
    (cell.firstChild as Text).data = "no math";
    await new Promise((r) => setTimeout(r, 20));
    expect(typesetMath).not.toHaveBeenCalled();
  });

  it("typesets again after being detached and re-attached", () => {
    const el = mount();
    expect(typesetMath).toHaveBeenCalledTimes(1);
    el.remove();
    typesetMath.mockClear();
    document.body.appendChild(el);
    expect(typesetMath).toHaveBeenCalledTimes(1);
  });

  it("removes a generated wrapper and its accessibility state when the table is removed", async () => {
    const el = mount({ caption: "c" }, "<table><tr><td>x</td></tr></table>");
    const frame = el.querySelector(".met-table__frame") as HTMLElement;
    Object.defineProperty(frame, "scrollWidth", { value: 500 });
    Object.defineProperty(frame, "clientWidth", { value: 100 });
    el.setAttribute("title", "t");
    expect(frame.getAttribute("role")).toBe("region");

    el.querySelector("table")?.remove();
    await vi.waitFor(() =>
      expect(el.querySelector(".met-table__frame")).toBeNull(),
    );
    expect(frame.isConnected).toBe(false);
    expect(frame.hasAttribute("tabindex")).toBe(false);
    expect(el.querySelector(".met-table__caption")).toBeNull();

    // A later table is framed exactly once.
    el.insertAdjacentHTML("beforeend", "<table><tr><td>y</td></tr></table>");
    await vi.waitFor(() =>
      expect(el.querySelectorAll(".met-table__frame")).toHaveLength(1),
    );
  });

  it("keeps DokuWiki's own wrapper when its table is removed, clearing its accessibility state", async () => {
    const el = mount({ caption: "c" });
    const wrapper = el.querySelector(".met-table__frame") as HTMLElement;
    Object.defineProperty(wrapper, "scrollWidth", { value: 500 });
    Object.defineProperty(wrapper, "clientWidth", { value: 100 });
    el.setAttribute("title", "t");
    expect(wrapper.getAttribute("role")).toBe("region");

    wrapper.querySelector("table")?.remove();
    await vi.waitFor(() => expect(wrapper.hasAttribute("role")).toBe(false));
    expect(wrapper.isConnected).toBe(true);
    expect(wrapper.hasAttribute("tabindex")).toBe(false);
  });
});
