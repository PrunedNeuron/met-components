import { render, waitFor } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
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
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const host = makeHost([]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.querySelector("slot")).not.toBeNull();

    expect(warn.mock.calls).toEqual([
      [
        "met-tabs: no <met-tab> children found - leaving fallback content in place.",
      ],
    ]);
  });

  it("renders no tablist with only one tab - an ordinary section needs no navigation", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const host = makeHost([{ id: "only", label: "Only" }]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();

    expect(warn.mock.calls).toEqual([
      [
        "met-tabs: only one <met-tab> child - an ordinary readable section needs no tab navigation - leaving fallback content in place.",
      ],
    ]);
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
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const host = makeHost([
      { id: "a", label: "A", disabled: true },
      { id: "b", label: "B", disabled: true },
    ]);
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();

    expect(warn.mock.calls).toEqual([
      ["met-tabs: every tab is disabled - leaving fallback content in place."],
    ]);
  });
});

describe("Tabs - initial active resolution", () => {
  it("honors the authored `active` prop when valid", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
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
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
    render(<Tabs container={fakeContainer(host)} active="does-not-exist" />);

    await waitFor(() => {
      const active = document.querySelector('[aria-selected="true"]');
      expect(active?.textContent).toBe("A");
    });
  });

  it("falls back to the first ENABLED tab when the authored active tab is disabled", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A", disabled: true },
        { id: "b", label: "B" },
      ]),
    );
    render(<Tabs container={fakeContainer(host)} active="a" />);

    await waitFor(() => {
      const active = document.querySelector('[aria-selected="true"]');
      expect(active?.textContent).toBe("B");
    });
  });
});

describe("Tabs - ARIA output and light-DOM mutation", () => {
  it("wires role=tablist/tab/tabpanel and hides/inerts inactive panels", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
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
      const host = await act(async () =>
        makeHost([
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ]),
      );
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
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A", disabled: true },
        { id: "b", label: "B" },
      ]),
    );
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
    await act(async () => {
      el.id = "abstract";
    });
    const el2 = document.createElement("met-tab");
    await act(async () => {
      el2.id = "2025";

      el2.setAttribute("label", "2025");

      host.append(el, el2);
    });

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
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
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
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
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

describe("Tabs - strip options (align/size/divider/sticky/accent/transition)", () => {
  function twoTabs() {
    return makeHost([
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ]);
  }

  it("defaults: slide transition, start/md, divider drawn, sticky always, no accent", async () => {
    const { container } = render(<Tabs container={fakeContainer(twoTabs())} />);
    await waitFor(() => {
      const tablist = container.querySelector('[role="tablist"]');
      expect(tablist).toHaveAttribute("data-align", "start");
      expect(tablist).toHaveAttribute("data-size", "md");
      expect(tablist).not.toHaveAttribute("data-divider");
      expect(tablist).not.toHaveAttribute("data-accent");
      const wrapper = container.querySelector(".met-tabs__wrapper");
      expect(wrapper).toHaveAttribute("data-transition", "slide");
      expect(wrapper).toHaveAttribute("data-direction", "forward");
      expect(wrapper).toHaveAttribute("data-sticky", "always");
    });
  });

  it.each([
    [true, "always"],
    ["", "always"],
    ["true", "always"],
    ["always", "always"],
    [false, undefined],
    ["false", undefined],
    ["none", undefined],
    ["bogus", "auto"],
  ] as const)("sticky=%j -> data-sticky %j", async (value, expected) => {
    const { container } = render(
      <Tabs
        container={fakeContainer(twoTabs())}
        sticky={value as unknown as boolean}
      />,
    );
    await waitFor(() => {
      const wrapper = container.querySelector(".met-tabs__wrapper");
      if (expected === undefined) {
        expect(wrapper).not.toHaveAttribute("data-sticky");
      } else {
        expect(wrapper).toHaveAttribute("data-sticky", expected);
      }
    });
  });

  it("reflects align/size/divider/sticky", async () => {
    const { container } = render(
      <Tabs
        container={fakeContainer(twoTabs())}
        variant="segmented"
        align="center"
        size="lg"
        divider={false}
        sticky
      />,
    );
    await waitFor(() => {
      const tablist = container.querySelector('[role="tablist"]');
      expect(tablist).toHaveAttribute("data-variant", "segmented");
      expect(tablist).toHaveAttribute("data-align", "center");
      expect(tablist).toHaveAttribute("data-size", "lg");
      expect(tablist).toHaveAttribute("data-divider", "false");
      expect(container.querySelector(".met-tabs__wrapper")).toHaveAttribute(
        "data-sticky",
        "always",
      );
    });
  });

  it("writes a valid accent to the tablist and ignores a hostile one", async () => {
    const { container, rerender } = render(
      <Tabs container={fakeContainer(twoTabs())} accent="#0f766e" />,
    );
    await waitFor(() => {
      const tablist = container.querySelector<HTMLElement>('[role="tablist"]');
      expect(tablist).toHaveAttribute("data-accent", "");
      expect(tablist?.style.getPropertyValue("--met-tabs-accent")).toBe(
        "#0f766e",
      );
    });
    rerender(
      <Tabs
        container={fakeContainer(twoTabs())}
        accent="red; background: url(x)"
      />,
    );
    await waitFor(() => {
      const tablist = container.querySelector<HTMLElement>('[role="tablist"]');
      expect(tablist).not.toHaveAttribute("data-accent");
      expect(tablist?.style.getPropertyValue("--met-tabs-accent")).toBe("");
    });
  });

  it("marks a move to an earlier tab as a backward slide", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
        { id: "c", label: "C" },
      ]),
    );
    const { container } = render(
      <Tabs container={fakeContainer(host)} active="c" />,
    );
    const wrapper = () => container.querySelector(".met-tabs__wrapper");
    await waitFor(() =>
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(3),
    );
    await act(async () => {
      (container.querySelectorAll('[role="tab"]')[0] as HTMLElement).click();
    });
    await waitFor(() =>
      expect(wrapper()).toHaveAttribute("data-direction", "backward"),
    );
    await act(async () => {
      (container.querySelectorAll('[role="tab"]')[1] as HTMLElement).click();
    });
    await waitFor(() =>
      expect(wrapper()).toHaveAttribute("data-direction", "forward"),
    );
  });
});

