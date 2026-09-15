import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetRuntimeConfigForTests,
  loadRuntimeConfig,
} from "./runtimeConfigStore";
import { useLightboxCaptionHeight } from "./useLightboxCaptionHeight";

/**
 * jsdom performs no real layout - every `getComputedStyle`/`offsetHeight`/
 * `clientHeight` read the hook relies on is stubbed by hand here to a
 * fixed, deterministic value, the same technique this codebase already
 * uses wherever a hook depends on real browser layout (see
 * useJustifiedLayout.test.tsx's own ResizeObserver stubbing). The exact
 * numbers below are chosen only to land the algorithm in its
 * "not enough room for both at natural size" branch (shared/
 * useLightboxCaptionHeight.ts's own header comment) - the one branch that
 * actually consults `maxShareOfAvailable`/`toggleAllowanceLines`, which is
 * what this file exists to prove reads through to `runtimeConfigStore.ts`
 * rather than a frozen build-time constant.
 */
function stubLayout({
  dialog,
  viewport,
  caption,
  captionBody,
  img,
}: {
  dialog: HTMLElement;
  viewport: HTMLElement;
  caption: HTMLElement;
  captionBody: HTMLElement;
  img: HTMLImageElement;
}) {
  Object.defineProperty(dialog, "clientHeight", {
    value: 600,
    configurable: true,
  });
  vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
    if (el === dialog) {
      return {
        paddingTop: "0px",
        paddingBottom: "0px",
        gridTemplateRows: "0px 600px 0px",
      } as CSSStyleDeclaration;
    }
    if (el === caption) {
      return {
        marginTop: "0px",
        lineHeight: "20px",
        fontSize: "16px",
      } as CSSStyleDeclaration;
    }
    if (el === viewport) {
      return { minHeight: "100px" } as CSSStyleDeclaration;
    }
    return {} as CSSStyleDeclaration;
  });
  const stage = document.createElement("div");
  stage.appendChild(viewport);
  Object.defineProperty(stage, "clientWidth", {
    value: 800,
    configurable: true,
  });
  Object.defineProperty(img, "naturalWidth", {
    value: 1600,
    configurable: true,
  });
  Object.defineProperty(img, "naturalHeight", {
    value: 900,
    configurable: true,
  });
  // A tall caption body - real content height in px, well beyond what
  // fits alongside the image at its own natural size (450px at this
  // stage width), forcing the "not enough room for both" branch.
  Object.defineProperty(captionBody, "scrollHeight", {
    value: 500,
    configurable: true,
  });
  Object.defineProperty(viewport, "offsetHeight", {
    value: 300,
    configurable: true,
  });
}

afterEach(() => {
  __resetRuntimeConfigForTests();
  vi.restoreAllMocks();
});

describe("useLightboxCaptionHeight - runtime lightbox-caption config wiring", () => {
  it("changes the computed --met-lightbox-caption-cap once a runtime override changes maxShareOfAvailable", async () => {
    const dialog = document.createElement("dialog");
    const viewport = document.createElement("div");
    const caption = document.createElement("figcaption");
    const captionBody = document.createElement("div");
    captionBody.className = "met-lightbox-caption-body";
    caption.appendChild(captionBody);
    const img = document.createElement("img");
    viewport.appendChild(img);
    dialog.appendChild(viewport);
    dialog.appendChild(caption);
    document.body.appendChild(dialog);

    stubLayout({ dialog, viewport, caption, captionBody, img });

    const { result, rerender } = renderHook(() =>
      useLightboxCaptionHeight(dialog, viewport, caption),
    );
    rerender();
    const builtinCap = caption.style.getPropertyValue(
      "--met-lightbox-caption-cap",
    );
    expect(builtinCap).not.toBe("");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () =>
          Promise.resolve({
            lightbox: { caption: { maxShareOfAvailable: 0.05 } },
          }),
      }),
    );
    await loadRuntimeConfig("/config.json");

    const overriddenCap = caption.style.getPropertyValue(
      "--met-lightbox-caption-cap",
    );
    expect(overriddenCap).not.toBe(builtinCap);

    result.current;
    document.body.removeChild(dialog);
    vi.unstubAllGlobals();
  });
});
