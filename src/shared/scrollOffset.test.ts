import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollIntoViewBelowChrome, stickyOffset } from "./scrollOffset";

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.removeProperty("--met-tabs-sticky-top");
  vi.restoreAllMocks();
});

describe("scrollOffset", () => {
  it("adds the site offset and a pinned strip's height", () => {
    document.documentElement.style.setProperty("--met-tabs-sticky-top", "50px");
    document.body.innerHTML = `<met-tabs data-stuck-capable style="--met-tabs-strip-height: 44px"><met-tab><p id="t"></p></met-tab></met-tabs>`;
    const target = document.getElementById("t") as HTMLElement;
    expect(stickyOffset(target)).toBe(94);
    document.querySelector("met-tabs")?.removeAttribute("data-stuck-capable");
    expect(stickyOffset(target)).toBe(50);
  });

  it("scrolls the target to just below the chrome", () => {
    document.body.innerHTML = `<p id="t"></p>`;
    const target = document.getElementById("t") as HTMLElement;
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue({
      top: 500,
      height: 20,
    } as DOMRect);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    scrollIntoViewBelowChrome(target, { smooth: false });
    expect(scrollTo).toHaveBeenCalledWith({
      top: window.scrollY + 500 - 12,
      behavior: "auto",
    });
  });
});
