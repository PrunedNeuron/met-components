import { isSafeSrcset } from "./urlSafety";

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
};

export type ResponsiveImageData = {
  sources: ResponsiveSource[];
  srcset?: string;
  /** One `sizes` for the `<img>` and every source (the server writes the same value on each). */
  sizes?: string;
  /**
   * The fallback `<img>`'s HTML `width`/`height`: its DISPLAY size (the
   * authored width at the file's ratio, inc/image/dimensions.php), not the
   * file's. Good for the ratio; the intrinsic size is on the host's
   * `intrinsic-width`/`-height`.
   */
  displayWidth?: number;
  displayHeight?: number;
};

const positiveInt = (value: string | null): number | undefined => {
  const n = value === null ? NaN : Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/**
 * Candidates of the server-rendered fallback image of `host` for `src`.
 * Every candidate list passes the same URL check as an authored `srcset`
 * (the light DOM can be edited by anything on the page), so callers
 * never check them again: an unsafe one is simply not there.
 */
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
  let sizes = img.getAttribute("sizes") ?? undefined;
  for (const source of fallback?.querySelectorAll(":scope > source") ?? []) {
    const type = source.getAttribute("type");
    const srcset = source.getAttribute("srcset");
    if (type && srcset && isSafeSrcset(srcset)) {
      sources.push({ type, srcset });
      sizes ??= source.getAttribute("sizes") ?? undefined;
    }
  }
  const srcset = img.getAttribute("srcset") ?? undefined;
  return {
    sources,
    srcset: srcset && isSafeSrcset(srcset) ? srcset : undefined,
    sizes,
    displayWidth: positiveInt(img.getAttribute("width")),
    displayHeight: positiveInt(img.getAttribute("height")),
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
