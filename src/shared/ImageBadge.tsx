import type { CSSProperties } from "react";
import {
  type BadgePosition,
  type BadgeVariant,
  parseBadgeInset,
} from "./badge";
import { useDiagnostic } from "./useDiagnostic";

export type ImageBadgeProps = {
  text: string | undefined;
  variant?: BadgeVariant;
  position?: BadgePosition;
  inset?: string;
};

/** A short label pinned to a corner of an image (badge.css). It takes no
 * layout space and never intercepts a click on the image below it. */
export function ImageBadge({
  text,
  variant = "frosted",
  position = "top-right",
  inset,
}: ImageBadgeProps) {
  const distance = parseBadgeInset(inset);
  useDiagnostic(
    "warn",
    Boolean(text && inset && !distance) &&
      `badge-inset="${inset}" is not one or two CSS lengths - ignored.`,
  );
  if (!text) return null;
  return (
    <span
      className={`met-badge met-badge--${variant} met-badge--${position}`}
      part="badge"
      style={
        distance
          ? ({
              "--_badge-block": distance.block,
              "--_badge-inline": distance.inline,
            } as CSSProperties)
          : undefined
      }
    >
      {text}
    </span>
  );
}
