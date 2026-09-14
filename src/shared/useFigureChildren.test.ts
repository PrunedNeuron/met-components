import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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

  it("starts with an undefined descriptor, then picks it up from met-figure-state-change", () => {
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
    act(() => {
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
