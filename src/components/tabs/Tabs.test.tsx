import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Tabs } from "./Tabs";

/**
 * Pure render-logic/light-DOM-mutation coverage for `<met-tabs>`'s own
 * React component, independent of the real custom-element registration
 * machinery (`defineMetElement`/`bootstrap.ts`) - a plain object shaped
 * like `{ host }` stands in for the real `ShadowRoot` `container` prop,
 * since `useTabsChildren`/`Tabs.tsx` only ever read `.host` off it. Real,
 * unregistered `<met-tab>` elements (plain `HTMLUnknownElement` - no
 * `customElements.define` needed, since Tabs reads raw attributes, never
 * typed properties) serve as the light-DOM children under test.
 */
function makeHost(
  tabs: { id: string; label?: string; disabled?: boolean }[],
): HTMLElement {
  const host = document.createElement("div");
  for (const tab of tabs) {
    const el = document.createElement("met-tab");
    el.id = tab.id;
    if (tab.label !== undefined) el.setAttribute("label", tab.label);
    if (tab.disabled) el.setAttribute("disabled", "");
    host.appendChild(el);
  }
  return host;
}

function fakeContainer(host: HTMLElement) {
  return { host } as unknown as ShadowRoot;
}

// Every "invalid/not enhanced" case below asserts "a bare <slot>, no
// tablist chrome" rather than "nothing at all" - a real shadow host
// (unlike this test's plain RTL container) always has ITS OWN shadow
// root attached regardless of what renders inside it, so the light-DOM
// fallback content only stays part of the rendered tree if a `<slot>`
// is present even in this branch (see Tabs.tsx's own comment on its
// invalid/not-enhanced return branch).
describe("Tabs - structural validation (renders no tablist until valid)", () => {
  it("renders no tablist with zero tabs", () => {
    const host = makeHost([]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.querySelector("slot")).not.toBeNull();
  });

  it("renders no tablist with only one tab - an ordinary section needs no navigation", () => {
    const host = makeHost([{ id: "only", label: "Only" }]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
  });

  it("renders no tablist with duplicate tab ids, and leaves every panel visible", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const host = makeHost([
      { id: "dup", label: "One" },
      { id: "dup", label: "Two" },
    ]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    for (const tab of Array.from(host.children) as HTMLElement[]) {
      expect(tab.hidden).toBe(false);
    }
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining("duplicate tab id"),
    );
    spy.mockRestore();
  });

  it("renders no tablist when a tab is missing its id", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const host = document.createElement("div");
    const withId = document.createElement("met-tab");
    withId.id = "a";
    withId.setAttribute("label", "A");
    const withoutId = document.createElement("met-tab");
    withoutId.setAttribute("label", "B");
    host.append(withId, withoutId);

    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    spy.mockRestore();
  });

  it("renders no tablist when every tab is disabled", () => {
    const host = makeHost([
      { id: "a", label: "A", disabled: true },
      { id: "b", label: "B", disabled: true },
    ]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
  });
});

describe("Tabs - initial active resolution", () => {
  it("honors the authored `active` prop when valid", async () => {
    const host = makeHost([
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ]);
    render(<Tabs container={fakeContainer(host)} active="b" />);

    await waitFor(() => {
      const buttons = document.querySelectorAll('[role="tab"]');
      const active = Array.from(buttons).find(
        (b) => b.getAttribute("aria-selected") === "true",
      );
      expect(active?.textContent).toBe("B");
    });
  });

  it("falls back to the first enabled tab when `active` is invalid", async () => {
    const host = makeHost([
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ]);
    render(<Tabs container={fakeContainer(host)} active="does-not-exist" />);

    await waitFor(() => {
      const active = document.querySelector('[aria-selected="true"]');
      expect(active?.textContent).toBe("A");
    });
  });

  it("falls back to the first ENABLED tab when the authored active tab is disabled", async () => {
    const host = makeHost([
      { id: "a", label: "A", disabled: true },
      { id: "b", label: "B" },
    ]);
    render(<Tabs container={fakeContainer(host)} active="a" />);

    await waitFor(() => {
      const active = document.querySelector('[aria-selected="true"]');
      expect(active?.textContent).toBe("B");
    });
  });
});

