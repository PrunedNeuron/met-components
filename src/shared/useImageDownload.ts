import { useCallback, useRef, useState } from "react";
import { isSafeUrl } from "./urlSafety";

export type DownloadState = "idle" | "downloading" | "done";

/**
 * Downloads an image via a fetched blob (so the `download` attribute
 * actually triggers a save rather than navigating to/opening the image -
 * a plain `<a download href="...">` silently just OPENS a cross-origin
 * image in a new tab in most browsers instead of downloading it, since
 * the `download` attribute's save-forcing behavior is same-origin-only;
 * a blob URL is same-origin from the page's own perspective regardless of
 * where the original image came from). Falls back to a plain anchor
 * click if the fetch fails (e.g. the media server doesn't send CORS
 * headers) - opening the image in a new tab at least lets the user
 * right-click/save it manually, a reasonable degradation rather than a
 * dead button.
 */
export function useImageDownload() {
  const [state, setState] = useState<DownloadState>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const download = useCallback(async (url: string, filename?: string) => {
    if (!url) return;
    // A `javascript:`/other unsafe-scheme `src`/`fullSrc` reaches here
    // completely unvalidated by anything else in the pipeline (no
    // component, schema, or attribute-coercion layer checks a URL's
    // scheme - see urlSafety.ts's own header comment) - fetch() itself
    // rejects a non-http(s) URL, but the catch block below used to fall
    // through to `window.open(url, ...)` regardless, which DOES execute
    // a `javascript:` URL. Refusing outright here is the one point every
    // authoring path (raw HTML, DokuWiki markup, the legacy images[]/
    // figureDefaults JSON) funnels through before either fetch or
    // window.open ever sees the value.
    if (!isSafeUrl(url, true)) {
      console.error(
        `met-components: refused to download/open an image with an unsafe URL scheme: ${url}`,
      );
      return;
    }
    setState("downloading");
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`fetch failed: ${response.status}`);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename || url.split("/").pop() || "image";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Fallback: at least get the user to the image so they can save it
      // manually - better than a button that silently does nothing.
      window.open(url, "_blank", "noopener,noreferrer");
    }
    setState("done");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setState("idle"), 1400);
  }, []);

  return { state, download };
}
