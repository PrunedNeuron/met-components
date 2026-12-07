import { renderHook } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DOCK_NARROW_QUERY,
  DOCK_SHORT_QUERY,
  dockAllowed,
  resolveStickyMode,
  useTabsDock,
} from "./useTabsDock";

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

function stubViewport({ narrow = false, short = false } = {}) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches:
      (query === DOCK_NARROW_QUERY && narrow) ||
      (query === DOCK_SHORT_QUERY && short),
    addEventListener() {},
    removeEventListener() {},
  }));
}

describe("dockAllowed", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps legacy unpinned on wide viewports under auto", () => {
    stubViewport();
    expect(dockAllowed("auto", "legacy")).toBe(false);
    expect(dockAllowed("auto", "soft")).toBe(true);
    expect(dockAllowed("always", "legacy")).toBe(true);
  });

  it("docks every variant on narrower viewports", () => {
    stubViewport({ narrow: true });
    expect(dockAllowed("auto", "legacy")).toBe(true);
  });

  it("never docks under auto in a short viewport, or with none", () => {
    stubViewport({ narrow: true, short: true });
    expect(dockAllowed("auto", "soft")).toBe(false);
    expect(dockAllowed("always", "soft")).toBe(true);
    expect(dockAllowed("none", "soft")).toBe(false);
  });
});

describe("useTabsDock", () => {
  let observed: { cb: IntersectionObserverCallback }[] = [];

  function setup(mode: "auto" | "always" | "none", variant = "soft") {
    observed = [];
    stubViewport();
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
    const dock = document.createElement("div");
    host.append(dock, bar);
    document.body.append(host);
    Object.defineProperty(dock, "offsetHeight", { value: 46 });
    const hook = renderHook(() =>
      useTabsDock({
        mode,
        variant,
        hostEl: host,
        barEl: bar,
        dockEl: dock,
        orientation: "horizontal",
      }),
    );
    return { host, bar, dock, hook };
  }

  function scrollTo(
    host: HTMLElement,
    bar: HTMLElement,
    hostRect: { top: number; bottom: number },
    barBottom: number,
  ) {
    host.getBoundingClientRect = () =>
      ({ ...hostRect, left: 0, right: 1000, width: 1000 }) as DOMRect;
    bar.getBoundingClientRect = () => ({ bottom: barBottom }) as DOMRect;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    act(() => {
      observed[0]?.cb(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      window.dispatchEvent(new Event("scroll"));
    });
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("publishes the dock height and the viewport bleed while dockable", () => {
    const { host, hook } = setup("always");
    expect(host).toHaveAttribute("data-dockable");
    expect(host.style.getPropertyValue("--met-tabs-strip-height")).toBe("46px");
    expect(host.style.getPropertyValue("--met-tabs-bleed-left")).toBe("0px");
    expect(hook.result.current.allowed).toBe(true);
    hook.unmount();
    expect(host).not.toHaveAttribute("data-dockable");
    expect(host.style.getPropertyValue("--met-tabs-strip-height")).toBe("");
  });

  it("does nothing for none, or legacy on a wide viewport", () => {
    expect(setup("none").host).not.toHaveAttribute("data-dockable");
    document.body.innerHTML = "";
    const { host, hook } = setup("auto", "legacy");
    expect(host).not.toHaveAttribute("data-dockable");
    expect(hook.result.current.allowed).toBe(false);
    expect(observed).toHaveLength(0);
  });

  it("docks once the strip has scrolled away above the panels", async () => {
    const { host, bar } = setup("always");
    scrollTo(host, bar, { top: -400, bottom: 900 }, -340);
    await vi.waitFor(() => expect(host).toHaveAttribute("data-docked"));
  });

  it("stays undocked while the strip is still in view", () => {
    const { host, bar } = setup("always");
    scrollTo(host, bar, { top: 100, bottom: 900 }, 150);
    expect(host).not.toHaveAttribute("data-docked");
  });

  it("undocks when only the panels' last lines remain", () => {
    const { host, bar } = setup("always");
    scrollTo(host, bar, { top: -2000, bottom: 60 }, -1940);
    expect(host).not.toHaveAttribute("data-docked");
  });
});
