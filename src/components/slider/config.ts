import type { SliderPagination, SliderProps, SliderVariant } from "./Slider";
import { SLIDER_VARIANTS } from "./Slider";

export type SliderHost = HTMLElement & Partial<SliderProps>;

export type SliderConfig = {
  variant: SliderVariant;
  autoplay: boolean;
  delay: number;
  initial: number;
  loop: boolean;
  arrows: boolean;
  pagination: SliderPagination;
  keyboard: boolean;
  wheel: boolean;
  transition: "auto" | "slide" | "fade";
  align: "start" | "center";
  headingLevel: number;
  labels: {
    region: string;
    prev: string;
    next: string;
    play: string;
    pause: string;
    slide: string;
  };
};

/** Defaults that depend on the variant. An explicit attribute always wins. */
const VARIANT_DEFAULTS: Record<
  SliderVariant,
  { pagination: SliderPagination; align: "start" | "center" }
> = {
  classic: { pagination: "dots", align: "start" },
  hero: { pagination: "progress", align: "start" },
  gallery: { pagination: "counter", align: "start" },
  cards: { pagination: "dots", align: "start" },
  thumbs: { pagination: "thumbs", align: "start" },
  editorial: { pagination: "counter", align: "start" },
};

const PAGINATIONS: readonly SliderPagination[] = [
  "dots",
  "progress",
  "counter",
  "thumbs",
  "none",
];

export function resolveVariant(value: string | undefined): SliderVariant {
  return (SLIDER_VARIANTS as readonly string[]).includes(value ?? "")
    ? (value as SliderVariant)
    : "classic";
}

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/** The two layouts a slider switches between at 640px of its own width. */
export type SliderTier = "narrow" | "wide";

/**
 * The preset shown on narrow containers: a valid `mobile-variant`, else the
 * slider's own `variant` (the server resolves it the same way).
 */
export function resolveMobileVariant(host: SliderHost): SliderVariant {
  const mobile = host.mobileVariant;
  return (SLIDER_VARIANTS as readonly string[]).includes(mobile ?? "")
    ? (mobile as SliderVariant)
    : resolveVariant(host.variant);
}

export function resolveConfig(
  host: SliderHost,
  tier: SliderTier = "wide",
): SliderConfig {
  const variant =
    tier === "narrow"
      ? resolveMobileVariant(host)
      : resolveVariant(host.variant);
  const defaults = VARIANT_DEFAULTS[variant];
  const pagination = PAGINATIONS.includes(host.pagination as SliderPagination)
    ? (host.pagination as SliderPagination)
    : defaults.pagination;
  return {
    variant,
    autoplay: host.autoplay === true,
    delay: Math.max(1000, host.autoplayDelay ?? 20_000),
    initial: Math.max(0, Math.floor(host.initialSlide ?? 0)),
    // The carousel this replaces loops, and so does a hero banner, unless
    // told not to; collections stop at their ends.
    loop: host.hasAttribute?.("loop")
      ? host.loop === true
      : variant === "classic" || variant === "hero",
    arrows: host.arrows !== false,
    pagination,
    keyboard: host.keyboard !== false,
    wheel: host.wheel === true,
    transition:
      host.transition === "slide" || host.transition === "fade"
        ? host.transition
        : "auto",
    align:
      host.align === "start" || host.align === "center"
        ? host.align
        : defaults.align,
    headingLevel: clamp(Math.round(host.headingLevel ?? 3), 2, 6),
    labels: {
      region: host.label?.trim() || "Image slider",
      prev: host.prevLabel || "Previous slide",
      next: host.nextLabel || "Next slide",
      play: host.playLabel || "Start automatic slide show",
      pause: host.pauseLabel || "Pause automatic slide show",
      slide: host.slideLabel || "Go to slide",
    },
  };
}

/** `16/9`, `16 / 9`, `1.5` -> a CSS `<ratio>`; anything else (or `auto`) -> null. */
export function toRatio(value: string | undefined): string | null {
  const v = value?.trim();
  if (!v || v === "auto") return null;
  const m = /^(\d+(?:\.\d+)?)\s*(?:[/:]\s*(\d+(?:\.\d+)?))?$/.exec(v);
  if (!m?.[1]) return null;
  const w = Number(m[1]);
  const h = m[2] ? Number(m[2]) : 1;
  return w > 0 && h > 0 ? `${w} / ${h}` : null;
}

/** A free-form CSS value is only ever written as a custom property, never parsed, but it may not break out of it. */
export function safeCssValue(value: string | undefined): string | null {
  const v = value?.trim();
  if (!v || /[;{}<>\\]|url\(|expression\(|\/\*/i.test(v)) return null;
  return v.length <= 120 ? v : null;
}

/** A CSS color exactly as the server accepts one (inc/component.php isSafeColor()), trimmed; null otherwise. */
export function safeColor(value: string | undefined): string | null {
  const v = value?.trim() ?? "";
  if (v === "" || v.length > 80) return null;
  const ok =
    /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) ||
    /^[a-z]{3,30}$/i.test(v) ||
    /^(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\([0-9a-z\s.,%/+-]*\)$/i.test(
      v,
    );
  return ok ? v : null;
}

/** `radius` as the server writes it: a non-negative number of px; null otherwise. */
export function radiusPx(value: number | undefined): string | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? `${value}px`
    : null;
}
