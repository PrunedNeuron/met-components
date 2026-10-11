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
  fireEvent.click(button);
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

  it("nested content: add, reorder and remove carousel slides", () => {
    render(<ComponentBuilder name="carousel" />);
    expect(preview().querySelectorAll("met-carousel-slide")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Add carousel slide" }));
    expect(preview().querySelectorAll("met-carousel-slide")).toHaveLength(4);
    expect(code("dokuwiki").match(/<met carousel-slide/g)).toHaveLength(4);
    const firstTitle = preview()
      .querySelector("met-carousel-slide")
      ?.getAttribute("title");
    fireEvent.click(
      screen.getByRole("button", { name: "Move Carousel slide 1 down" }),
    );
    expect(
      preview()
        .querySelectorAll("met-carousel-slide")[1]
        ?.getAttribute("title"),
    ).toBe(firstTitle);
    fireEvent.click(
      screen.getByRole("button", { name: "Remove Carousel slide 1" }),
    );
    expect(preview().querySelectorAll("met-carousel-slide")).toHaveLength(3);
  });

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
      "<h3 data-met-tab-fallback-heading>Report</h3>",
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
});