describe("Tabs - per-tab badge and hint", () => {
  it("renders a badge chip inside the button and the hint as title/aria-description", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "Results" },
        { id: "b", label: "Notes" },
      ]),
    );
    await act(async () => {
      host.children[0]?.setAttribute("badge", " 3 ");

      host.children[0]?.setAttribute("hint", "Three new results");
    });
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    await waitFor(() => {
      const [first, second] = Array.from(
        container.querySelectorAll<HTMLElement>('[role="tab"]'),
      );
      const badge = first?.querySelector('[part="tab-badge"]');
      expect(badge?.textContent).toBe("3");
      expect(first?.textContent).toBe("Results3");
      expect(first).toHaveAttribute("title", "Three new results");
      expect(first).toHaveAttribute("aria-description", "Three new results");
      expect(second?.querySelector('[part="tab-badge"]')).toBeNull();
      expect(second).not.toHaveAttribute("title");
    });
  });

  it("picks up a badge added after enhancement", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    await waitFor(() =>
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2),
    );
    await act(async () => {
      host.children[1]?.setAttribute("badge", "New");
    });
    await waitFor(() =>
      expect(
        container.querySelectorAll('[role="tab"]')[1]?.textContent,
      ).toContain("New"),
    );
  });
});

describe("Tabs - icon changes after enhancement", () => {
  it("picks up an icon added after enhancement", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    await waitFor(() =>
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2),
    );
    await act(async () => {
      host.children[1]?.setAttribute("icon", "calendar");
    });
    await waitFor(() =>
      expect(
        container
          .querySelectorAll('[role="tab"]')[1]
          ?.querySelector(".met-tabs__tab-icon"),
      ).not.toBeNull(),
    );
  });
});

describe("Tabs - ignored tabs", () => {
  it("leaves an ignored tab out of the strip and keeps it hidden, unlike a disabled one", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "draft", label: "Draft" },
        { id: "old", label: "Old", disabled: true },
      ]),
    );
    await act(async () => {
      host.children[1]?.setAttribute("ignored", "");
    });
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    await waitFor(() => {
      const names = Array.from(container.querySelectorAll('[role="tab"]')).map(
        (t) => t.textContent,
      );
      expect(names).toEqual(["A", "Old"]);
      expect((host.children[1] as HTMLElement).hidden).toBe(true);
    });
  });

  it("does not enhance when ignoring leaves fewer than two tabs, and the ignored one stays hidden", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
    await act(async () => {
      host.children[1]?.setAttribute("ignored", "true");
    });
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    await waitFor(() => {
      expect(container.querySelector('[role="tablist"]')).toBeNull();
      expect((host.children[0] as HTMLElement).hidden).toBe(false);
      expect((host.children[1] as HTMLElement).hidden).toBe(true);
    });

    expect(warn.mock.calls).toEqual([
      [
        "met-tabs: only one <met-tab> child - an ordinary readable section needs no tab navigation - leaving fallback content in place.",
      ],
    ]);
  });

  it('ignored="false" is not ignored, and toggling ignored adds/removes the tab live', async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
        { id: "c", label: "C" },
      ]),
    );
    await act(async () => {
      host.children[2]?.setAttribute("ignored", "false");
    });
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    const names = () =>
      Array.from(container.querySelectorAll('[role="tab"]')).map(
        (t) => t.textContent,
      );
    await waitFor(() => expect(names()).toEqual(["A", "B", "C"]));
    await act(async () => {
      host.children[1]?.setAttribute("ignored", "");
    });
    await waitFor(() => expect(names()).toEqual(["A", "C"]));
    expect((host.children[1] as HTMLElement).hidden).toBe(true);
    host.children[1]?.removeAttribute("ignored");
    await waitFor(() => expect(names()).toEqual(["A", "B", "C"]));
    expect(host.children[1]?.hasAttribute("data-met-ignored-hidden")).toBe(
      false,
    );
  });
});

