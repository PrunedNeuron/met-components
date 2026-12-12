import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import "../tab/Tab.element";
import "./Tabs.element";

let hosts: HTMLElement[] = [];

function mountTabs(innerHtml: string): HTMLElement {
  const el = document.createElement("met-tabs");
  el.innerHTML = innerHtml;
  document.body.appendChild(el);
  hosts.push(el);
  return el;
}

afterEach(async () => {
  await act(async () => {
    for (const host of hosts) host.remove();
    hosts = [];
    // Several tests below reuse the same tab ids ("a"/"b") and exercise the
    // real URL-sync path (`syncUrl` defaults `true`), which genuinely writes
    // `window.location` via `history.replaceState`/`pushState` (Tabs.tsx's
    // own URL-write effect) - jsdom's `window` persists across every `it()`
    // in this file, so without this reset a hash written by one test (e.g.
    // activating "b") would be read as a real incoming deep link by the
    // NEXT test's freshly-mounted `<met-tabs id="a"/"b">` instance,
    // silently pre-activating "b" there too. A real page load never carries
    // a previous page's fragment, so resetting here just restores that same
    // "fresh navigation" starting condition between tests.
    window.history.replaceState(null, "", window.location.pathname);
  });
});

describe("<met-tabs> custom element (real attribute path)", () => {
  it("is registered under the canonical tag, with no legacy alias", () => {
    expect(customElements.get("met-tabs")).toBeDefined();
    expect(customElements.get("wiki-tabs")).toBeUndefined();
  });

  it("builds a tablist for each nested <met-tab> child, and hides inactive panels", async () => {
    const el = await act(async () =>
      mountTabs(
        '<met-tab id="abstract" label="Abstract"><p>Abstract text.</p></met-tab>' +
          '<met-tab id="2025" label="2025"><p>2025 text.</p></met-tab>',
      ),
    );

    await waitFor(() => {
      const buttons = el.shadowRoot?.querySelectorAll('[role="tab"]');
      expect(buttons).toHaveLength(2);
    });

    const abstractPanel = el.querySelector("#abstract") as HTMLElement;
    // Attribute selector, not `#2025` - an id starting with a digit is
    // not a valid CSS ID selector without escaping.
    const yearPanel = el.querySelector('[id="2025"]') as HTMLElement;
    expect(abstractPanel.hidden).toBe(false);
    expect(yearPanel.hidden).toBe(true);
    // Never removed/replaced/re-rendered - the real authored paragraph is
    // still there, verbatim (TABS.md §5).
    expect(abstractPanel.querySelector("p")?.textContent).toBe(
      "Abstract text.",
    );
  });

  it("dynamically added/removed/reordered <met-tab> children are picked up live", async () => {
    const el = await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    );
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    const newTab = document.createElement("met-tab");
    await act(async () => {
      newTab.id = "c";

      newTab.setAttribute("label", "C");

      el.appendChild(newTab);
    });

    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(3);
    });

    el.querySelector("#a")?.remove();

    await waitFor(() => {
      const buttons = Array.from(
        el.shadowRoot?.querySelectorAll('[role="tab"]') ?? [],
      );
      expect(buttons).toHaveLength(2);
      expect(buttons.map((b) => b.textContent)).toEqual(["B", "C"]);
    });
  });

  it("the `active` property activates the requested tab through the normal state path", async () => {
    const el = (await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    )) as HTMLElement & { active?: string };
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    await act(async () => {
      el.active = "b";
    });

    await waitFor(() => {
      expect(el.querySelector("#b")).not.toHaveAttribute("hidden");
      // Not asserting an exact value: jsdom itself reports
      // `"onbeforematch" in document.body` as `true` (it reflects the
      // IDL surface without implementing real browser Find behavior),
      // so `applyEnhancedTabState`'s feature detection genuinely picks
      // `hidden="until-found"` here rather than plain `hidden=""` - both
      // are correct per TABS.md §10's feature-detected progressive
      // enhancement; only presence (the panel really is hidden) matters.
      expect(el.querySelector("#a")).toHaveAttribute("hidden");
    });
  });

  it("fires met-tabs-change with the right detail on a genuine selection change, and never on a no-op re-selection", async () => {
    const el = (await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    )) as HTMLElement & { active?: string };
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    const events: CustomEvent[] = [];
    el.addEventListener("met-tabs-change", (event) => {
      events.push(event as CustomEvent);
    });

    await act(async () => {
      el.active = "b";
    });
    await waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]?.detail).toEqual({
      active: "b",
      previous: "a",
      source: "api",
    });

    // Setting the SAME value again is a no-op - no duplicate event.
    await act(async () => {
      el.active = "b";

      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(events).toHaveLength(1);
  });

  it("reflects a pointer-driven selection back onto the `active` property/attribute (not just the `active` property setter path)", async () => {
    const el = (await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    )) as HTMLElement & { active?: string };
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });
    // Reflected immediately once enhancement resolves an initial
    // selection, even with no `active` authored - "a" (the first enabled
    // tab) is genuinely live right now.
    await waitFor(() => expect(el.getAttribute("active")).toBe("a"));

    const buttonB = Array.from(
      el.shadowRoot?.querySelectorAll("button") ?? [],
    ).find((b) => b.textContent === "B") as HTMLButtonElement;
    await act(async () => {
      buttonB.click();
    });

    await waitFor(() => {
      expect(el.getAttribute("active")).toBe("b");
      expect(el.active).toBe("b");
    });

    // A later children mutation must treat this pointer-driven selection
    // as the new stability baseline, not snap back to the original
    // authored default (there was none authored here, but this proves the
    // write-back doesn't itself destabilize anything): adding a new tab
    // leaves "b" active.
    const newTab = document.createElement("met-tab");
    await act(async () => {
      newTab.id = "c";

      newTab.setAttribute("label", "C");

      el.appendChild(newTab);
    });
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(3);
    });
    expect(el.querySelector('[id="b"]')).not.toHaveAttribute("hidden");
  });

  it("a disabled tab's button carries the native disabled attribute and is skipped as a fallback active tab", async () => {
    const el = await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A" disabled></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    );

    await waitFor(() => {
      const active = el.shadowRoot?.querySelector('[aria-selected="true"]');
      expect(active?.textContent).toBe("B");
    });
    const disabledButton = Array.from(
      el.shadowRoot?.querySelectorAll("button") ?? [],
    ).find((b) => b.textContent === "A");
    expect(disabledButton).toHaveAttribute("disabled");
  });

  it("exposes an accessible tablist region labeled by the label attribute, defaulting to a generic name", async () => {
    const el = await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    );
    await waitFor(() => {
      expect(el.shadowRoot?.querySelector('[role="tablist"]')).toHaveAttribute(
        "aria-label",
        "Sections",
      );
    });

    await act(async () => {
      el.setAttribute("label", "CORSIPP project reports");
    });
    await waitFor(() => {
      expect(el.shadowRoot?.querySelector('[role="tablist"]')).toHaveAttribute(
        "aria-label",
        "CORSIPP project reports",
      );
    });
  });

  it("reflects data-enhanced on the host once structural validation succeeds", async () => {
    const el = await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    );
    await waitFor(() => {
      expect(el).toHaveAttribute("data-enhanced");
    });
  });

  it("a rejected activate() (bad id) leaves a real, enabled tab reachable via the roving tab order", async () => {
    const el = (await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    )) as HTMLElement & {
      activate?: (id: string) => void;
    };
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    await act(async () => {
      el.activate?.("does-not-exist");
    });

    await waitFor(() => {
      const buttons = Array.from(
        el.shadowRoot?.querySelectorAll('[role="tab"]') ?? [],
      ) as HTMLButtonElement[];
      // Exactly one real, enabled tab has tabIndex 0 - a rejected request
      // must never leave every button at tabIndex -1 (which would strand
      // keyboard users out of the tablist entirely).
      const focusTargets = buttons.filter((b) => b.tabIndex === 0);
      expect(focusTargets).toHaveLength(1);
      expect(focusTargets[0]?.textContent).toBe("A");
    });
  });

  it("resets a panel removed from the DOM back to plain fallback state", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const el = (await act(async () =>
      mountTabs(
        '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
      ),
    )) as HTMLElement & { active?: string };
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });
    await act(async () => {
      el.active = "b";
    });
    await waitFor(() => {
      expect(el.querySelector('[id="b"]')).not.toHaveAttribute("hidden");
    });

    const tabB = el.querySelector('[id="b"]') as HTMLElement;
    await act(async () => {
      tabB.remove();

      document.body.appendChild(tabB);
    });
    hosts.push(tabB);

    await waitFor(() => {
      expect(tabB.hidden).toBe(false);
      expect(tabB.hasAttribute("inert")).toBe(false);
      expect(tabB.hasAttribute("role")).toBe(false);
      expect(tabB.hasAttribute("aria-labelledby")).toBe(false);
      expect(tabB.hasAttribute("tabindex")).toBe(false);
    });

    expect(warn.mock.calls).toEqual([
      [
        "met-tabs: only one <met-tab> child - an ordinary readable section needs no tab navigation - leaving fallback content in place.",
      ],
    ]);
  });

  it.each([
    ["missing", ""],
    ["empty", ' label=""'],
    ["whitespace-only", ' label="   "'],
  ])("does not enhance when a label is %s", async (_case, labelAttribute) => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await act(async () =>
      mountTabs(
        `<met-tab id="a"${labelAttribute}></met-tab><met-tab id="b" label="B"></met-tab>`,
      ),
    );

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith(expect.stringContaining("non-empty"));
    });
    expect(el.shadowRoot?.querySelector('[role="tablist"]')).toBeNull();
    expect((el.querySelector("#a") as HTMLElement).hidden).toBe(false);
    expect((el.querySelector("#b") as HTMLElement).hidden).toBe(false);
    spy.mockRestore();
  });

  it("reconciles the roving tab stop when the focused/active tab is disabled, renamed, or removed", async () => {
    for (const mutation of ["disable", "rename", "remove"] as const) {
      const el = await act(async () =>
        mountTabs(
          '<met-tab id="a" label="A"></met-tab>' +
            '<met-tab id="b" label="B"></met-tab>' +
            '<met-tab id="c" label="C"></met-tab>',
        ),
      );
      await waitFor(() => {
        expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(3);
      });

      const buttonB = Array.from(
        el.shadowRoot?.querySelectorAll('[role="tab"]') ?? [],
      ).find((button) => button.textContent === "B") as HTMLButtonElement;
      await act(async () => {
        buttonB.click();
        await Promise.resolve();
      });
      await waitFor(() =>
        expect(buttonB).toHaveAttribute("aria-selected", "true"),
      );

      const tabB = el.querySelector('[id="b"]') as HTMLElement;
      await act(async () => {
        if (mutation === "disable") tabB.setAttribute("disabled", "");
        if (mutation === "rename") tabB.id = "renamed-b";
        if (mutation === "remove") tabB.remove();
        await Promise.resolve();
      });

      await waitFor(() => {
        const buttons = Array.from(
          el.shadowRoot?.querySelectorAll('[role="tab"]') ?? [],
        ) as HTMLButtonElement[];
        const enabled = buttons.filter((button) => !button.disabled);
        const rovingTargets = enabled.filter((button) => button.tabIndex === 0);
        expect(rovingTargets).toHaveLength(1);
        expect(rovingTargets[0]?.textContent).toBe("A");
      });

      await act(async () => {
        el.remove();
        await Promise.resolve();
      });
      hosts = hosts.filter((host) => host !== el);
      window.history.replaceState(null, "", window.location.pathname);
    }
  });

  it("does not enhance (and leaves fallback content stacked) with only one tab", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const el = await act(async () =>
      mountTabs('<met-tab id="a" label="A"><p>Only.</p></met-tab>'),
    );

    // Give any effects a tick to run, then confirm no tablist chrome was built.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(el.shadowRoot?.querySelector('[role="tablist"]')).toBeNull();
    expect((el.querySelector("#a") as HTMLElement).hidden).toBe(false);

    expect(warn.mock.calls).toEqual([
      [
        "met-tabs: only one <met-tab> child - an ordinary readable section needs no tab navigation - leaving fallback content in place.",
      ],
    ]);
  });
});

