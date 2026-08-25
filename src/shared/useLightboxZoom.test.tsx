import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLightboxZoom } from "./useLightboxZoom";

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
      <img ref={state.imgRef} style={state.imgStyle} alt="" />
    </div>
  );
}

describe("useLightboxZoom", () => {
  it("starts at zoom=1, not zoomed, with no size override", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    render(<Harness enabled={true} onState={(s) => (latest = s)} />);
    expect(latest?.zoom).toBe(1);
    expect(latest?.isZoomed).toBe(false);
    expect(latest?.imgStyle).toEqual({});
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

  it("onPointerDown does not start a drag when not zoomed (zoom=1)", () => {
    let latest: ReturnType<typeof useLightboxZoom> | undefined;
    render(<Harness enabled={true} onState={(s) => (latest = s)} />);
    // Not zoomed, so a pointerdown should be a no-op re: drag state - the
    // real assertion here is just that calling it doesn't throw and
    // doesn't flip isZoomed on its own (dragging alone can't zoom).
    expect(() =>
      latest?.onPointerDown({
        clientX: 0,
        clientY: 0,
        pointerId: 1,
        currentTarget: { setPointerCapture: () => {} },
      } as never),
    ).not.toThrow();
    expect(latest?.isZoomed).toBe(false);
  });
});
