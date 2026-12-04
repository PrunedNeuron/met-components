/**
 * The upgrade half of the server's responsive images. The DokuWiki plugin
 * writes `<picture slot="met-fallback"><source type srcset sizes>…<img
 * src srcset sizes width height></picture>` (or a bare `<img>`) as the
 * element's light-DOM fallback. Upgraded components read the candidates
 * back from it and render the SAME sources, so the browser keeps the file
 * it already chose (no second download, no flash, no layout shift) and the
 * URLs live in the HTML exactly once.
 *
 * Read only when the fallback image really is the component's current
 * `src`: a changed `src` must never inherit another image's candidates.
 */
export type ResponsiveSource = {
  type: string;
  srcset: string;
  sizes?: string;
};

export type ResponsiveImageData = {
  sources: ResponsiveSource[];
  srcset?: string;
  sizes?: string;
  width?: number;
  height?: number;
};

const positiveInt = (value: string | null): number | undefined => {
  const n = value === null ? NaN : Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Candidates of the server-rendered fallback image of `host` for `src`. */
export const readFallbackImage = (
  host: Element | undefined | null,
  src: string,
): ResponsiveImageData | undefined => {
  if (!host || !src) return undefined;
  const fallback = host.querySelector(':scope > [slot="met-fallback"]');
  const img =
    fallback instanceof HTMLImageElement
      ? fallback
      : fallback?.querySelector(":scope > img");
  if (!img || img.getAttribute("src") !== src) return undefined;
  const sources: ResponsiveSource[] = [];
  for (const source of fallback?.querySelectorAll(":scope > source") ?? []) {
    const type = source.getAttribute("type");
    const srcset = source.getAttribute("srcset");
    if (type && srcset) {
      sources.push({
        type,
        srcset,
        sizes: source.getAttribute("sizes") ?? undefined,
      });
    }
  }
  return {
    sources,
    srcset: img.getAttribute("srcset") ?? undefined,
    sizes: img.getAttribute("sizes") ?? undefined,
    width: positiveInt(img.getAttribute("width")),
    height: positiveInt(img.getAttribute("height")),
  };
};

/**
 * `sizes` for a rendered image: `auto` is only valid on a lazy image, so a
 * prioritised (eager) one keeps just the accurate fallback after it.
 */
export const resolveSizes = (
  sizes: string | undefined,
  lazy: boolean,
): string | undefined => {
  if (!sizes || lazy) return sizes;
  const rest = sizes.replace(/^\s*auto\s*(,\s*)?/i, "").trim();
  return rest === "" ? undefined : rest;
};
