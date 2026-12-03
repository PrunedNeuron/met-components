import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveStickyMode, useTabsSticky } from "./useTabsSticky";

describe("resolveStickyMode", () => {
  it.each([
    [undefined, "auto"],
    ["auto", "auto"],
    ["always", "always"],
    ["none", "none"],
    [true, "always"],
    ["", "always"],
    ["true", "always"],
    [false, "none"],
    ["false", "none"],
    ["sideways", "auto"],
  ])("%j -> %s", (value, expected) => {
    expect(resolveStickyMode(value)).toBe(expected);
  });
});

describe("useTabsSticky", () => {
  let observed: { cb: IntersectionObserverCallback }[] = [];

  function setup(mode: "auto" | "always" | "none") {
    observed = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback) {
          observed.push({ cb });
        }
        observe() {}
        disconnect() {}
      },
    );
    const host = document.createElement("met-tabs");
    const bar = document.createElement("div");
    // Tabs.css pins the bar; jsdom has no stylesheet, so pin it inline.
    bar.style.position = "sticky";
    host.append(bar);
    document.body.append(host);
    Object.defineProperty(bar, "offsetHeight", { value: 44 });
    const hook = renderHook(() =>
      useTabsSticky({
        mode,
        hostEl: host,
        barEl: bar,
        orientation: "horizontal",
      }),
    );
    return { host, bar, hook };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("publishes the strip height and capability while pinnable", () => {
    const { host, hook } = setup("always");
    expect(host).toHaveAttribute("data-stuck-capable");
    expect(host.style.getPropertyValue("--met-tabs-strip-height")).toBe("44px");
    hook.unmount();
    expect(host).not.toHaveAttribute("data-stuck-capable");
    expect(host.style.getPropertyValue("--met-tabs-strip-height")).toBe("");
  });

  it("publishes the viewport bleed and the strip's side", () => {
    const { host } = setup("always");
    expect(host).toHaveAttribute("data-strip-on-top");
    expect(host.style.getPropertyValue("--met-tabs-bleed-left")).toBe("0px");
    expect(host.style.getPropertyValue("--met-tabs-bleed-right")).toMatch(
      /^\d+px$/,
    );
  });

  it("never marks a strip stuck that CSS does not pin (short viewport)", () => {
    const { host, bar } = setup("auto");
    bar.style.position = "relative";
    host.getBoundingClientRect = () =>
      ({ top: -200, bottom: 800, width: 1000 }) as DOMRect;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    observed[0]?.cb(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    window.dispatchEvent(new Event("scroll"));
    expect(host).not.toHaveAttribute("data-stuck");
  });

  it("does nothing for none", () => {
    const { host } = setup("none");
    expect(host).not.toHaveAttribute("data-stuck-capable");
    expect(observed).toHaveLength(0);
  });

  it("marks the host stuck once its top scrolls above the pin line", () => {
    const { host } = setup("always");
    host.getBoundingClientRect = () =>
      ({ top: -200, bottom: 800, width: 1000 }) as DOMRect;
    const entry = { isIntersecting: true } as IntersectionObserverEntry;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    observed[0]?.cb([entry], {} as IntersectionObserver);
    return vi.waitFor(() => expect(host).toHaveAttribute("data-stuck"));
  });
});
