import { useCallback, useEffect, useRef, useState } from "react";

export type ImageLoadStatus = "loading" | "loaded" | "error";

/**
 * Tracks an <img>'s load/error status, including the cached-image race
 * fix: the browser can fire (or have already fired) the `onLoad` event
 * before React finishes attaching the listener - most commonly for an
 * image the browser already has in its HTTP/memory cache, which can
 * resolve within the same tick the <img> is created. When that happens
 * `onLoad` never reaches this component at all, and status would be
 * stuck on "loading" forever. Checking `.complete` directly after the
 * status flips to "loading" catches that already-finished case;
 * `naturalWidth > 0` disambiguates a genuine successful load from a
 * cached-but-broken image, where `.complete` is also true but
 * naturalWidth stays 0.
 *
 * Candidate fallback: when the image is rendered with responsive
 * candidates (`srcset` and/or modern-format `<source>`s, `hasCandidates`),
 * a failure is not final. The browser fires `error` for whichever single
 * candidate it chose and never tries another - so one candidate the
 * device cannot decode (iOS Safari rejects some AVIF encodings that
 * desktop browsers accept) or a resized copy the server failed to make
 * used to show "Image failed to load" although the plain `src` was fine.
 * The first failure instead sets `plainSrc`, and callers then render only
 * `src`; only a failure of that is reported as "error".
 *
 * Shared by Figure, FigureGrid's thumbnails and Card.
 */
export function useImageLoadStatus(
  src: string | undefined,
  hasCandidates = false,
) {
  const [status, setStatus] = useState<ImageLoadStatus>(
    src ? "loading" : "error",
  );
  const [plainSrc, setPlainSrc] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setStatus(src ? "loading" : "error");
    setPlainSrc(false);
  }, [src]);

  const canRetry = hasCandidates && !plainSrc;
  const fail = useCallback(() => {
    if (canRetry) {
      setPlainSrc(true);
      setStatus("loading");
    } else {
      setStatus("error");
    }
  }, [canRetry]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: plainSrc swaps in a new <img> whose cached state must be checked too.
  useEffect(() => {
    if (status !== "loading") return;
    const el = imgRef.current;
    if (el?.complete) {
      if (el.naturalWidth > 0) setStatus("loaded");
      else fail();
    }
  }, [status, plainSrc, fail]);

  return { status, setStatus, imgRef, plainSrc, fail };
}
