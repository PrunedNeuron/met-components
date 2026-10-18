import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setFigureDescriptor } from "./figureDescriptor";
import { FIGURE_STATE_CHANGE_EVENT } from "./figureEvents";
import { useFigureChildren } from "./useFigureChildren";

let hosts: HTMLElement[] = [];

function makeShadowHost(childTagNames: string[] = []) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  hosts.push(host);
  const shadow = host.attachShadow({ mode: "open" });
  for (const tag of childTagNames) {
    host.appendChild(document.createElement(tag));
  }
  return { host, shadow };
}

afterEach(() => {
  for (const host of hosts) host.remove();
  hosts = [];
});

describe("useFigureChildren", () => {
  it("returns an empty list when container is undefined (the plain-React-component case)", () => {
    const { result } = renderHook(() => useFigureChildren(undefined));
    expect(result.current).toEqual([]);
  });

  it("finds met-figure and wiki-figure light-DOM children, ignoring other elements", () => {
    const { host, shadow } = makeShadowHost([
      "met-figure",
      "div",
      "wiki-figure",
    ]);
    const { result } = renderHook(() => useFigureChildren(shadow));

    expect(result.current).toHaveLength(2);
    expect(result.current[0]?.element).toBe(host.children[0]);
    expect(result.current[1]?.element).toBe(host.children[2]);
  });

  it("assigns each child a stable, unique slot attribute", () => {
    const { host, shadow } = makeShadowHost(["met-figure", "met-figure"]);
    const { result } = renderHook(() => useFigureChildren(shadow));

    const [first, second] = result.current;
    expect(first?.slotName).toBeTruthy();
    expect(second?.slotName).toBeTruthy();
    expect(first?.slotName).not.toBe(second?.slotName);
    expect(host.children[0]).toHaveAttribute("slot", first?.slotName);
    expect(host.children[1]).toHaveAttribute("slot", second?.slotName);
  });

  it("starts with an undefined descriptor, then picks it up once the child reports state (durable store + met-figure-state-change as the re-read signal)", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const { result } = renderHook(() => useFigureChildren(shadow));

    expect(result.current[0]?.descriptor).toBeUndefined();

    const child = host.children[0] as HTMLElement;
    const descriptor = {
      src: "a.png",
      alt: "",
      lightbox: true,
      zoomable: true,
      maxZoom: 4,
    };
    // Mirrors what Figure.tsx's own effect actually does: write the
    // durable record BEFORE dispatching the event - the event itself
    // carries no payload the hook reads directly (see
    // figureDescriptor.ts's own comment on why).
    act(() => {
      setFigureDescriptor(child, descriptor);
      child.dispatchEvent(
        new CustomEvent(FIGURE_STATE_CHANGE_EVENT, {
          detail: descriptor,
          bubbles: true,
          composed: true,
        }),
      );
    });

    expect(result.current[0]?.descriptor).toEqual(descriptor);
  });

  it("upgrade-order independence: a child's descriptor set before this hook ever mounts is picked up on the very first sync", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement;
    const descriptor = {
      src: "already-upgraded.png",
      alt: "",
      lightbox: false,
      zoomable: false,
      maxZoom: 4,
    };
    // Simulates a child Figure that upgraded and reported its state
    // BEFORE the parent FigureGrid (this hook) even connected - no event
    // is dispatched here at all, since by the time a real FigureGrid
    // starts listening, that earlier event is long gone. Only the
    // durable record - written synchronously before Figure.tsx's own
    // dispatch - survives that ordering.
    setFigureDescriptor(child, descriptor);

    const { result } = renderHook(() => useFigureChildren(shadow));

    expect(result.current[0]?.descriptor).toEqual(descriptor);
  });

  it("ignores met-figure-state-change events from elements that aren't its own figure children", () => {
    const { shadow } = makeShadowHost(["met-figure"]);
    const { result } = renderHook(() => useFigureChildren(shadow));

    const stray = document.createElement("div");
    act(() => {
      stray.dispatchEvent(
        new CustomEvent(FIGURE_STATE_CHANGE_EVENT, {
          detail: { src: "x" },
          bubbles: true,
          composed: true,
        }),
      );
    });

    expect(result.current[0]?.descriptor).toBeUndefined();
  });

  it("reacts to children being added/removed (MutationObserver)", async () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const { result } = renderHook(() => useFigureChildren(shadow));
    expect(result.current).toHaveLength(1);

    const added = document.createElement("met-figure");
    await act(async () => {
      host.appendChild(added);
      // MutationObserver callbacks run as a microtask.
      await Promise.resolve();
    });
    expect(result.current).toHaveLength(2);

    await act(async () => {
      host.removeChild(added);
      await Promise.resolve();
    });
    expect(result.current).toHaveLength(1);
  });

  it("preserves and restores an authored slot attribute once a child is removed", async () => {
    const { host, shadow } = makeShadowHost([]);
    const child = document.createElement("met-figure");
    child.setAttribute("slot", "author-provided");
    host.appendChild(child);

    renderHook(() => useFigureChildren(shadow));
    expect(child.getAttribute("slot")).not.toBe("author-provided");

    await act(async () => {
      host.removeChild(child);
      await Promise.resolve();
    });

    expect(child.getAttribute("slot")).toBe("author-provided");
  });

  it("removes the slot attribute entirely on removal when the child never had one authored", async () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement;
    expect(child.hasAttribute("slot")).toBe(false);

    renderHook(() => useFigureChildren(shadow));
    expect(child.hasAttribute("slot")).toBe(true);

    await act(async () => {
      host.removeChild(child);
      await Promise.resolve();
    });

    expect(child.hasAttribute("slot")).toBe(false);
  });

  it("restores every tracked child's slot on unmount", () => {
    const { host, shadow } = makeShadowHost([]);
    const child = document.createElement("met-figure");
    child.setAttribute("slot", "keep-me");
    host.appendChild(child);

    const { unmount } = renderHook(() => useFigureChildren(shadow));
    expect(child.getAttribute("slot")).not.toBe("keep-me");

    unmount();

    expect(child.getAttribute("slot")).toBe("keep-me");
  });

  it("derives recognized Figure tag names from the Figure contract, not a separate hardcoded list", async () => {
    const { figureContract } = await import("../contracts/figure.contract");
    const { host, shadow } = makeShadowHost([figureContract.tag]);
    const { result } = renderHook(() => useFigureChildren(shadow));

    expect(result.current).toHaveLength(1);
    expect(result.current[0]?.element).toBe(host.children[0]);
  });

  it("injects a figureDefaults key onto a child that hasn't set it explicitly", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & { fit?: string };

    renderHook(() => useFigureChildren(shadow, { fit: "cover" }));

    expect(child.fit).toBe("cover");
  });

  it("never overrides a child's explicit HTML attribute for that key", () => {
    const { host, shadow } = makeShadowHost([]);
    const child = document.createElement("met-figure");
    child.setAttribute("fit", "original");
    host.appendChild(child);

    renderHook(() => useFigureChildren(shadow, { fit: "cover" }));

    expect((child as HTMLElement & { fit?: string }).fit).toBeUndefined();
    expect(child.getAttribute("fit")).toBe("original");
  });

  it("never overrides a child's explicit JS property value for that key", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & { fit?: string };
    child.fit = "original";

    renderHook(() => useFigureChildren(shadow, { fit: "cover" }));

    expect(child.fit).toBe("original");
  });

  it("reverts an injected key back to unset once figureDefaults no longer mentions it, if nothing else has claimed it since", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & { fit?: string };

    const { rerender } = renderHook(
      ({ defaults }: { defaults: Record<string, unknown> | undefined }) =>
        useFigureChildren(shadow, defaults),
      {
        initialProps: { defaults: { fit: "cover" } as Record<string, unknown> },
      },
    );
    expect(child.fit).toBe("cover");

    rerender({ defaults: {} });
    expect(child.fit).toBeUndefined();
  });

  it("does not revert a key that was injected but has since been explicitly overridden by something else", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & { fit?: string };

    const { rerender } = renderHook(
      ({ defaults }: { defaults: Record<string, unknown> | undefined }) =>
        useFigureChildren(shadow, defaults),
      {
        initialProps: { defaults: { fit: "cover" } as Record<string, unknown> },
      },
    );
    expect(child.fit).toBe("cover");

    // Something else (simulating a later authoring change) claims it.
    child.fit = "original";

    rerender({ defaults: {} });
    expect(child.fit).toBe("original");
  });

  it("restores an injected default to unset when the child is removed, then removes bookkeeping", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & { fit?: string };

    const { unmount } = renderHook(() =>
      useFigureChildren(shadow, { fit: "cover" }),
    );
    expect(child.fit).toBe("cover");

    unmount();
    expect(child.fit).toBeUndefined();
  });

  it("keeps ownership of an injected default even after its own reflected attribute appears (does not mistake its own reflection for authoring)", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & { fit?: string };

    const { rerender } = renderHook(
      ({ defaults }: { defaults: Record<string, unknown> | undefined }) =>
        useFigureChildren(shadow, defaults),
      {
        initialProps: { defaults: { fit: "cover" } as Record<string, unknown> },
      },
    );
    expect(child.fit).toBe("cover");

    // Simulates a real Custom Element's property setter reflecting the
    // injection back to its HTML attribute (most Figure props do this by
    // default - see defineMetElement.ts's shouldReflectToAttribute) -
    // this test's plain, unregistered element doesn't do that
    // automatically, so it's reproduced by hand here. Without the fix,
    // the next pass sees this attribute and mistakes it for the author
    // having written `fit="cover"` themselves.
    child.setAttribute("fit", "cover");

    // Triggers another sync pass with figureDefaults UNCHANGED (a state-
    // change event, the same trigger a re-rendering child's own reflected
    // attribute change would realistically cause) - if ownership were
    // wrongly lost here, this pass alone wouldn't be directly observable
    // yet (the value is still "cover" either way); the real proof is the
    // revert below.
    act(() => {
      child.dispatchEvent(
        new CustomEvent(FIGURE_STATE_CHANGE_EVENT, { bubbles: true }),
      );
    });

    // figureDefaults no longer wants this key - if ownership survived the
    // reflected attribute above, it reverts to unset. If the bug were
    // present, this key would have been (wrongly) treated as author-
    // owned the moment its own reflected attribute appeared, and would
    // stay stuck at "cover" forever instead.
    rerender({ defaults: {} });
    expect(child.fit).toBeUndefined();
  });

  it("does not infinite-loop when figureDefaults is a fresh object with identical content on every render", () => {
    let renderCount = 0;
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & { fit?: string };

    function useHarness() {
      renderCount += 1;
      // A brand-new object every call, deliberately - the exact caller
      // pattern (an inline object literal) that previously triggered an
      // infinite update loop before the content-signature comparison was
      // added (see useFigureChildren.ts's own comment).
      return useFigureChildren(shadow, { fit: "cover" });
    }
    renderHook(() => useHarness());

    expect(child.fit).toBe("cover");
    // A handful of renders (React's own commit + effect passes) is
    // expected; anything runaway indicates the loop came back.
    expect(renderCount).toBeLessThan(10);
  });

  it("applies multiple figureDefaults keys independently in one pass", () => {
    const { host, shadow } = makeShadowHost(["met-figure"]);
    const child = host.children[0] as HTMLElement & {
      fit?: string;
      variant?: string;
    };

    renderHook(() =>
      useFigureChildren(shadow, { fit: "cover", variant: "card" }),
    );

    expect(child.fit).toBe("cover");
    expect(child.variant).toBe("card");
  });

  it("returns an empty list once container becomes undefined again", () => {
    const { shadow } = makeShadowHost(["met-figure"]);
    const { result, rerender } = renderHook(
      ({ container }: { container: unknown }) => useFigureChildren(container),
      { initialProps: { container: shadow as unknown } },
    );
    expect(result.current).toHaveLength(1);

    rerender({ container: undefined });
    expect(result.current).toEqual([]);
  });
});

describe("useFigureChildren work avoidance", () => {
  const report = (el: Element, descriptor?: object) =>
    act(() => {
      if (descriptor)
        setFigureDescriptor(el as HTMLElement, descriptor as never);
      el.dispatchEvent(
        new CustomEvent(FIGURE_STATE_CHANGE_EVENT, {
          bubbles: true,
          composed: true,
        }),
      );
    });

  it("keeps the same children array for a state change that altered nothing", () => {
    const { host, shadow } = makeShadowHost(["met-figure", "met-figure"]);
    const { result } = renderHook(() => useFigureChildren(shadow));
    report(host.children[0] as Element, { src: "a.png", alt: "" });
    const before = result.current;
    report(host.children[0] as Element);
    expect(result.current).toBe(before);
  });

  it("refreshes only the child that changed", () => {
    const { host, shadow } = makeShadowHost(["met-figure", "met-figure"]);
    const { result } = renderHook(() => useFigureChildren(shadow));
    const [first] = result.current;
    report(host.children[1] as Element, { src: "b.png", alt: "" });
    expect(result.current[0]).toBe(first);
    expect(result.current[1]?.descriptor).toEqual({ src: "b.png", alt: "" });
  });
});
