import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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

afterEach(() => {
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

describe("<met-tabs> custom element (real attribute path)", () => {
  it("is registered under the canonical tag, with no legacy alias", () => {
    expect(customElements.get("met-tabs")).toBeDefined();
    expect(customElements.get("wiki-tabs")).toBeUndefined();
  });

  it("builds a tablist for each nested <met-tab> child, and hides inactive panels", async () => {
    const el = mountTabs(
      '<met-tab id="abstract" label="Abstract"><p>Abstract text.</p></met-tab>' +
        '<met-tab id="2025" label="2025"><p>2025 text.</p></met-tab>',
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
    const el = mountTabs(
      '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
    );
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    const newTab = document.createElement("met-tab");
    newTab.id = "c";
    newTab.setAttribute("label", "C");
    el.appendChild(newTab);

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
    const el = mountTabs(
      '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
    ) as HTMLElement & { active?: string };
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    el.active = "b";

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
    const el = mountTabs(
      '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
    ) as HTMLElement & { active?: string };
    await waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    const events: CustomEvent[] = [];
    el.addEventListener("met-tabs-change", (event) => {
      events.push(event as CustomEvent);
    });

    el.active = "b";
    await waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]?.detail).toEqual({
      active: "b",
      previous: "a",
      source: "api",
    });

    // Setting the SAME value again is a no-op - no duplicate event.
    el.active = "b";
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toHaveLength(1);
  });

  it("a disabled tab's button carries the native disabled attribute and is skipped as a fallback active tab", async () => {
    const el = mountTabs(
      '<met-tab id="a" label="A" disabled></met-tab><met-tab id="b" label="B"></met-tab>',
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
    const el = mountTabs(
      '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
    );
    await waitFor(() => {
      expect(el.shadowRoot?.querySelector('[role="tablist"]')).toHaveAttribute(
        "aria-label",
        "Tabbed content",
      );
    });

    el.setAttribute("label", "CORSIPP project reports");
    await waitFor(() => {
      expect(el.shadowRoot?.querySelector('[role="tablist"]')).toHaveAttribute(
        "aria-label",
        "CORSIPP project reports",
      );
    });
  });

  it("reflects data-enhanced on the host once structural validation succeeds", async () => {
    const el = mountTabs(
      '<met-tab id="a" label="A"></met-tab><met-tab id="b" label="B"></met-tab>',
    );
    await waitFor(() => {
      expect(el).toHaveAttribute("data-enhanced");
    });
  });

  it("does not enhance (and leaves fallback content stacked) with only one tab", async () => {
    const el = mountTabs('<met-tab id="a" label="A"><p>Only.</p></met-tab>');

    // Give any effects a tick to run, then confirm no tablist chrome was built.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(el.shadowRoot?.querySelector('[role="tablist"]')).toBeNull();
    expect((el.querySelector("#a") as HTMLElement).hidden).toBe(false);
  });
});
