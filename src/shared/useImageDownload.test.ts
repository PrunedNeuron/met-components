import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveDownloadFilename, useImageDownload } from "./useImageDownload";

describe("useImageDownload", () => {
  let openSpy: ReturnType<typeof vi.spyOn>;
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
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
    warnSpy.mockRestore();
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

  it("logs why it fell back to a new tab", async () => {
    const { result } = renderHook(() => useImageDownload());
    await act(async () => {
      await result.current.download("https://example.com/a.png");
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("https://example.com/a.png"),
      expect.objectContaining({ message: "network unavailable in jsdom" }),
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

const POLARCAP_URL =
  "https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=projects:polarcap_first_year_2024_1.png";

describe("resolveDownloadFilename", () => {
  it.each([
    [POLARCAP_URL, "polarcap_first_year_2024_1.png"],
    ["/lib/exe/fetch.php?media=projects%3Afigure.png", "figure.png"],
    ["/lib/exe/fetch.php?media=projects:sub:figure.png&cache=1", "figure.png"],
    ["/wiki/lib/exe/fetch.php?w=400&media=a/b/figure.png&tok=x", "figure.png"],
    ["/lib/exe/fetch.php?media=ns:my+figure.png", "my figure.png"],
    ["/_media/projects:figure.png", "figure.png"],
    ["/assets/figure.png?version=2", "figure.png"],
    ["https://example.com/my%20figure.webp#preview", "my figure.webp"],
    ["/images/plot.svg", "plot.svg"],
    ["plot.svg", "plot.svg"],
    ["/bilder/%C3%9Cbersicht.png", "Übersicht.png"],
    ["/bilder/Übersicht.png", "Übersicht.png"],
    ["https://example.com/archive.tar.gz", "archive.tar.gz"],
  ])("infers %s -> %s", (url, expected) => {
    expect(resolveDownloadFilename(url)).toBe(expected);
  });

  it.each([
    ["an empty media parameter", "/lib/exe/fetch.php?media="],
    ["a missing media parameter", "/lib/exe/fetch.php?cache=1"],
    ["a media id that is only namespaces", "/lib/exe/fetch.php?media=ns:"],
    ["a data: URI", "data:image/png;base64,AAAA"],
    ["a blob: URL", "blob:https://example.com/1234"],
    ["a URL ending in a slash", "https://example.com/"],
    ["a bare origin", "https://example.com"],
    ["an unparseable URL", "http://[bad"],
  ])("falls back to a generic name for %s", (_label, url) => {
    expect(resolveDownloadFilename(url)).toBe("image");
  });

  it("keeps a malformed percent-encoded segment as written instead of throwing", () => {
    expect(resolveDownloadFilename("/a/bad%E0%A4%A.png")).toBe(
      "bad%E0%A4%A.png",
    );
  });

  it("prefers a valid explicit filename over the inferred one", () => {
    expect(resolveDownloadFilename(POLARCAP_URL, "custom.png")).toBe(
      "custom.png",
    );
  });

  it("strips path components from an explicit filename", () => {
    expect(resolveDownloadFilename("/x.png", "../evil.png")).toBe("evil.png");
    expect(resolveDownloadFilename("/x.png", "C:\\dir\\evil.png")).toBe(
      "evil.png",
    );
  });

  it.each(["", "..", ".", "   ", "dir/"])(
    "ignores an unusable explicit filename %j and infers instead",
    (name) => {
      expect(resolveDownloadFilename("/images/plot.svg", name)).toBe(
        "plot.svg",
      );
    },
  );

  it("removes control characters and replaces reserved characters", () => {
    expect(resolveDownloadFilename("/x.png", "a\u0000b\nc.png")).toBe(
      "abc.png",
    );
    expect(resolveDownloadFilename("/x.png", 'a<b>c|d?"e*.png')).toBe(
      "a_b_c_d__e_.png",
    );
    expect(resolveDownloadFilename("/a%3Cb%3E.png")).toBe("a_b_.png");
  });
});

describe("useImageDownload - successful blob download", () => {
  const BLOB_URL = "blob:http://localhost/mock-blob";
  let openSpy: ReturnType<typeof vi.spyOn>;
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let clickSpy: ReturnType<typeof vi.spyOn>;
  let createObjectURL: ReturnType<typeof vi.fn<typeof URL.createObjectURL>>;
  let revokeObjectURL: ReturnType<typeof vi.fn<typeof URL.revokeObjectURL>>;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  let clicked: { download: string; href: string; connected: boolean }[];

  beforeEach(() => {
    vi.useFakeTimers();
    clicked = [];
    openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(["png-bytes"], { type: "image/png" }),
    } as Response);
    // Replaced outright (and restored below) so no real Blob URL is ever
    // registered and the revocation is observable.
    createObjectURL = vi.fn<typeof URL.createObjectURL>(() => BLOB_URL);
    revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({
          download: this.download,
          href: this.href,
          connected: this.isConnected,
        });
      });
  });

  afterEach(() => {
    vi.useRealTimers();
    openSpy.mockRestore();
    fetchSpy.mockRestore();
    clickSpy.mockRestore();
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  });

  async function runDownload(url: string, filename?: string) {
    const { result } = renderHook(() => useImageDownload());
    await act(async () => {
      await result.current.download(url, filename);
    });
    return result;
  }

  it("saves a DokuWiki fetch.php image under its media filename, not the endpoint name", async () => {
    await runDownload(POLARCAP_URL);
    expect(fetchSpy).toHaveBeenCalledWith(POLARCAP_URL);
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(clicked).toEqual([
      {
        download: "polarcap_first_year_2024_1.png",
        href: BLOB_URL,
        connected: true,
      },
    ]);
    expect(openSpy).not.toHaveBeenCalled();
    // The temporary anchor doesn't linger in the document.
    expect(document.querySelector(`a[href="${BLOB_URL}"]`)).toBeNull();
  });

  it("uses an explicit filename when one is given", async () => {
    await runDownload("/images/plot.svg", "custom.png");
    expect(clicked[0]?.download).toBe("custom.png");
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("falls back to a generic name for a fetch.php URL without a media id", async () => {
    await runDownload("/lib/exe/fetch.php?cache=1");
    expect(clicked[0]?.download).toBe("image");
  });

  it("revokes the object URL shortly after the click, not synchronously", async () => {
    await runDownload("/images/plot.svg");
    expect(clicked).toHaveLength(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    act(() => {
      vi.runAllTimers();
    });
    expect(revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
  });

  it("reports done after a successful download, then resets to idle", async () => {
    const result = await runDownload("/images/plot.svg");
    expect(result.current.state).toBe("done");
    act(() => {
      vi.runAllTimers();
    });
    expect(result.current.state).toBe("idle");
  });

  it("falls back to window.open for a non-ok response, without clicking a download anchor", async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 404 } as Response);
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await runDownload("https://example.com/missing.png");
    expect(clicked).toHaveLength(0);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledWith(
      "https://example.com/missing.png",
      "_blank",
      "noopener,noreferrer",
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("https://example.com/missing.png"),
      expect.objectContaining({ message: "fetch failed: 404" }),
    );
    warnSpy.mockRestore();
  });
});
