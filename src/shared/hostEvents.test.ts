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

  describe("cancelable events", () => {
    it("defaults to non-cancelable and returns true (proceed) even with a listener", () => {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      host.addEventListener("met-figure-request-open", (e) =>
        e.preventDefault(),
      );

      const proceed = dispatchHostEvent(shadow, "met-figure-request-open", {});
      expect(proceed).toBe(true);
      host.remove();
    });

    it("cancelable:true - returns false when a listener calls preventDefault()", () => {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
      host.addEventListener("met-figure-request-open", (e) =>
        e.preventDefault(),
      );

      const proceed = dispatchHostEvent(
        shadow,
        "met-figure-request-open",
        {},
        true,
      );
      expect(proceed).toBe(false);
      host.remove();
    });

    it("cancelable:true - returns true when nothing prevents it", () => {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      document.body.appendChild(host);

      const proceed = dispatchHostEvent(
        shadow,
        "met-figure-request-open",
        {},
        true,
      );
      expect(proceed).toBe(true);
      host.remove();
    });

    it("returns true (proceed) when container is missing - no interception mechanism to defer to", () => {
      expect(
        dispatchHostEvent(undefined, "met-figure-request-open", {}, true),
      ).toBe(true);
    });
  });
});
