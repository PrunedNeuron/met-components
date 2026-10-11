import { render } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { useKeyboardScrollable } from "./useKeyboardScrollable";

function Probe({ label, wide }: { label: string; wide: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useKeyboardScrollable(ref, label, "pre");
  return (
    <div ref={ref}>
      <pre data-wide={wide} />
    </div>
  );
}

/** jsdom has no layout: make the <pre> report overflow on demand. */
function stubOverflow(pre: HTMLElement) {
  Object.defineProperty(pre, "scrollWidth", {
    get: () => (pre.dataset.wide === "true" ? 500 : 100),
  });
  Object.defineProperty(pre, "clientWidth", { get: () => 100 });
}

describe("useKeyboardScrollable", () => {
  it("relabels after the effect restarts and releases what it added", () => {
    const { container, rerender } = render(
      <Probe label="HTML code" wide={false} />,
    );
    const pre = container.querySelector("pre") as HTMLElement;
    stubOverflow(pre);
    rerender(<Probe label="HTML code" wide />);
    rerender(<Probe label="React code" wide />);
    expect(pre.getAttribute("aria-label")).toBe("React code");
    expect(pre.tabIndex).toBe(0);
    rerender(<Probe label="DokuWiki code" wide={false} />);
    expect(pre.hasAttribute("tabindex")).toBe(false);
    expect(pre.hasAttribute("aria-label")).toBe(false);
  });

  it("never removes a tabindex it did not add", () => {
    function Own() {
      const ref = useRef<HTMLDivElement | null>(null);
      useKeyboardScrollable(ref, "x", "pre");
      return (
        <div ref={ref}>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the case under test. */}
          <pre tabIndex={0} />
        </div>
      );
    }
    const { container, unmount } = render(<Own />);
    const pre = container.querySelector("pre") as HTMLElement;
    unmount();
    expect(pre.tabIndex).toBe(0);
  });
});