describe("<met-tabs> stability", () => {
  it("does not re-scroll to the URL fragment target when a tab label changes", async () => {
    window.history.replaceState(null, "", "#deep");
    // The reveal scrolls the window (below any fixed header and pinned
    // strip - shared/scrollOffset.ts), not via `scrollIntoView`.
    const scroll = vi.fn();
    const original = window.scrollTo;
    await act(async () => {
      window.scrollTo = scroll as typeof window.scrollTo;
    });
    try {
      const el = await act(async () =>
        mountTabs(
          '<met-tab id="a" label="A"><p>a</p></met-tab>' +
            '<met-tab id="b" label="B"><p id="deep">deep</p></met-tab>',
        ),
      );
      await waitFor(() => expect(scroll).toHaveBeenCalled());
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      scroll.mockClear();

      await act(async () => {
        el.querySelector("#a")?.setAttribute("label", "Renamed");
      });
      await waitFor(() =>
        expect(el.shadowRoot?.textContent).toContain("Renamed"),
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        window.scrollTo = original;
      });
    }
  });
});

describe("<met-tabs> sticky default", () => {
  const wrapperOf = (el: HTMLElement) =>
    el.shadowRoot?.querySelector(".met-tabs__wrapper");

  it("docks always by default, but a nested tab set never docks unless it says so", async () => {
    const outer = mountTabs(
      '<met-tab id="o1" label="Outer"><met-tabs id="inner"><met-tab id="i1" label="I1">x</met-tab><met-tab id="i2" label="I2">y</met-tab></met-tabs></met-tab><met-tab id="o2" label="Outer 2">z</met-tab>',
    );
    const inner = outer.querySelector("#inner") as HTMLElement;
    await waitFor(() => {
      expect(wrapperOf(outer)).toHaveAttribute("data-sticky", "always");
      expect(wrapperOf(inner)).toBeTruthy();
    });
    expect(wrapperOf(inner)).not.toHaveAttribute("data-sticky");

    await act(async () => inner.setAttribute("sticky", "always"));
    await waitFor(() =>
      expect(wrapperOf(inner)).toHaveAttribute("data-sticky", "always"),
    );
  });

  it("an explicit sticky value still wins over the default", async () => {
    const el = mountTabs(
      '<met-tab id="s1" label="A">a</met-tab><met-tab id="s2" label="B">b</met-tab>',
    );
    el.setAttribute("sticky", "auto");
    await waitFor(() =>
      expect(wrapperOf(el)).toHaveAttribute("data-sticky", "auto"),
    );
    await act(async () => el.setAttribute("sticky", "none"));
    await waitFor(() => {
      expect(wrapperOf(el)).toBeTruthy();
      expect(wrapperOf(el)).not.toHaveAttribute("data-sticky");
    });
  });
});

describe("<met-tabs> sticky from the site config", () => {
  it("follows a site default, and an explicit attribute still wins", async () => {
    const { applyRuntimeConfig, __resetRuntimeConfigForTests } = await import(
      "../../shared/runtimeConfigStore"
    );
    try {
      await act(async () =>
        applyRuntimeConfig({ components: { tabs: { sticky: "auto" } } }),
      );
      const el = mountTabs(
        '<met-tab id="c1" label="A">a</met-tab><met-tab id="c2" label="B">b</met-tab>',
      );
      const wrapper = () => el.shadowRoot?.querySelector(".met-tabs__wrapper");
      await waitFor(() =>
        expect(wrapper()).toHaveAttribute("data-sticky", "auto"),
      );
      await act(async () => el.setAttribute("sticky", "always"));
      await waitFor(() =>
        expect(wrapper()).toHaveAttribute("data-sticky", "always"),
      );
    } finally {
      __resetRuntimeConfigForTests();
    }
  });
});
