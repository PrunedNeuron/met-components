import type { ImageStructuredDataProps } from "../../contracts/structuredData.shared";
import type { BadgeVariant } from "../../shared/badge";
export type SlideProps = ImageStructuredDataProps & {
  /** Stable native HTML id (a deep-link target). */
  id?: string;
  /** Image URL - any format the browser supports. */
  src: string;
  /** Accessible alt text. Falls back to the title. */
  alt?: string;
  /** Short heading shown with the image. */
  title?: string;
  /** The slide's body text. May contain rich HTML. */
  caption?: string;
  /** A small label above the title (editorial and card layouts). */
  eyebrow?: string;
  /** A short badge over the image (e.g. "New"). */
  badge?: string;
  /** The badge's look. */
  badgeVariant?: BadgeVariant;
  /** A small image for the thumbnail strip. Defaults to the slide image. */
  thumb?: string;
  /** Standard HTML `srcset`. */
  srcset?: string;
  /** Standard HTML `sizes`. */
  sizes?: string;
  /** Wraps the slide's call-to-action around this URL. */
  href?: string;
  /** The call-to-action label. Only meaningful together with `href`. */
  actionLabel?: string;
  /** Where `href` opens. */
  target?: "_blank" | "_self";
  /** Image licence URL (structured data only). */
  license?: string;
  /** Image creator (structured data only). */
  creator?: string;
  /** Credit line (structured data only). */
  credit?: string;
};
