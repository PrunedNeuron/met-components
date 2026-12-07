const TEXT_SELECTOR = "h1, h2, h3, h4, h5, h6, .met-slide__text";
const CTA_SELECTOR = ".met-slide__cta";
/** At most this many lines the balanced width aims for (see the variant caption sizing rules). */
const MAX_BALANCED_LINES = 2;
const DEFAULT_BUFFER = 36;

/**
 * A multi-line overlay caption shrinks to roughly its balanced width,
 * instead of staying as wide as its longest reflowed line - the slider's
 * `fitCaptionsToBalancedText`, applied to the active slide's caption only.
 * `width: fit-content` (CSS) already hugs a single line.
 *
 * Only the overlay pill wants an explicit width. A caption that CSS has put
 * in normal flow (below the media) is left to CSS: an inline width would
 * outrank any stylesheet rule.
 */
export function fitCaption(caption: HTMLElement | null | undefined): void {
  if (!caption) return;
  caption.style.width = "";
  const style = getComputedStyle(caption);
  if (style.position !== "absolute" || style.display === "none") return;

  const textEls = [...caption.querySelectorAll<HTMLElement>(TEXT_SELECTOR)];
  let maxLines = 0;
  for (const node of textEls) {
    const lineHeight = Number.parseFloat(getComputedStyle(node).lineHeight);
    if (!lineHeight) continue;
    const lines = Math.round(node.getBoundingClientRect().height / lineHeight);
    if (lines > maxLines) maxLines = lines;
  }
  if (maxLines <= 1) return;

  // Measure each text node's natural, unwrapped width.
  for (const node of textEls) node.style.whiteSpace = "nowrap";
  let maxContent = 0;
  for (const node of textEls) {
    if (node.scrollWidth > maxContent) maxContent = node.scrollWidth;
  }
  for (const node of textEls) node.style.whiteSpace = "";
  if (!maxContent) return;

  const cta = caption.querySelector<HTMLElement>(CTA_SELECTOR);
  const ctaWidth = cta ? cta.getBoundingClientRect().width : 0;
  const authored = Number.parseFloat(
    style.getPropertyValue("--met-slider-cap-shrink-buffer"),
  );
  // The slider's slack, so a balanced caption never wraps one line more.
  const buffer = Number.isNaN(authored) ? DEFAULT_BUFFER : authored;
  const paddingH =
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight);
  const lines = Math.min(maxLines, MAX_BALANCED_LINES);
  const content = Math.max(maxContent / lines + buffer, ctaWidth);
  caption.style.width = `${Math.ceil(content + paddingH)}px`;
}
