import { useEffect, useRef, useState } from "react";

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
 * Both Figure and FigureGrid's per-image thumbnails need this identically
 * - this used to be a separately-written copy of the same two effects in
 * each place.
 */
export function useImageLoadStatus(src: string | undefined) {
  const [status, setStatus] = useState<ImageLoadStatus>(
    src ? "loading" : "error",
  );
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setStatus(src ? "loading" : "error");
  }, [src]);

  useEffect(() => {
    if (status !== "loading") return;
    const el = imgRef.current;
    if (el?.complete) {
      setStatus(el.naturalWidth > 0 ? "loaded" : "error");
    }
  }, [status]);

  return { status, setStatus, imgRef };
}
