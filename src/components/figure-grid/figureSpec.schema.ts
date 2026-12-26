import * as v from "valibot";
import { BADGE_POSITIONS, BADGE_VARIANTS } from "../../shared/badge";
import type { CaptionStyle } from "../../shared/RichCaption";
import { isSafeSrcset, isSafeUrl } from "../../shared/urlSafety";
import type { FigureSpec } from "./FigureGrid";

const CAPTION_ALIGN_VALUES = ["left", "center", "right", "justify"] as const;
const CAPTION_TEXT_WRAP_VALUES = [
  "wrap",
  "balance",
  "pretty",
  "stable",
  "nowrap",
] as const;
const CAPTION_STYLE_VALUES: readonly CaptionStyle[] = [
  "default",
  "minimal",
  "badge",
  "quote",
  "eyebrow",
  "underline",
  "serif",
  "boxed",
];

/**
 * Validates one entry of `FigureGridProps.images` (the legacy/data API -
 * see FigureGrid.tsx's own comment on why this path is separate from
 * slotted composition). `images` itself is only ever JSON-*parsed*, never
 * structurally checked (`custom-elements/propCoercion.ts`'s `"json"`
 * coercion kind is intentionally opaque to every component's own data
 * shape) - this is what actually validates a parsed entry really is a
 * `FigureSpec` before FigureGrid ever renders it.
 *
 * Assigning this to an explicitly-typed `v.GenericSchema<unknown,
 * FigureSpec>` (rather than just inferring its own type) makes TypeScript
 * itself the pin keeping this schema in sync with `FigureSpec` — adding a
 * new required field to one without the other is a compile error, not
 * something only a runtime test would catch.
 */
export const figureSpecSchema: v.GenericSchema<unknown, FigureSpec> = v.object({
  src: v.string(),
  alt: v.optional(v.string()),
  decorative: v.optional(v.boolean()),
  fullSrc: v.optional(v.string()),
  ratio: v.optional(v.string()),
  href: v.optional(v.string()),
  lightbox: v.optional(v.boolean()),
  zoomable: v.optional(v.boolean()),
  maxZoom: v.optional(v.number()),
  captionOverlay: v.optional(v.picklist(["none", "always", "hover"] as const)),
  badge: v.optional(v.string()),
  badgeVariant: v.optional(v.picklist(BADGE_VARIANTS)),
  badgePosition: v.optional(v.picklist(BADGE_POSITIONS)),
  badgeInset: v.optional(v.string()),
  captionPosition: v.optional(v.picklist(["top", "bottom"] as const)),
  showLightboxCaption: v.optional(v.boolean()),
  srcset: v.optional(v.string()),
  sizes: v.optional(v.string()),
  fetchPriority: v.optional(v.picklist(["high", "low", "auto"] as const)),
  width: v.optional(v.number()),
  height: v.optional(v.number()),
  intrinsicWidth: v.optional(v.number()),
  intrinsicHeight: v.optional(v.number()),
  title: v.optional(v.string()),
  caption: v.optional(v.string()),
  captionAlign: v.optional(v.picklist(CAPTION_ALIGN_VALUES)),
  captionStyle: v.optional(v.picklist(CAPTION_STYLE_VALUES)),
  captionTextWrap: v.optional(v.picklist(CAPTION_TEXT_WRAP_VALUES)),
  captionJustify: v.optional(v.picklist(["responsive", "always"] as const)),
  lightboxCaption: v.optional(v.string()),
  hideLightboxCaption: v.optional(v.boolean()),
  source: v.optional(v.string()),
  credit: v.optional(v.string()),
  license: v.optional(v.string()),
});

/**
 * Validates a whole parsed `images` value entry-by-entry, dropping (not
 * failing the whole array over) any malformed one - a single bad entry
 * shouldn't blank an otherwise-good gallery any more than a single
 * broken `src` already doesn't (GridItem's own per-item error tile).
 * `raw` not already being an array at all (missing, `undefined`, or a
 * JSON value that parsed to something else) returns `[]`, same as
 * "no images" - FigureGrid's own "no images provided" error already
 * covers that case identically either way.
 */
export function parseFigureSpecs(
  raw: unknown,
  tagName = "met-figure-grid",
): FigureSpec[] {
  if (!Array.isArray(raw)) return [];
  const specs: FigureSpec[] = [];
  for (const [i, item] of raw.entries()) {
    const { entry, dropped } = withoutUnsafeUrls(item);
    if (dropped.length > 0) {
      console.error(
        `<${tagName}>: images[${i}] ${dropped.join(", ")} dropped - unsafe URL scheme.`,
      );
    }
    const result = v.safeParse(figureSpecSchema, entry);
    if (result.success) {
      specs.push(result.output);
    } else {
      console.error(
        `<${tagName}>: images[${i}] is malformed and was skipped - ${result.issues
          .map((issue) => issue.message)
          .join("; ")}`,
      );
    }
  }
  return specs;
}

/**
 * Drops each URL-bearing field whose scheme fails the shared URL policy -
 * the client-side twin of the PHP plugin's sanitizeStructuredJsonUrls()
 * (same fields, same per-field policy), for `images` values that never
 * passed through it. A dropped `src` leaves the entry invalid, so it is
 * skipped with the usual diagnostic. The input is never mutated.
 */
const URL_FIELD_CHECKS: Record<string, (value: string) => boolean> = {
  src: (value) => isSafeUrl(value, true),
  fullSrc: (value) => isSafeUrl(value, true),
  href: (value) => isSafeUrl(value, false),
  srcset: (value) => isSafeSrcset(value, true),
};

function withoutUnsafeUrls(item: unknown): {
  entry: unknown;
  dropped: string[];
} {
  const dropped: string[] = [];
  if (typeof item !== "object" || item === null || Array.isArray(item))
    return { entry: item, dropped };
  const copy: Record<string, unknown> = { ...item };
  for (const [field, isSafe] of Object.entries(URL_FIELD_CHECKS)) {
    const value = copy[field];
    if (typeof value === "string" && !isSafe(value)) {
      delete copy[field];
      dropped.push(field);
    }
  }
  return { entry: dropped.length > 0 ? copy : item, dropped };
}
