import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useImageDownload } from "./useImageDownload";

describe("useImageDownload", () => {
  let openSpy: ReturnType<typeof vi.spyOn>;
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Every test here exercises the failure path deliberately (real fetch
    // isn't available in jsdom) - what matters is whether window.open ever
    // gets called with the raw, unvalidated URL.
    fetchSpy = vi
      .spyOn(global, "fetch")
      .mockRejectedValue(new Error("network unavailable in jsdom"));
  });

  afterEach(() => {
    openSpy.mockRestore();
    errorSpy.mockRestore();
    fetchSpy.mockRestore();
  });

  it("refuses a javascript: URL outright - never calls fetch or window.open with it", async () => {
    const { result } = renderHook(() => useImageDownload());
    await act(async () => {
      await result.current.download("javascript:alert(1)");
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("refuses a javascript: URL split by an embedded newline - the exact bypass a naive scheme regex misses, since a real browser strips it before parsing", async () => {
    const { result } = renderHook(() => useImageDownload());
    await act(async () => {
      await result.current.download("java\nscript:alert(1)");
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("falls back to window.open for a safe http(s) URL once fetch fails", async () => {
    const { result } = renderHook(() => useImageDownload());
    await act(async () => {
      await result.current.download("https://example.com/a.png");
    });
    expect(openSpy).toHaveBeenCalledWith(
      "https://example.com/a.png",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("allows a data: URL (image-url policy, matching the PHP layer's own isSafeUrl(..., true))", async () => {
    const dataUrl = "data:image/png;base64,AAAA";
    const { result } = renderHook(() => useImageDownload());
    await act(async () => {
      await result.current.download(dataUrl);
    });
    expect(openSpy).toHaveBeenCalledWith(
      dataUrl,
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("allows a relative URL (no scheme at all)", async () => {
    const { result } = renderHook(() => useImageDownload());
    await act(async () => {
      await result.current.download("/media/a.png");
    });
    expect(openSpy).toHaveBeenCalledWith(
      "/media/a.png",
      "_blank",
      "noopener,noreferrer",
    );
  });
});
