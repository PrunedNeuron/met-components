import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useScrollLock } from "./useScrollLock";

function Harness({ active }: { active: boolean }) {
  useScrollLock(active);
  return null;
}

afterEach(() => {
  // Belt-and-suspenders: make sure one test's lock state can never leak
  // into the next, regardless of what a test above actually asserted.
  document.body.style.position = "";
  document.body.style.top = "";
  document.body.style.width = "";
  document.body.style.overflow = "";
  document.body.style.paddingRight = "";
  window.scrollTo(0, 0);
});

describe("useScrollLock", () => {
  it("does nothing when inactive", () => {
    render(<Harness active={false} />);
    expect(document.body.style.position).toBe("");
  });

  it("takes the body out of flow (position:fixed) when active - not just overflow:hidden, which was confirmed insufficient against window.scrollTo in real-browser testing", () => {
    render(<Harness active={true} />);
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("restores the body's previous position/top/width/overflow on unmount", () => {
    document.body.style.overflow = "auto";
    const { unmount } = render(<Harness active={true} />);
    expect(document.body.style.position).toBe("fixed");
    unmount();
    expect(document.body.style.position).toBe("");
    expect(document.body.style.overflow).toBe("auto");
  });

  it("stays locked while ANY instance is still active (ref-counted, not a plain boolean)", () => {
    const a = render(<Harness active={true} />);
    const b = render(<Harness active={true} />);
    expect(document.body.style.position).toBe("fixed");

    a.unmount();
    // b is still active - unlocking must NOT have happened yet.
    expect(document.body.style.position).toBe("fixed");

    b.unmount();
    expect(document.body.style.position).toBe("");
  });

  it("locks and unlocks again when active toggles off then on", () => {
    const { rerender } = render(<Harness active={true} />);
    expect(document.body.style.position).toBe("fixed");

    rerender(<Harness active={false} />);
    expect(document.body.style.position).toBe("");

    rerender(<Harness active={true} />);
    expect(document.body.style.position).toBe("fixed");
  });

  it("pins body.style.top to the negative of the current scroll position", () => {
    Object.defineProperty(window, "scrollY", {
      value: 240,
      configurable: true,
    });
    render(<Harness active={true} />);
    expect(document.body.style.top).toBe("-240px");
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("restores the page's own pre-existing paddingRight on unlock, rather than wiping it - a real, previously-shipping bug: unlock() used to unconditionally clear paddingRight to empty string regardless of what was there before this hook ever touched it", () => {
    document.body.style.paddingRight = "12px";
    const { unmount } = render(<Harness active={true} />);
    // While locked, paddingRight may legitimately be increased further
    // for scrollbar compensation (jsdom reports 0 scrollbar width, so no
    // change is expected here specifically) - the real assertion is what
    // happens on UNLOCK.
    unmount();
    expect(document.body.style.paddingRight).toBe("12px");
  });
});