describe("Tabs - ARIA output and light-DOM mutation", () => {
  it("wires role=tablist/tab/tabpanel and hides/inerts inactive panels", async () => {
    const host = makeHost([
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ]);
    const { container } = render(
      <Tabs container={fakeContainer(host)} label="My tabs" />,
    );

    await waitFor(() => {
      expect(container.querySelector('[role="tablist"]')).toHaveAttribute(
        "aria-label",
        "My tabs",
      );
    });

    const tabA = host.querySelector("#a") as HTMLElement;
    const tabB = host.querySelector("#b") as HTMLElement;
    expect(tabA.getAttribute("role")).toBe("tabpanel");
    expect(tabA.hidden).toBe(false);
    expect(tabA.hasAttribute("inert")).toBe(false);
    expect(tabA.getAttribute("tabindex")).toBe("0");
    expect(tabB.hidden).toBe(true);
    // `inert` is never applied alongside `hidden="until-found"` - it would
    // exclude the panel's subtree from the browser's own find-in-page
    // search, defeating the entire point of staying findable (see
    // `applyEnhancedTabState`'s own comment). This jsdom environment
    // reports `onbeforematch` support, so that's the path exercised here;
    // the plain-hidden/no-support path (where `inert` DOES apply) is
    // covered by its own dedicated test below.
    expect(tabB.getAttribute("hidden")).toBe("until-found");
    expect(tabB.hasAttribute("inert")).toBe(false);
    expect(tabB.hasAttribute("tabindex")).toBe(false);
  });

  it("applies plain hidden + inert (no until-found) when beforematch isn't supported", async () => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "onbeforematch",
    );
    // Simulating an unsupported browser requires the property to be
    // genuinely absent, not merely `undefined` - `"onbeforematch" in
    // document.body` must report `false`.
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)
      .onbeforematch;
    try {
      const host = makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]);
      render(<Tabs container={fakeContainer(host)} label="My tabs" />);

      await waitFor(() => {
        const tabB = host.querySelector("#b") as HTMLElement;
        expect(tabB.getAttribute("hidden")).toBe("");
      });

      const tabB = host.querySelector("#b") as HTMLElement;
      expect(tabB.hasAttribute("inert")).toBe(true);
    } finally {
      if (original) {
        Object.defineProperty(HTMLElement.prototype, "onbeforematch", original);
      }
    }
  });

  it("skips a disabled tab's button from being the initial focus/active target, but still renders it (aria-disabled via the native disabled attribute)", async () => {
    const host = makeHost([
      { id: "a", label: "A", disabled: true },
      { id: "b", label: "B" },
    ]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);

    await waitFor(() => {
      const buttons = Array.from(
        container.querySelectorAll('[role="tab"]'),
      ) as HTMLButtonElement[];
      expect(buttons).toHaveLength(2);
      expect(buttons[0]?.disabled).toBe(true);
    });
  });

  it("does not enhance when a tab has no non-empty label", async () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const host = document.createElement("div");
    const el = document.createElement("met-tab");
    el.id = "abstract";
    const el2 = document.createElement("met-tab");
    el2.id = "2025";
    el2.setAttribute("label", "2025");
    host.append(el, el2);

    const { container } = render(<Tabs container={fakeContainer(host)} />);

    await waitFor(() => {
      expect(container.querySelector('[role="tablist"]')).toBeNull();
    });
    for (const tab of Array.from(host.children) as HTMLElement[]) {
      expect(tab.hidden).toBe(false);
    }
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("non-empty"));
    spy.mockRestore();
  });
});

describe("Tabs - variant/fit/density pass-through", () => {
  it("reflects variant/fit/density as data-attributes on the tablist", async () => {
    const host = makeHost([
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ]);
    const { container } = render(
      <Tabs
        container={fakeContainer(host)}
        variant="underline"
        fit="fill"
        density="compact"
      />,
    );

    await waitFor(() => {
      const tablist = container.querySelector('[role="tablist"]');
      expect(tablist).toHaveAttribute("data-variant", "underline");
      expect(tablist).toHaveAttribute("data-fit", "fill");
      expect(tablist).toHaveAttribute("data-density", "compact");
    });
  });

  it('accepts variant="legacy" and reflects it as data-variant on the tablist', async () => {
    const host = makeHost([
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ]);
    const { container } = render(
      <Tabs container={fakeContainer(host)} variant="legacy" active="a" />,
    );

    await waitFor(() => {
      const tablist = container.querySelector('[role="tablist"]');
      expect(tablist).toHaveAttribute("data-variant", "legacy");
      const tabs = container.querySelectorAll('[role="tab"]');
      expect(tabs).toHaveLength(2);
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
      expect(tabs[1]).toHaveAttribute("aria-selected", "false");
    });
  });
});
