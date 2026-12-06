import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useImageLoadStatus } from "./useImageLoadStatus";

function Harness({
  src,
  onStatus,
}: {
  src: string | undefined;
  onStatus: (s: ReturnType<typeof useImageLoadStatus>) => void;
}) {
  const result = useImageLoadStatus(src);
  onStatus(result);
  return <img ref={result.imgRef} src={src} alt="" />;
}

describe("useImageLoadStatus", () => {
  it("starts at 'error' for a missing/empty src, 'loading' otherwise", () => {
    let a: ReturnType<typeof useImageLoadStatus> | undefined;
    render(<Harness src={undefined} onStatus={(s) => (a = s)} />);
    expect(a?.status).toBe("error");

    let b: ReturnType<typeof useImageLoadStatus> | undefined;
    render(<Harness src="img.png" onStatus={(s) => (b = s)} />);
    expect(b?.status).toBe("loading");
  });

  it("resolves via .complete/.naturalWidth when the image was already finished before onLoad could attach - the cached-image race fix", () => {
    const completeSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);
    const widthSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "naturalWidth", "get")
      .mockReturnValue(300);

    let result: ReturnType<typeof useImageLoadStatus> | undefined;
    render(<Harness src="img.png" onStatus={(s) => (result = s)} />);
    expect(result?.status).toBe("loaded");

    completeSpy.mockRestore();
    widthSpy.mockRestore();
  });

  it("treats a cached-but-broken image (.complete true, naturalWidth 0) as an error", () => {
    const completeSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);
    const widthSpy = vi
      .spyOn(window.HTMLImageElement.prototype, "naturalWidth", "get")
      .mockReturnValue(0);

    let result: ReturnType<typeof useImageLoadStatus> | undefined;
    render(<Harness src="bad.png" onStatus={(s) => (result = s)} />);
    expect(result?.status).toBe("error");

    completeSpy.mockRestore();
    widthSpy.mockRestore();
  });

  it("resets to 'loading' (or 'error') whenever src changes", () => {
    let result: ReturnType<typeof useImageLoadStatus> | undefined;
    const { rerender } = render(
      <Harness src="a.png" onStatus={(s) => (result = s)} />,
    );
    act(() => {
      result?.setStatus("loaded");
    });
    rerender(<Harness src="b.png" onStatus={(s) => (result = s)} />);
    expect(result?.status).toBe("loading");
  });

  it("retries with the plain src once when a responsive candidate fails, and only then reports an error", () => {
    let result: ReturnType<typeof useImageLoadStatus> | undefined;
    function CandidateHarness({ src }: { src: string }) {
      result = useImageLoadStatus(src, true);
      return (
        <img
          ref={result.imgRef}
          src={src}
          srcSet={result.plainSrc ? undefined : `${src}?w=320 320w`}
          alt=""
        />
      );
    }
    const { rerender } = render(<CandidateHarness src="a.png" />);
    act(() => result?.fail());
    expect(result?.plainSrc).toBe(true);
    expect(result?.status).toBe("loading");
    act(() => result?.fail());
    expect(result?.status).toBe("error");

    rerender(<CandidateHarness src="b.png" />);
    expect(result?.plainSrc).toBe(false);
    expect(result?.status).toBe("loading");
  });

  it("fails straight to 'error' when there are no candidates to drop", () => {
    let result: ReturnType<typeof useImageLoadStatus> | undefined;
    render(<Harness src="a.png" onStatus={(s) => (result = s)} />);
    act(() => result?.fail());
    expect(result?.status).toBe("error");
  });
});
