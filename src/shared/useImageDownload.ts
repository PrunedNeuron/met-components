import { useCallback, useRef, useState } from "react";
import { isSafeUrl } from "./urlSafety";

export type DownloadState = "idle" | "downloading" | "done";

const FALLBACK_FILENAME = "image";

// How long a fetched image's object URL outlives the synthetic click.
// Revoking it in the same task as `a.click()` can abort the save in some
// browsers (historically Firefox/Safari) before the download has picked
// up the Blob; a short delay is enough, and the timer cleans itself up.
const REVOKE_DELAY_MS = 1000;

// DokuWiki's media endpoint (`<wiki>/lib/exe/fetch.php?media=ns:file.png`)
// carries the real filename in its `media` parameter, not its path - on
// any host and under any wiki base path. With URL rewriting enabled the
// same media id appears in the path instead (`<wiki>/_media/ns:file.png`).
const DOKUWIKI_FETCH_PATH = /\/lib\/exe\/fetch\.php$/;
const DOKUWIKI_MEDIA_PATH = /\/_media\//;
// Separators inside a DokuWiki media id: `:` namespaces, plus `/` (and,
// defensively, `\`) when the wiki is configured to accept slashes.
const MEDIA_ID_SEPARATORS = /[:/\\]/;

/**
 * Normalizes a candidate filename conservatively: strips control
 * characters and any directory component, replaces only the characters
 * reserved on common filesystems, and rejects names with nothing
 * meaningful left. Valid names (Unicode, spaces, extensions) pass through
 * unchanged. Returns `null` when the name is unusable.
 */
function sanitizeFilename(name: string): string | null {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point.
  const withoutControls = name.replace(/[\u0000-\u001f\u007f]/g, "");
  const basename = withoutControls.split(/[/\\]/).pop() ?? "";
  const cleaned = basename
    .replace(/[<>:"|?*]/g, "_")
    .trim()
    .replace(/[. ]+$/, "");
  if (cleaned === "" || cleaned === "." || cleaned === "..") return null;
  return cleaned;
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // Malformed percent-encoding - keep the segment as written rather
    // than failing the whole download.
    return segment;
  }
}

function inferFilename(url: string): string | null {
  // A data:/blob: URL has no filename anywhere in it - never let the
  // whole URI (or its base64 tail) become one.
  if (/^\s*(data|blob):/i.test(url)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url, document.baseURI);
  } catch {
    return null;
  }
  if (DOKUWIKI_FETCH_PATH.test(parsed.pathname)) {
    // searchParams already percent-decodes (leniently) and ignores
    // unrelated parameters like `cache`, `w` or `tok`. A fetch.php URL
    // without a usable media id has no meaningful name - in particular
    // not "fetch.php".
    const media = parsed.searchParams.get("media") ?? "";
    return sanitizeFilename(media.split(MEDIA_ID_SEPARATORS).pop() ?? "");
  }
  // pathname excludes the query string and fragment.
  const segment = decodePathSegment(parsed.pathname.split("/").pop() ?? "");
  const name = DOKUWIKI_MEDIA_PATH.test(parsed.pathname)
    ? (segment.split(MEDIA_ID_SEPARATORS).pop() ?? "")
    : segment;
  return sanitizeFilename(name);
}

/**
 * The suggested filename for a downloaded image: a valid explicit
 * `filename` wins, otherwise it's inferred from `url` (DokuWiki's
 * `fetch.php?media=` endpoint, or the URL path's last segment), falling
 * back to a generic name when nothing meaningful can be derived.
 */
export function resolveDownloadFilename(
  url: string,
  filename?: string,
): string {
  return (
    (filename ? sanitizeFilename(filename) : null) ??
    inferFilename(url) ??
    FALLBACK_FILENAME
  );
}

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
 * dead button. The suggested filename comes from
 * `resolveDownloadFilename` below.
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
      a.download = resolveDownloadFilename(url, filename);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), REVOKE_DELAY_MS);
    } catch (error) {
      // Fallback: at least get the user to the image so they can save it
      // manually - better than a button that silently does nothing. The
      // reason is logged because the fallback otherwise looks identical
      // whatever caused it (most often a cross-origin image whose server
      // sends no CORS headers, which blocks fetch()).
      console.warn(
        `met-components: could not download ${url} directly, opening it in a new tab instead. A cross-origin image needs CORS headers (Access-Control-Allow-Origin) on its server to be downloaded.`,
        error,
      );
      window.open(url, "_blank", "noopener,noreferrer");
    }
    setState("done");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setState("idle"), 1400);
  }, []);

  return { state, download };
}
