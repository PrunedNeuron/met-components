import { describe, expect, it, vi } from "vitest";
import { dispatchHostEvent } from "./hostEvents";

describe("dispatchHostEvent", () => {
  it("dispatches a bubbling, composed CustomEvent on the ShadowRoot's host element", () => {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    document.body.appendChild(host);
    const handler = vi.fn();
    host.addEventListener("met-figure-open", handler);

    dispatchHostEvent(shadow, "met-figure-open", { index: 2 });

    expect(handler).toHaveBeenCalledTimes(1);
    const event = handler.mock.calls[0]?.[0] as CustomEvent;
    expect(event.detail).toEqual({ index: 2 });
    expect(event.bubbles).toBe(true);
    expect(event.composed).toBe(true);
    host.remove();
  });

  it("is a safe no-op when container is undefined - plain React usage with no custom element", () => {
    expect(() =>
      dispatchHostEvent(undefined, "met-figure-open", { index: 0 }),
    ).not.toThrow();
  });

  it("is a safe no-op when container isn't a real ShadowRoot", () => {
    expect(() =>
      dispatchHostEvent({}, "met-figure-open", { index: 0 }),
    ).not.toThrow();
  });
});
