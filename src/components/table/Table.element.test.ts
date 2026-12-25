import { waitFor } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";

const typesetMath = vi.fn();
vi.mock("../../shared/richTextCore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/richTextCore")>()),
  enhanceRichDom: (...args: unknown[]) => typesetMath(...args),
  postProcess: vi.fn(),
}));

import DOMPurify from "dompurify";
import { loadRichCore, mapGrid } from "./Table.element";

const GROUPED = `<div class="table"><table class="inline">
<tr><th rowspan="2">Scenario</th><th colspan="2">Group</th></tr>
<tr><th>a</th><th>b</th></tr>
<tr><td>Run $x$</td><td>1</td><td>2</td></tr>
</table></div>`;

function mount(attrs: Record<string, string> = {}, html = GROUPED) {
  const el = document.createElement("met-table");
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

describe("<met-table>", () => {
  // The rich-text pipeline is loaded on demand; load it once up front so
  // caption and typesetting assertions below can stay synchronous.
  beforeAll(async () => {
    await loadRichCore();
  });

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

  it("builds one shell and reuses DokuWiki's div.table as the scroller, or wraps a bare table", () => {
    const wrapped = mount();
    const scroller = wrapped.querySelector("table")?.parentElement;
    expect(scroller?.tagName).toBe("DIV");
    expect(scroller?.hasAttribute("data-met-generated")).toBe(false);
    expect(scroller?.classList.contains("met-table__scroll")).toBe(true);
    // met-table > shell > scroll-wrap > scroller (the DokuWiki div.table)
    expect(scroller?.parentElement?.className).toBe("met-table__scroll-wrap");
    expect(scroller?.parentElement?.parentElement?.className).toBe(
      "met-table__shell",
    );
    expect(scroller?.parentElement?.parentElement?.parentElement).toBe(wrapped);
    expect(wrapped.children).toHaveLength(1);

    const bare = mount({}, "<table><tr><td>x</td></tr></table>");
    const bareScroller = bare.querySelector("table")?.parentElement;
    expect(bareScroller?.tagName).toBe("DIV");
    expect(bareScroller?.classList.contains("met-table__scroll")).toBe(true);
    expect(bareScroller?.hasAttribute("data-met-generated")).toBe(true);
    expect(bareScroller?.parentElement?.className).toBe(
      "met-table__scroll-wrap",
    );
  });

  it("generates the caption inside the shell, below by default, above on request", () => {
    const el = mount({ title: "Table 1.", caption: "Peak <em>values</em>" });
    const shell = el.querySelector(".met-table__shell");
    const wrap = el.querySelector(".met-table__scroll-wrap");
    const caption = el.querySelector(".met-table__caption");
    expect(caption?.innerHTML).toBe(
      "<strong>Table 1.</strong> Peak <em>values</em>",
    );
    expect(caption?.parentElement).toBe(shell);
    expect(wrap?.nextElementSibling).toBe(caption);
    expect(el.querySelector("table")?.getAttribute("aria-labelledby")).toBe(
      caption?.id,
    );

    el.setAttribute("caption-position", "top");
    expect(caption?.nextElementSibling).toBe(wrap);
    expect(caption?.parentElement).toBe(shell);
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
    // width="fit" is the CSS default (table.css), not an inline value.
    expect(get("width")).toBe("");
    expect(get("max-width")).toBe("800px");
    expect(get("border-width")).toBe("3px");
    expect(get("radius")).toBe("0px");
    expect(get("shadow")).toContain("rgba");
    expect(get("background")).toBe("");

    el.setAttribute("width", "50%");
    expect(get("width")).toBe("50%");
    el.setAttribute("width", "300");
    expect(get("width")).toBe("300px");
    // An unusable width falls back to the default: shrink to content.
    el.setAttribute("width", "bogus");
    expect(get("width")).toBe("");
    expect(el.hasAttribute("data-met-fit")).toBe(true);
    el.setAttribute("width", "full");
    expect(get("width")).toBe("");
    el.setAttribute("padding", "lg");
    expect(get("inset")).toBe("24px");
    el.setAttribute("padding", "12");
    expect(get("inset")).toBe("12px");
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
    el.setAttribute("variant", "matrix");
    el.setAttribute("caption", "x");
    expect(typesetMath).toHaveBeenCalledTimes(1);
  });

  it("enhances a table that arrives after the element connected", async () => {
    const el = document.createElement("met-table");
    el.setAttribute("caption", "Late");
    document.body.appendChild(el);
    expect(el.querySelector(".met-table__caption")).toBeNull();

    el.innerHTML = GROUPED;
    await waitFor(() =>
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
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const el = mount({ "load-animation": "bogus" });
    expect(el.style.opacity).toBe("");

    expect(warn.mock.calls).toEqual([
      [
        '<met-table>: load-animation="bogus" is not a recognized value (expected one of: none, fade, fade-up, fade-scale, zoom-in). The default is used instead.',
      ],
    ]);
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
    await waitFor(() =>
      expect(row.cells[1]?.getAttribute("data-met-align")).toBe("right"),
    );
    expect(typesetMath).toHaveBeenCalledTimes(2);

    typesetMath.mockClear();
    row.cells[0]?.append(document.createElement("span"));
    await Promise.resolve();
    expect(typesetMath).not.toHaveBeenCalled();
  });

  it("keeps the scroll region observed after being detached and re-attached", () => {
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
      const scroller = el.querySelector(".met-table__scroll");
      el.remove();
      observed.length = 0;
      document.body.appendChild(el);
      expect(observed).toContain(scroller);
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
    await waitFor(() =>
      expect(el.querySelector(".met-table__caption")?.textContent).toBe("Late"),
    );
    expect(wrapper.classList.contains("met-table__scroll")).toBe(true);
    expect(wrapper.parentElement?.className).toBe("met-table__scroll-wrap");
  });

  it("re-enhances a table replaced inside its frame", async () => {
    const el = mount({ "column-align": "left right" });
    const frame = el.querySelector(".met-table__scroll") as HTMLElement;
    const oldTable = frame.querySelector("table") as HTMLTableElement;
    typesetMath.mockClear();

    const next = document.createElement("table");
    next.innerHTML = "<tr><td>$a$</td><td>b</td></tr>";
    frame.replaceChildren(next);

    await waitFor(() =>
      expect(next.rows[0]?.cells[1]?.getAttribute("data-met-align")).toBe(
        "right",
      ),
    );
    expect(next.classList.contains("met-table__data")).toBe(true);
    expect(el.querySelector("table")).toBe(next);
    expect(oldTable.isConnected).toBe(false);
    expect(typesetMath).toHaveBeenCalledTimes(1);
  });

  it("makes a table that only scrolls down (max-height) reachable from the keyboard", () => {
    const el = mount({ "max-height": "200" });
    const frame = el.querySelector(".met-table__scroll") as HTMLElement;
    expect(frame.hasAttribute("tabindex")).toBe(false);
    Object.defineProperty(frame, "scrollHeight", { value: 900 });
    Object.defineProperty(frame, "clientHeight", { value: 200 });
    el.setAttribute("scroll-label", "Stations");
    expect(frame.getAttribute("tabindex")).toBe("0");
    expect(frame.getAttribute("role")).toBe("region");
    expect(frame.getAttribute("aria-label")).toBe("Stations");
  });

  it("drops the stale aria-labelledby when the caption is removed from an overflowing frame", () => {
    const el = mount({ caption: "Peak" });
    const frame = el.querySelector(".met-table__scroll") as HTMLElement;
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
    await waitFor(() => expect(typesetMath).toHaveBeenCalledTimes(1));

    // What MathJax/KaTeX do to a cell: add typeset output, then touch it.
    typesetMath.mockClear();
    const math = document.createElement("mjx-container");
    cell.append(math);
    math.append(document.createTextNode("$not-authored$"));
    (math.firstChild as Text).data = "$still-not-authored$";
    await Promise.resolve();
    expect(typesetMath).not.toHaveBeenCalled();

    // Plain text edits without delimiters do not retrigger either.
    (cell.firstChild as Text).data = "no math";
    await Promise.resolve();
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
    const frame = el.querySelector(".met-table__scroll") as HTMLElement;
    Object.defineProperty(frame, "scrollWidth", { value: 500 });
    Object.defineProperty(frame, "clientWidth", { value: 100 });
    el.setAttribute("title", "t");
    expect(frame.getAttribute("role")).toBe("region");

    el.querySelector("table")?.remove();
    await waitFor(() =>
      expect(el.querySelector(".met-table__shell")).toBeNull(),
    );
    expect(frame.isConnected).toBe(false);
    expect(frame.hasAttribute("tabindex")).toBe(false);
    expect(el.querySelector(".met-table__caption")).toBeNull();

    // A later table is framed exactly once.
    el.insertAdjacentHTML("beforeend", "<table><tr><td>y</td></tr></table>");
    await waitFor(() =>
      expect(el.querySelectorAll(".met-table__scroll")).toHaveLength(1),
    );
    expect(el.querySelectorAll(".met-table__shell")).toHaveLength(1);
  });

  it("keeps DokuWiki's own wrapper when its table is removed, clearing its accessibility state", async () => {
    const el = mount({ caption: "c" });
    const wrapper = el.querySelector(".met-table__scroll") as HTMLElement;
    Object.defineProperty(wrapper, "scrollWidth", { value: 500 });
    Object.defineProperty(wrapper, "clientWidth", { value: 100 });
    el.setAttribute("title", "t");
    expect(wrapper.getAttribute("role")).toBe("region");

    wrapper.querySelector("table")?.remove();
    await waitFor(() => expect(wrapper.hasAttribute("role")).toBe(false));
    expect(wrapper.isConnected).toBe(true);
    expect(wrapper.hasAttribute("tabindex")).toBe(false);
    // The shell is gone and DokuWiki's wrapper is a plain host child again.
    expect(el.querySelector(".met-table__shell")).toBeNull();
    expect(wrapper.parentElement).toBe(el);
    expect(wrapper.classList.contains("met-table__scroll")).toBe(false);
  });

  it("reuses whatever single wrapper the template left, whatever its class", () => {
    // Bootstrap3 rewrites `div.table` to `div.-responsive` and adds table classes.
    const html = `<div class="-responsive"><table class="inline table table-striped table-condensed"><tr><th>A</th></tr><tr><td>1</td></tr></table></div>`;
    const el = mount({}, html);
    const wrappers = el.querySelectorAll(".met-table__scroll");
    expect(wrappers).toHaveLength(1);
    const scroller = wrappers[0] as HTMLElement;
    expect(scroller.classList.contains("-responsive")).toBe(true);
    expect(scroller.hasAttribute("data-met-generated")).toBe(false);
    expect(el.querySelectorAll("div")).toHaveLength(2); // wrap, template wrapper (the shell is a <figure>)
    // A wrapper with other content is not a scroll region: the table gets its own.
    const shared = mount(
      {},
      `<div class="x"><p>note</p><table><tr><td>1</td></tr></table></div>`,
    );
    const own = shared.querySelector("table")?.parentElement;
    expect(own?.hasAttribute("data-met-generated")).toBe(true);
    expect(shared.querySelector("p")?.parentElement?.className).toBe("x");
  });

  it("drops only framework table presentation classes, from the table and a reused wrapper", () => {
    const html = `<div class="table table-responsive keep-me"><table class="inline table table-striped table-condensed sortable"><tr><td>1</td></tr></table></div>`;
    const el = mount({}, html);
    const table = el.querySelector("table") as HTMLElement;
    expect([...table.classList].sort()).toEqual(
      ["inline", "met-table__data", "sortable"].sort(),
    );
    const scroller = table.parentElement as HTMLElement;
    expect([...scroller.classList].sort()).toEqual(
      ["keep-me", "met-table__scroll"].sort(),
    );
    // A generated wrapper is ours and never touched.
    const bare = mount({}, '<table class="table"><tr><td>1</td></tr></table>');
    expect(bare.querySelector("table")?.classList.contains("table")).toBe(
      false,
    );
  });

  it("normalizes a table that is replaced later inside the same wrapper", async () => {
    const el = mount(
      {},
      '<div class="-responsive"><table class="inline"><tr><td>1</td></tr></table></div>',
    );
    const scroller = el.querySelector(".met-table__scroll") as HTMLElement;
    const next = document.createElement("table");
    next.className = "inline table table-striped";
    next.innerHTML = "<tr><td>$a$</td><td>b</td></tr>";
    scroller.replaceChildren(next);
    await waitFor(() =>
      expect(next.classList.contains("met-table__data")).toBe(true),
    );
    expect(next.classList.contains("table-striped")).toBe(false);
    expect(el.querySelectorAll(".met-table__scroll")).toHaveLength(1);
    expect(el.querySelectorAll(".met-table__shell")).toHaveLength(1);
  });

  it("resolves variants, aliases and column lines to a closed set of attributes", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const resolved = (attrs: Record<string, string>) => {
      const el = mount(attrs);
      return [
        el.getAttribute("data-met-variant"),
        el.getAttribute("data-met-lines"),
        el.getAttribute("data-met-striped"),
      ];
    };
    expect(resolved({})).toEqual(["modern", "groups", "false"]);
    expect(resolved({ variant: "academic" })).toEqual([
      "academic",
      "none",
      "false",
    ]);
    expect(resolved({ variant: "matrix" })).toEqual(["matrix", "all", "false"]);
    expect(resolved({ variant: "contrast" })).toEqual([
      "contrast",
      "groups",
      "false",
    ]);
    // Aliases: grid is matrix; bands is modern with striping on.
    expect(resolved({ variant: "grid" })).toEqual(["matrix", "all", "false"]);
    expect(resolved({ variant: "bands" })).toEqual([
      "modern",
      "groups",
      "true",
    ]);
    expect(resolved({ variant: "bands", striped: "false" })[2]).toBe("false");
    // An explicit column-lines wins over the variant's default; junk does not.
    expect(resolved({ variant: "matrix", "column-lines": "none" })[1]).toBe(
      "none",
    );
    expect(resolved({ variant: "modern", "column-lines": "all" })[1]).toBe(
      "all",
    );
    expect(resolved({ variant: "modern", "column-lines": "none" })[1]).toBe(
      "none",
    );
    expect(resolved({ variant: "contrast", "column-lines": "junk" })[1]).toBe(
      "groups",
    );
    expect(resolved({ variant: "nope" })[0]).toBe("modern");

    expect(warn.mock.calls).toEqual([
      [
        '<met-table>: column-lines="junk" is not a recognized value (expected one of: none, groups, all). The default is used instead.',
      ],
      [
        '<met-table>: variant="nope" is not a recognized value (expected one of: modern, academic, matrix, contrast, outline, minimal, quiet, grid, bands). The default is used instead.',
      ],
    ]);
  });

  it("marks header tiers, group headers, the label column and column ends from the grid", () => {
    const el = mount();
    const attr = (sel: string, name: string) =>
      el.querySelector(sel)?.getAttribute(name);
    const row = (n: number) => `tr:nth-child(${n})`;
    expect(attr(row(1), "data-met-head")).toBe("first");
    expect(attr(row(2), "data-met-head")).toBe("last");
    expect(el.querySelector(row(3))?.hasAttribute("data-met-head")).toBe(false);

    // Only a spanning <th> above another header tier is a group header.
    expect(attr(`${row(1)} > th[colspan]`, "data-met-group")).toBe("a");
    expect(
      el.querySelector(`${row(2)} > th`)?.hasAttribute("data-met-group"),
    ).toBe(false);
    // Every column-0 cell is a label (the body rows start with a <td> here,
    // so no label column - see the next test for one that has it).
    expect(el.querySelector("[data-met-label]")).toBeNull();
    // The last column is marked on every row, across the rowspan.
    expect(attr(`${row(1)} > th[colspan]`, "data-met-end")).toBe("");
    expect(attr(`${row(2)} > th:nth-child(2)`, "data-met-end")).toBe("");
    expect(attr(`${row(2)} > th:nth-child(1)`, "data-met-end")).toBeNull();
    expect(attr(`${row(3)} > td:nth-child(3)`, "data-met-end")).toBe("");
  });

  it("derives group boundaries and the label column for the P4 shape, with no column-count assumptions", () => {
    const l = (n: number) =>
      Array.from({ length: n }, (_, i) => `<th>${i}</th>`).join("");
    const cells = (n: number) =>
      Array.from({ length: n }, (_, i) => `<td>${i}</td>`).join("");
    const el = mount(
      {},
      `<table>
<tr><th rowspan="2">S</th><th colspan="3">A</th><th colspan="2">B</th></tr>
<tr>${l(5)}</tr>
<tr><th>r</th>${cells(5)}</tr></table>`,
    );
    const ends = (r: number) =>
      [
        ...(el.querySelectorAll(
          `tr:nth-child(${r}) > *`,
        ) as NodeListOf<HTMLElement>),
      ]
        .map((c) => (c.hasAttribute("data-met-group-end") ? "|" : "."))
        .join("");
    // Boundaries after the label column and after group A; never the last.
    expect(ends(1)).toBe("||.");
    expect(ends(2)).toBe("..|..");
    expect(ends(3)).toBe("|..|..");
    // The spanning header cell and the body row label.
    expect(el.querySelectorAll("[data-met-label]")).toHaveLength(2);
    expect(
      [...el.querySelectorAll("th[data-met-group]")].map((c) =>
        c.getAttribute("data-met-group"),
      ),
    ).toEqual(["a", "b"]);
  });

  it("recomputes markers when rows change and never touches authored cell content", async () => {
    const el = mount({}, "<table><tr><td>a</td><td>b</td></tr></table>");
    const cell = el.querySelector("td") as HTMLElement;
    const before = el
      .querySelector("table")
      ?.innerHTML.replace(/ data-met-\w+(="[^"]*")?/g, "");
    expect(cell.hasAttribute("data-met-end")).toBe(false);
    const row = (el.querySelector("table") as HTMLTableElement).insertRow();
    row.insertCell().textContent = "c";
    row.insertCell().textContent = "d";
    row.insertCell().textContent = "e";
    await waitFor(() =>
      expect(row.cells[2]?.hasAttribute("data-met-end")).toBe(true),
    );
    // The first row's last cell is no longer the table's last column.
    expect(
      (el.querySelector("td:nth-child(2)") as HTMLElement).hasAttribute(
        "data-met-end",
      ),
    ).toBe(false);
    expect(before).toBe("<tbody><tr><td>a</td><td>b</td></tr></tbody>");
  });
});

describe("mapGrid", () => {
  const grid = (html: string) => {
    const table = document.createElement("table");
    table.innerHTML = html;
    const { slots, columns } = mapGrid([...table.rows]);
    return {
      columns,
      at: slots.map((s) => `${s.cell.textContent}@${s.row},${s.col}`),
    };
  };

  it("places ordinary rowspan/colspan cells like the browser", () => {
    expect(
      grid(`<tr><th rowspan="2">S</th><th colspan="2">G</th></tr>
<tr><th>a</th><th>b</th></tr><tr><td>r</td><td>1</td><td>2</td></tr>`),
    ).toEqual({
      columns: 3,
      at: ["S@0,0", "G@0,1", "a@1,1", "b@1,2", "r@2,0", "1@2,1", "2@2,2"],
    });
  });

  it("skips columns held by several row spans, in any order", () => {
    expect(
      grid(`<tr><td>a</td><td rowspan="3">B</td><td>c</td><td rowspan="2">D</td></tr>
<tr><td>e</td><td>f</td></tr><tr><td>g</td><td>h</td><td>i</td></tr>`).at,
    ).toEqual([
      "a@0,0",
      "B@0,1",
      "c@0,2",
      "D@0,3",
      "e@1,0",
      "f@1,2",
      "g@2,0",
      "h@2,2",
      "i@2,3",
    ]);
  });

  it("places a cell after overlapping (malformed) spans the way the cursor rule does", () => {
    // Row 1's colspan=3 overlaps B's rowspan; the next cell lands after both.
    expect(
      grid(`<tr><td>a</td><td rowspan="2">B</td></tr>
<tr><td colspan="3">W</td><td>x</td></tr>`).at,
    ).toEqual(["a@0,0", "B@0,1", "W@1,0", "x@1,3"]);
  });

  it("never lets a row span cross into the next row group; rowspan=0 spans to its end", () => {
    expect(
      grid(`<thead><tr><th rowspan="5">H</th><th>h</th></tr></thead>
<tbody><tr><td rowspan="0">Z</td><td>a</td></tr><tr><td>b</td></tr></tbody>
<tbody><tr><td>c</td><td>d</td></tr></tbody>`).at,
    ).toEqual(["H@0,0", "h@0,1", "Z@1,0", "a@1,1", "b@2,1", "c@3,0", "d@3,1"]);
  });

  it("stays fast for extreme spans on a tiny table", () => {
    const rows = Array.from(
      { length: 200 },
      (_, i) =>
        `<tr><td rowspan="65534" colspan="1000">${i}</td><td>x</td></tr>`,
    ).join("");
    const start = performance.now();
    const { columns, at } = grid(rows);
    // Each row's spanning cell is confined to its own row group's 200 rows,
    // so every later row starts after the earlier spans: work stays linear.
    expect(at).toHaveLength(400);
    expect(columns).toBeGreaterThan(1000);
    // A generous bound: a busy CI runner must not fail it, while the
    // quadratic walk it guards against (200 x 65534 x 1000 cells) would
    // not finish at all.
    expect(performance.now() - start).toBeLessThan(5_000);
  });
});

describe("<met-table> caption sanitizing", () => {
  afterEach(() => document.body.replaceChildren());

  it("sanitizes the caption only when its text changes", async () => {
    const el = mount({ caption: "A <b>caption</b>" });
    await Promise.resolve();
    const sanitize = vi.spyOn(DOMPurify, "sanitize");
    el.setAttribute("striped", "");
    el.setAttribute("column-align", "left right");
    await Promise.resolve();
    expect(sanitize).not.toHaveBeenCalled();
    el.setAttribute("caption", "Changed");
    await Promise.resolve();
    expect(sanitize).toHaveBeenCalled();
    expect(el.querySelector(".met-table__caption")?.textContent).toBe(
      "Changed",
    );
    sanitize.mockRestore();
  });

  it("enhances scheme-less links and email addresses once the pipeline is loaded", () => {
    mount(
      {},
      "<table><tr><th>A</th></tr><tr><td>example.org or a@b.org</td></tr></table>",
    );
    expect(typesetMath).toHaveBeenCalledTimes(1);
  });

  it("enhances a table swapped in while the pipeline loads", async () => {
    const el = mount(
      {},
      "<table><tr><th>A</th></tr><tr><td>plain</td></tr></table>",
    );
    typesetMath.mockClear();
    const next = document.createElement("table");
    next.innerHTML = "<tr><th>A</th></tr><tr><td>$x$</td></tr>";
    el.querySelector(".met-table__scroll")?.replaceChildren(next);
    await vi.waitFor(() => expect(typesetMath).toHaveBeenCalledTimes(1));
  });
});
