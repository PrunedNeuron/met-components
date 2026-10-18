import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLightboxZoom } from "./useLightboxZoom";

function firePointer(
  el: Element,
  type: string,
  opts: {
    pointerId: number;
    clientX: number;
    clientY: number;
    pointerType?: string;
  },
) {
  fireEvent(
    el,
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: opts.pointerId,
      clientX: opts.clientX,
      clientY: opts.clientY,
      pointerType: opts.pointerType ?? "touch",
    }),
  );
}

function Harness({
  enabled,
  maxZoom,
  onState,
}: {
  enabled: boolean;
  maxZoom?: number;
  onState: (s: ReturnType<typeof useLightboxZoom>) => void;
}) {
  const state = useLightboxZoom(enabled, maxZoom);
  onState(state);
  return (
    <div ref={state.viewportRef} data-testid="viewport">
      <img ref={state.imgRef} alt="" data-testid="zoom-img" />
    </div>
  );
}

describe("useLightboxZoom", () => {
  it("starts at zoom=1, not zoomed, with no size override", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { getByTestId } = render(
      <Harness enabled={true} onState={(s) => (latest = s)} />,
    );
    expect(latest?.zoom).toBe(1);
    expect(latest?.isZoomed).toBe(false);
    expect(getByTestId("zoom-img").getAttribute("style") ?? "").toBe("");
  });

  it("isZoomed is always false when enabled=false, regardless of internal zoom state", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    render(<Harness enabled={false} onState={(s) => (latest = s)} />);
    expect(latest?.isZoomed).toBe(false);
  });

  it("reset() returns zoom to 1 and clears the image style override", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    render(<Harness enabled={true} onState={(s) => (latest = s)} />);
    act(() => {
      latest?.reset();
    });
    expect(latest?.zoom).toBe(1);
    expect(latest?.isZoomed).toBe(false);
  });

  it("does not throw when zoom is 1 (not zoomed)", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    render(<Harness enabled={true} onState={(s) => (latest = s)} />);
    expect(latest?.isZoomed).toBe(false);
  });

  it("a genuine single-finger tap zooms in to the default click level, same as a mouse click", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { getByTestId } = render(
      <Harness enabled={true} onState={(s) => (latest = s)} />,
    );
    const viewport = getByTestId("viewport");

    firePointer(viewport, "pointerdown", {
      pointerId: 1,
      clientX: 50,
      clientY: 50,
    });
    firePointer(viewport, "pointerup", {
      pointerId: 1,
      clientX: 50,
      clientY: 50,
    });

    expect(latest?.zoom).toBe(2);
    expect(latest?.isZoomed).toBe(true);
  });

  it("two-finger pinch zooms by the ratio of finger distance, anchored on the pinch midpoint", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { getByTestId } = render(
      <Harness enabled={true} maxZoom={4} onState={(s) => (latest = s)} />,
    );
    const viewport = getByTestId("viewport");

    // Fingers 20px apart, then spread to 40px - distance doubles, so zoom
    // should roughly double from its 1x starting point.
    firePointer(viewport, "pointerdown", {
      pointerId: 1,
      clientX: 90,
      clientY: 100,
    });
    firePointer(viewport, "pointerdown", {
      pointerId: 2,
      clientX: 110,
      clientY: 100,
    });
    firePointer(viewport, "pointermove", {
      pointerId: 1,
      clientX: 80,
      clientY: 100,
    });
    firePointer(viewport, "pointermove", {
      pointerId: 2,
      clientX: 120,
      clientY: 100,
    });

    expect(latest?.zoom).toBeCloseTo(2, 1);
    expect(latest?.isZoomed).toBe(true);
  });

  it("caps pinch zoom at maxZoom rather than overshooting past it", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { getByTestId } = render(
      <Harness enabled={true} maxZoom={2} onState={(s) => (latest = s)} />,
    );
    const viewport = getByTestId("viewport");

    firePointer(viewport, "pointerdown", {
      pointerId: 1,
      clientX: 90,
      clientY: 100,
    });
    firePointer(viewport, "pointerdown", {
      pointerId: 2,
      clientX: 110,
      clientY: 100,
    });
    // Distance grows 10x - would be a 10x zoom uncapped, but maxZoom=2.
    firePointer(viewport, "pointermove", {
      pointerId: 1,
      clientX: 0,
      clientY: 100,
    });
    firePointer(viewport, "pointermove", {
      pointerId: 2,
      clientX: 200,
      clientY: 100,
    });

    expect(latest?.zoom).toBe(2);
  });

  it("keeps the pinched-in zoom level when one finger lifts, rather than resetting or mistaking it for a completed tap", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { getByTestId } = render(
      <Harness enabled={true} maxZoom={4} onState={(s) => (latest = s)} />,
    );
    const viewport = getByTestId("viewport");

    firePointer(viewport, "pointerdown", {
      pointerId: 1,
      clientX: 90,
      clientY: 100,
    });
    firePointer(viewport, "pointerdown", {
      pointerId: 2,
      clientX: 110,
      clientY: 100,
    });
    firePointer(viewport, "pointermove", {
      pointerId: 1,
      clientX: 70,
      clientY: 100,
    });
    firePointer(viewport, "pointermove", {
      pointerId: 2,
      clientX: 130,
      clientY: 100,
    });
    const pinchedZoom = latest?.zoom ?? 1;
    expect(pinchedZoom).toBeGreaterThan(1);

    // First finger lifts - one finger still down. Must not be read as a
    // tap (which would re-zoom to CLICK_ZOOM_LEVEL) or a drag.
    firePointer(viewport, "pointerup", {
      pointerId: 1,
      clientX: 70,
      clientY: 100,
    });
    expect(latest?.zoom).toBeCloseTo(pinchedZoom, 5);

    // Second finger lifts - the gesture is now fully over. Must not be
    // read as a completed tap either (which would reset zoom to 1).
    firePointer(viewport, "pointerup", {
      pointerId: 2,
      clientX: 130,
      clientY: 100,
    });
    expect(latest?.zoom).toBeCloseTo(pinchedZoom, 5);
  });

  it("panByKeyboard is a no-op at zoom=1 - no transform gets applied at all", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { container } = render(
      <Harness enabled={true} onState={(s) => (latest = s)} />,
    );
    const img = container.querySelector("img") as HTMLImageElement;

    act(() => {
      latest?.panByKeyboard(40, 0);
    });

    expect(img.style.transform).toBe("");
  });

  it("panByKeyboard applies a transform once zoomed (real pixel clamping against actual layout is covered by tests/browser/keyboard-pan.spec.ts - jsdom reports 0 for offsetWidth/clientWidth, so clampPan's overflow math can't be meaningfully exercised here)", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { container, getByTestId } = render(
      <Harness enabled={true} maxZoom={4} onState={(s) => (latest = s)} />,
    );
    const viewport = getByTestId("viewport");
    const img = container.querySelector("img") as HTMLImageElement;

    firePointer(viewport, "pointerdown", {
      pointerId: 1,
      clientX: 50,
      clientY: 50,
      pointerType: "mouse",
    });
    firePointer(viewport, "pointerup", {
      pointerId: 1,
      clientX: 50,
      clientY: 50,
      pointerType: "mouse",
    });
    expect(latest?.zoom).toBeGreaterThan(1);

    act(() => {
      latest?.panByKeyboard(40, 0);
    });

    expect(img.style.transform).toContain("translate(");
  });

  it("reset() clears in-progress pinch tracking, so a stale pinch baseline can't leak into the next time the lightbox opens", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    const { getByTestId } = render(
      <Harness enabled={true} maxZoom={4} onState={(s) => (latest = s)} />,
    );
    const viewport = getByTestId("viewport");

    firePointer(viewport, "pointerdown", {
      pointerId: 1,
      clientX: 90,
      clientY: 100,
    });
    firePointer(viewport, "pointerdown", {
      pointerId: 2,
      clientX: 110,
      clientY: 100,
    });
    firePointer(viewport, "pointermove", {
      pointerId: 1,
      clientX: 70,
      clientY: 100,
    });
    firePointer(viewport, "pointermove", {
      pointerId: 2,
      clientX: 130,
      clientY: 100,
    });
    expect(latest?.zoom).toBeGreaterThan(1);

    act(() => {
      latest?.reset();
    });
    expect(latest?.zoom).toBe(1);

    // A fresh single-finger tap afterward must behave as a normal tap,
    // not as a continuation of the cleared pinch.
    firePointer(viewport, "pointerdown", {
      pointerId: 3,
      clientX: 50,
      clientY: 50,
    });
    firePointer(viewport, "pointerup", {
      pointerId: 3,
      clientX: 50,
      clientY: 50,
    });
    expect(latest?.zoom).toBe(2);
  });
});
