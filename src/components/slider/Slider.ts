import type { SchemaIdProps } from "../../contracts/structuredData.shared";
export const SLIDER_VARIANTS = [
  "classic",
  "hero",
  "gallery",
  "cards",
  "thumbs",
  "editorial",
] as const;
export type SliderVariant = (typeof SLIDER_VARIANTS)[number];

export type SliderPagination =
  | "dots"
  | "progress"
  | "counter"
  | "thumbs"
  | "none";

export type SliderProps = SchemaIdProps & {
  /** Stable identifier (the gallery's fragment link and JSON-LD node). */
  id?: string;
  /** Description of the gallery for structured data; not displayed. */
  description?: string;
  /** Visual preset. Every other prop overrides it. */
  variant?: SliderVariant;
  /** The preset used while the slider is narrower than 640px (phones). Defaults to `variant`. */
  mobileVariant?: SliderVariant;
  /** Accessible name of the region. */
  label?: string;
  /** Advances automatically. Never under reduced motion; stops for good once the reader interacts. */
  autoplay?: boolean;
  /** Milliseconds each slide stays before autoplay advances. */
  autoplayDelay?: number;
  /** Zero-based index of the slide shown first. */
  initialSlide?: number;
  /** Wraps from the last slide to the first (and back) instead of stopping. */
  loop?: boolean;
  /** `auto` fades the classic variant on wide pointer-precise layouts and scrolls elsewhere. */
  transition?: "auto" | "slide" | "fade";
  /** Transition length in milliseconds. */
  duration?: number;
  /** CSS easing for the fade transition. */
  easing?: string;
  /** Reading direction override. `auto` follows the page. */
  direction?: "auto" | "ltr" | "rtl";
  /** Where the active slide rests in the viewport. */
  align?: "start" | "center";
  /** Space between slides (a CSS length). */
  gap?: string;
  /** Slides visible at once. */
  perView?: number;
  /** Image aspect ratio, e.g. `16/9`, or `auto` to follow the first image. */
  ratio?: string;
  /** How images fill their frame. */
  fit?: "cover" | "contain";
  /** CSS `object-position` of the images. */
  position?: string;
  /** Maximum image height (a CSS length). */
  height?: string;
  /** Corner rounding of the variant's surface, in px. */
  radius?: number;
  /** Drop-shadow strength of the variant's surface. */
  shadow?: "none" | "soft" | "medium" | "strong";
  /** Outline of the variant's surface, drawn inside it. */
  border?: "none" | "subtle" | "strong";
  /** Any CSS color for that outline. */
  borderColor?: string;
  /** Any CSS color for the variant's accent: current dot, eyebrow, call to action. */
  accentColor?: string;
  /** Where captions sit. `auto` overlays on wide layouts and stacks on narrow ones. */
  caption?: "auto" | "overlay" | "below" | "none";
  /** Previous/next buttons. */
  arrows?: boolean;
  /** The position indicator. Defaults to the variant's own. */
  pagination?: SliderPagination;
  /** Horizontal wheel/trackpad navigation for the fade layout. */
  wheel?: boolean;
  /** Arrow/Home/End keys while focus is inside the slider. */
  keyboard?: boolean;
  /** Heading level of slide titles (2-6). */
  headingLevel?: number;
  /** Accessible name of the previous button. */
  prevLabel?: string;
  /** Accessible name of the next button. */
  nextLabel?: string;
  /** Accessible name of the play button. */
  playLabel?: string;
  /** Accessible name of the pause button. */
  pauseLabel?: string;
  /** Prefix of each slide dot's name (`Go to slide 3`). */
  slideLabel?: string;
};
