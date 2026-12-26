import { toLength } from "./cssLength";

/** The looks a badge can have, shared by figures, cards and slides. Each of
 * them keeps its own default. */
export const BADGE_VARIANTS = ["frosted", "solid", "dark", "accent"] as const;
export type BadgeVariant = (typeof BADGE_VARIANTS)[number];

export const BADGE_POSITIONS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const;
export type BadgePosition = (typeof BADGE_POSITIONS)[number];

/** `badge-inset`: one length for both edges, or "vertical horizontal".
 * `undefined` when it is not one or two plain lengths. */
export function parseBadgeInset(
  value: string | number | undefined,
): { block: string; inline: string } | undefined {
  const tokens = String(value ?? "")
    .trim()
    .split(/\s+/);
  if (tokens.length > 2) return undefined;
  const block = toLength(tokens[0]);
  const inline = tokens.length === 2 ? toLength(tokens[1]) : block;
  return block && inline ? { block, inline } : undefined;
}