describe("Tabs - toggling sticky keeps the strip's DOM", () => {
  it("reuses the same tab buttons, so focus and ARIA element references survive", async () => {
    const host = await act(async () =>
      makeHost([
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]),
    );
    const { container, rerender } = render(
      <Tabs container={fakeContainer(host)} sticky="none" />,
    );
    await waitFor(() =>
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2),
    );
    const before = Array.from(container.querySelectorAll('[role="tab"]'));
    rerender(<Tabs container={fakeContainer(host)} sticky />);
    await waitFor(() =>
      expect(container.querySelector(".met-tabs__wrapper")).toHaveAttribute(
        "data-sticky",
      ),
    );
    const after = Array.from(container.querySelectorAll('[role="tab"]'));
    expect(after).toHaveLength(2);
    after.forEach((button, i) => {
      expect(button).toBe(before[i]);
    });
    rerender(<Tabs container={fakeContainer(host)} sticky="none" />);
    Array.from(container.querySelectorAll('[role="tab"]')).forEach(
      (button, i) => {
        expect(button).toBe(before[i]);
      },
    );
  });
});

describe("defaultTabsLabel", () => {
  it("names the tabs after the enclosing project's header title", async () => {
    const { defaultTabsLabel } = await import("./Tabs");
    document.body.innerHTML =
      '<met-project><met-project-header><h2>Hydro  column</h2></met-project-header><met-tabs id="t"></met-tabs></met-project>';
    expect(defaultTabsLabel(document.getElementById("t") ?? undefined)).toBe(
      "Hydro column – sections",
    );
    document.body.innerHTML =
      '<met-project><h2>CORSIPP</h2><div class="level2"><met-tabs id="t"></met-tabs></div></met-project>';
    expect(defaultTabsLabel(document.getElementById("t") ?? undefined)).toBe(
      "CORSIPP – sections",
    );
    document.body.innerHTML = '<met-tabs id="t"></met-tabs>';
    expect(defaultTabsLabel(document.getElementById("t") ?? undefined)).toBe(
      "Sections",
    );
    expect(defaultTabsLabel(undefined)).toBe("Sections");
  });
});

describe("Tabs - overflow menu and icons", () => {
  it("offers a More menu listing every tab while the strip overflows", async () => {
    const width = vi
      .spyOn(Element.prototype, "scrollWidth", "get")
      .mockReturnValue(1000);
    const client = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockReturnValue(100);
    onTestFinished(() => {
      width.mockRestore();
      client.mockRestore();
    });
    const host = makeHost([
      { id: "a", label: "Alpha" },
      { id: "b", label: "Beta" },
      { id: "c", label: "Gamma", disabled: true },
    ]);
    const { container } = render(
      <Tabs container={fakeContainer(host)} overflow="menu" />,
    );
    const more = await waitFor(() => {
      const button = container.querySelector(".met-tabs__more");
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    // No chevrons in menu mode.
    expect(container.querySelector(".met-tabs__edge")).toBeNull();
    const menu = container.querySelector('[role="menu"]') as HTMLElement;
    expect(more.getAttribute("popovertarget")).toBe(menu.id);
    const items = Array.from(menu.querySelectorAll('[role="menuitemradio"]'));
    expect(items.map((item) => item.textContent)).toEqual([
      "Alpha",
      "Beta",
      "Gamma",
    ]);
    expect(items[0]).toHaveAttribute("aria-checked", "true");
    expect(items[2]).toBeDisabled();
    await act(async () => {
      (items[1] as HTMLButtonElement).click();
    });
    await waitFor(() =>
      expect(
        container.querySelector('[role="tab"][aria-selected="true"]'),
      ).toHaveTextContent("Beta"),
    );
  });

  it("draws a known icon before the label and ignores an unknown one", async () => {
    const host = makeHost([
      { id: "a", label: "Alpha" },
      { id: "b", label: "Beta" },
    ]);
    host.children[0]?.setAttribute("icon", "calendar");
    host.children[1]?.setAttribute("icon", "rocket");
    const { container } = render(<Tabs container={fakeContainer(host)} />);
    await waitFor(() => {
      const tabs = container.querySelectorAll('[role="tab"]');
      expect(tabs[0]?.querySelector(".met-tabs__tab-icon")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(tabs[1]?.querySelector(".met-tabs__tab-icon")).toBeNull();
      expect(tabs[0]).toHaveTextContent("Alpha");
    });
  });
});
