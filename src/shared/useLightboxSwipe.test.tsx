import { fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { useLightboxSwipe } from "./useLightboxSwipe";

function pointer(
  el: Element,
  type: string,
  pointerId: number,
  clientX: number,
  clientY: number,
  pointerType = "touch",
) {
  fireEvent(
    el,
    new PointerEvent(type, {
      bubbles: true,
      pointerId,
      clientX,
      clientY,
      pointerType,
    }),
  );
}

function Harness({
  onSwipe,
  enabled = true,
  isZoomed = false,
  dir,
}: {
  onSwipe: (d: 1 | -1) => void;
  enabled?: boolean;
  isZoomed?: boolean;
  dir?: "rtl";
}) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useLightboxSwipe(el, enabled, isZoomed, onSwipe);
  return (
    <div ref={setEl} dir={dir} style={{ direction: dir }} data-testid="vp" />
  );
}

function swipe(el: Element, dx: number, dy = 0, pointerType = "touch") {
  pointer(el, "pointerdown", 1, 200, 200, pointerType);
  pointer(el, "pointerup", 1, 200 + dx, 200 + dy, pointerType);
}

describe("useLightboxSwipe", () => {
  it("a leftward touch swipe goes to the next image, a rightward one to the previous", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} />);
    swipe(getByTestId("vp"), -80);
    swipe(getByTestId("vp"), 80);
    expect(onSwipe.mock.calls).toEqual([[1], [-1]]);
  });

  it("follows right-to-left reading direction", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} dir="rtl" />);
    swipe(getByTestId("vp"), 80);
    expect(onSwipe).toHaveBeenCalledWith(1);
  });

  it("ignores a short move, a mostly vertical move, a mouse or pen, and a disabled or zoomed lightbox", () => {
    const onSwipe = vi.fn();
    const { getByTestId, rerender } = render(<Harness onSwipe={onSwipe} />);
    const vp = getByTestId("vp");
    swipe(vp, -30);
    swipe(vp, -60, 80);
    swipe(vp, -120, 0, "mouse");
    swipe(vp, -120, 0, "pen");
    rerender(<Harness onSwipe={onSwipe} isZoomed />);
    swipe(vp, -120);
    rerender(<Harness onSwipe={onSwipe} enabled={false} />);
    swipe(vp, -120);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("a second finger (a pinch) cancels the swipe", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} />);
    const vp = getByTestId("vp");
    pointer(vp, "pointerdown", 1, 200, 200);
    pointer(vp, "pointerdown", 2, 260, 200);
    pointer(vp, "pointerup", 2, 300, 200);
    pointer(vp, "pointerup", 1, 100, 200);
    expect(onSwipe).not.toHaveBeenCalled();
  });
});
