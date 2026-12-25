import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComponentBuilder } from "./ComponentBuilder";

// Storybook's syntax-highlighting Source block needs the docs runtime;
// the builder's own hidden code copy (data-testid) is what tests read.
vi.mock("@storybook/addon-docs/blocks", () => ({
  Source: ({ code }: { code: string }) => <pre>{code}</pre>,
}));
// Registration is exercised by the real-browser tests.
vi.mock("../elementImporters", () => ({
  ensureElementsRegistered: () => Promise.resolve(),
}));

function code(tab: "dokuwiki" | "html" | "react"): string {
  const button = screen.getByRole("tab", {
    name: { dokuwiki: "DokuWiki", html: "HTML", react: "React" }[tab],
  });
  if (button.getAttribute("aria-selected") !== "true") {
    fireEvent.click(button);
  }
  return screen.getByTestId(`mcb-code-${tab}`).textContent ?? "";
}

function field(attribute: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(
    `[data-inspector] [data-prop="${attribute}"]`,
  );
  if (!el) throw new Error(`no control for ${attribute}`);
  return el;
}

const preview = () => screen.getByTestId("mcb-preview");

describe("ComponentBuilder", () => {
  it("a text control updates the preview element and all three code tabs", () => {
    render(<ComponentBuilder name="figure" />);
    const input = within(field("title")).getByRole("textbox");
    fireEvent.change(input, { target: { value: "Figure 9" } });
    expect(preview().querySelector("met-figure")?.getAttribute("title")).toBe(
      "Figure 9",
    );
    expect(code("dokuwiki")).toContain('title="Figure 9"');
    expect(code("html")).toContain('title="Figure 9"');
    expect(code("react")).toContain('title="Figure 9"');
  });

  it("says when a prop has no effect because something else is used", () => {
    render(<ComponentBuilder name="section" />);
    expect(field("label").textContent).toMatch(/Has no effect here: heading/);
    fireEvent.click(
      within(field("heading")).getByRole("button", { name: /Reset heading/ }),
    );
    expect(field("label").textContent).not.toMatch(/Has no effect/);
  });

  it("an example with its own window keeps it while it is edited", () => {
    render(<ComponentBuilder name="tabs" />);
    fireEvent.click(
      screen.getByRole("button", { name: "Sticky (long report)" }),
    );
    expect(document.querySelector("iframe")).not.toBeNull();
    fireEvent.change(within(field("label")).getByRole("textbox"), {
      target: { value: "Renamed" },
    });
    expect(document.querySelector("iframe")).not.toBeNull();
    expect(screen.getByTestId("mcb-preview").childElementCount).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("booleans are tri-state: unset, on and an explicit off are distinct", () => {
    render(<ComponentBuilder name="figure" />);
    const group = within(field("zoomable"));
    fireEvent.click(group.getByRole("button", { name: "Off" }));
    expect(
      preview().querySelector("met-figure")?.getAttribute("zoomable"),
    ).toBe("false");
    expect(code("dokuwiki")).toContain('zoomable="false"');
    fireEvent.click(group.getByRole("button", { name: "On" }));
    expect(code("dokuwiki")).toMatch(/\szoomable(\s|>)/);
    fireEvent.click(group.getByRole("button", { name: /^Default/ }));
    expect(
      preview().querySelector("met-figure")?.hasAttribute("zoomable"),
    ).toBe(false);
    expect(code("dokuwiki")).not.toContain("zoomable");
  });

  it("per-prop reset removes the attribute; the global reset restores the preset", () => {
    render(<ComponentBuilder name="figure" />);
    fireEvent.click(
      within(field("caption")).getByRole("button", { name: /Reset caption/ }),
    );
    expect(preview().querySelector("met-figure")?.hasAttribute("caption")).toBe(
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(
      preview().querySelector("met-figure")?.getAttribute("caption"),
    ).toMatch(/surface analysis/);
  });

  it("switching presets keeps controls, preview and code in sync", () => {
    render(<ComponentBuilder name="figure" />);
    fireEvent.click(screen.getByRole("button", { name: "Lightbox + zoom" }));
    expect(
      preview().querySelector("met-figure")?.getAttribute("max-zoom"),
    ).toBe("6");
    expect(
      (
        within(field("max-zoom")).getAllByRole(
          "spinbutton",
        )[0] as HTMLInputElement
      ).value,
    ).toBe("6");
    expect(code("react")).toContain("max-zoom={6}");
  });

  it("validation is immediate and specific", () => {
    render(<ComponentBuilder name="figure" />);
    fireEvent.change(within(field("src")).getByRole("textbox"), {
      target: { value: "javascript:alert(1)" },
    });
    expect(
      within(field("src")).getByText(/URL scheme is not allowed/),
    ).toBeTruthy();
    // ...and the preview follows DokuWiki: the unsafe value is dropped.
    expect(preview().querySelector("met-figure")?.hasAttribute("src")).toBe(
      false,
    );
  });

  it("nested content: add, reorder and remove slides", () => {
    render(<ComponentBuilder name="slider" />);
    expect(preview().querySelectorAll("met-slide")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Add slide" }));
    expect(preview().querySelectorAll("met-slide")).toHaveLength(4);
    expect(code("dokuwiki").match(/<met slide(?=\s|>)/g)).toHaveLength(4);
    const firstTitle = preview()
      .querySelector("met-slide")
      ?.getAttribute("title");
    fireEvent.click(screen.getByRole("button", { name: "Move Slide 1 down" }));
    expect(
      preview().querySelectorAll("met-slide")[1]?.getAttribute("title"),
    ).toBe(firstTitle);
    fireEvent.click(screen.getByRole("button", { name: "Remove Slide 1" }));
    expect(preview().querySelectorAll("met-slide")).toHaveLength(3);
  });

  it.each(["slider", "tabs", "card-grid"])(
    "%s structure items have accessible names matching their visible labels",
    (name) => {
      render(<ComponentBuilder name={name} />);
      const tree = screen.getByRole("list", {
        name: /Components in this example/,
      });
      const items = tree.querySelectorAll<HTMLButtonElement>(".mcb-tree-item");
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(item.textContent?.replace(/\s+/g, " ").trim()).toBe(
          item.getAttribute("aria-label"),
        );
      }
    },
  );

  it("selecting a nested node edits that node", () => {
    render(<ComponentBuilder name="tabs" />);
    const tree = screen.getByRole("list", {
      name: /Components in this example/,
    });
    fireEvent.click(
      within(tree).getAllByRole("button", { name: /^Tab / })[1] as HTMLElement,
    );
    fireEvent.change(within(field("label")).getByRole("textbox"), {
      target: { value: "Report" },
    });
    expect(
      preview().querySelectorAll("met-tab")[1]?.getAttribute("label"),
    ).toBe("Report");
    expect(code("html")).toContain(
      '<h3 data-met-tab-fallback-heading><a href="#final-report-2026">Report</a></h3>',
    );
  });

  it("valid DokuWiki source updates the model; invalid source keeps the last valid state", async () => {
    render(<ComponentBuilder name="figure" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit source" }));
    const editor = screen.getByRole("textbox", { name: "DokuWiki source" });
    await act(async () => {
      fireEvent.change(editor, {
        target: { value: '<met figure src="b.png" title="From source">' },
      });
    });
    expect(preview().querySelector("met-figure")?.getAttribute("title")).toBe(
      "From source",
    );
    expect(
      (within(field("title")).getByRole("textbox") as HTMLTextAreaElement)
        .value,
    ).toBe("From source");
    await act(async () => {
      fireEvent.change(editor, {
        target: { value: '<met figure-grid>\n<met figure src="c.png">' },
      });
    });
    expect(screen.getByText(/Missing closing <\/met>/)).toBeTruthy();
    // The reader's text stays, the preview keeps the last valid figure.
    expect((editor as HTMLTextAreaElement).value).toContain("figure-grid");
    expect(preview().querySelector("met-figure")?.getAttribute("title")).toBe(
      "From source",
    );
  });

  it("the table grid edits rows and cells of a composed table", () => {
    render(<ComponentBuilder name="table" />);
    const before = preview().querySelectorAll("tbody tr").length;
    fireEvent.click(
      screen.getByRole("button", { name: "Add a row to the table body" }),
    );
    expect(preview().querySelectorAll("tbody tr")).toHaveLength(before + 1);
    fireEvent.click(
      screen.getAllByRole("button", {
        name: /^Cell 1\.1 \(body\)/,
      })[0] as HTMLElement,
    );
    fireEvent.click(
      within(field("align")).getByRole("button", { name: "center" }),
    );
    expect(
      preview().querySelector("tbody tr th, tbody tr td")?.className,
    ).toContain("centeralign");
    expect(code("dokuwiki")).toMatch(/table-cell[^>]*align="center"/);
  });

  it("an emptied string field keeps an explicit empty value; Reset removes it", () => {
    render(<ComponentBuilder name="figure" />);
    fireEvent.change(within(field("alt")).getByRole("textbox"), {
      target: { value: "" },
    });
    expect(preview().querySelector("met-figure")?.getAttribute("alt")).toBe("");
    expect(code("dokuwiki")).toContain('alt=""');
    fireEvent.click(
      within(field("alt")).getByRole("button", { name: /Reset alt/ }),
    );
    expect(preview().querySelector("met-figure")?.hasAttribute("alt")).toBe(
      false,
    );
  });

  it("DokuWiki-only content gets a notice instead of a partial preview", async () => {
    render(<ComponentBuilder name="figure" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit source" }));
    await act(async () => {
      fireEvent.change(
        screen.getByRole("textbox", { name: "DokuWiki source" }),
        {
          target: {
            value: '<met figure src="a.png" title="T">\n\nSee [[wiki:page]].',
          },
        },
      );
    });
    expect(preview().querySelector("met-figure")).toBeNull();
    expect(
      within(preview().parentElement as HTMLElement).getByText(/wiki/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done editing" }));
    expect(code("dokuwiki")).toContain("[[wiki:page]]");
  });

  it("removing the last column narrows a spanning cell instead of deleting it", () => {
    render(
      <ComponentBuilder
        name="table"
        initial={{
          id: "spanning-cell",
          title: "Spanning cell",
          markup: [
            "<met table>",
            "<met table-body>",
            "<met table-row>",
            "<met table-cell>a</met>",
            "<met table-cell>b</met>",
            "</met>",
            "<met table-row>",
            '<met table-cell colspan="2">wide</met>',
            "</met>",
            "</met>",
            "</met>",
          ].join("\n"),
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove last column" }));
    const rows = preview().querySelectorAll("tbody tr");
    expect(rows[0]?.querySelectorAll("td")).toHaveLength(1);
    const wide = rows[1]?.querySelector("td");
    expect(wide?.textContent).toBe("wide");
    expect(wide?.hasAttribute("colspan")).toBe(false);
  });

  it("the image-list editor keeps an explicitly empty alt, and can remove it", () => {
    render(<ComponentBuilder name="figure-grid" />);
    fireEvent.click(screen.getByRole("button", { name: "Legacy images JSON" }));
    const alt = within(field("images")).getAllByLabelText(
      "alt",
    )[0] as HTMLInputElement;
    fireEvent.change(alt, { target: { value: "" } });
    const json = () =>
      JSON.parse(
        preview().querySelector("met-figure-grid")?.getAttribute("images") ??
          "[]",
      );
    expect(json()[0].alt).toBe("");
    fireEvent.click(
      screen.getByRole("button", { name: "Remove alt from image 1" }),
    );
    expect("alt" in json()[0]).toBe(false);
  });

  it("removing the last column also narrows rows covered by a rowspan", () => {
    render(
      <ComponentBuilder
        name="table"
        initial={{
          id: "rowspan",
          title: "Rows covered by a rowspan",
          markup: [
            "<met table>",
            "<met table-body>",
            "<met table-row>",
            '<met table-cell rowspan="2">a</met>',
            "<met table-cell>b</met>",
            "<met table-cell>c</met>",
            "</met>",
            "<met table-row>",
            "<met table-cell>d</met>",
            "<met table-cell>e</met>",
            "</met>",
            "</met>",
            "</met>",
          ].join("\n"),
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove last column" }));
    const rows = [...preview().querySelectorAll("tbody tr")].map((r) =>
      [...r.querySelectorAll("td")].map((c) => c.textContent),
    );
    expect(rows).toEqual([["a", "b"], ["d"]]);
  });

  it("the selection follows a child that is moved", () => {
    render(<ComponentBuilder name="slider" />);
    const tree = screen.getByRole("list", {
      name: /Components in this example/,
    });
    fireEvent.click(
      within(tree).getAllByRole("button", {
        name: /^Slide \d/,
      })[0] as HTMLElement,
    );
    const slides = () => [...preview().querySelectorAll("met-slide")];
    const first = slides()[0]?.getAttribute("title");
    const second = slides()[1]?.getAttribute("title");
    fireEvent.click(screen.getByRole("button", { name: "Move Slide 1 down" }));
    fireEvent.change(within(field("title")).getByRole("textbox"), {
      target: { value: "Moved" },
    });
    expect(slides()[1]?.getAttribute("title")).toBe("Moved");
    expect(slides()[0]?.getAttribute("title")).toBe(second);
    expect(first).not.toBe(second);
  });

  it("cell content with a </met> is rejected, never cut short", () => {
    render(<ComponentBuilder name="table" />);
    fireEvent.click(
      screen.getAllByRole("button", {
        name: /^Cell 1\.1 \(body\)/,
      })[0] as HTMLElement,
    );
    const before = preview().querySelector(
      "tbody tr td, tbody tr th",
    )?.textContent;
    fireEvent.change(screen.getByRole("textbox", { name: /Cell content/ }), {
      target: { value: "before</met>after" },
    });
    expect(screen.getByText(/close this cell early/)).toBeTruthy();
    expect(
      preview().querySelector("tbody tr td, tbody tr th")?.textContent,
    ).toBe(before);
  });

  it("flow content may nest containers, but a </met> that escapes is rejected", () => {
    render(<ComponentBuilder name="tabs" />);
    const tree = screen.getByRole("list", {
      name: /Components in this example/,
    });
    fireEvent.click(
      within(tree).getAllByRole("button", { name: /^Tab / })[0] as HTMLElement,
    );
    const editor = screen.getByRole("textbox", {
      name: /Content \(DokuWiki markup\)/,
    });
    fireEvent.change(editor, {
      target: {
        value: 'Intro\n\n<met figure-grid>\n<met figure src="a.png">\n</met>',
      },
    });
    expect(
      preview().querySelector("met-tab met-figure-grid met-figure"),
    ).not.toBeNull();
    fireEvent.change(editor, { target: { value: "a\n</met>\nafter" } });
    expect(screen.getByText(/close this tab early/)).toBeTruthy();
    // The last valid content stays.
    expect(preview().querySelector("met-tab met-figure-grid")).not.toBeNull();
  });
});
