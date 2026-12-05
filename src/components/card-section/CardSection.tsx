export type CardSectionProps = {
  /**
   * "default": genuine DokuWiki flow content (prose, lists, nested
   * met-components), projected as-is via the default slot. "metadata": a
   * generic two-column label/value treatment (see `label`). "emphasis": a
   * restrained visual emphasis treatment, still otherwise generic content.
   */
  variant?:
    | "default"
    | "metadata"
    | "emphasis"
    | "tags"
    | "quote"
    | "stats"
    | "actions";
  /**
   * The metadata label text, only meaningful with `variant="metadata"`.
   * Rendered as real semantic Shadow-DOM content (`part="label"`), not a
   * CSS pseudo-element trick - the pseudo-element fallback in the
   * injected global stylesheet only ever applies pre-upgrade
   * (`met-card-section:not(:defined)`).
   */
  label?: string;
  /** Label column width, e.g. "90px" or "8em". Only meaningful with `variant="metadata"`. */
  labelWidth?: string;
  /** Label text alignment within its column. Only meaningful with `variant="metadata"`. */
  labelAlign?: "left" | "right";
};

/**
 * `<met-card-section>`'s real Shadow-DOM rendering - `content: "flow"`
 * plus a genuine `<slot />`, matching `met-reference`'s own precedent
 * (`Reference.tsx`'s `hasBody ? <slot /> : ...`) rather than a light
 * element: authored flow content (prose, lists, nested met-components)
 * projects through the default slot exactly as authored, while the
 * `variant="metadata"` label is real, accessible Shadow-DOM content
 * (`part="label"`), not a CSS pseudo-element trick. The pseudo-element
 * fallback in the injected global stylesheet
 * (`dokuwiki-plugin/metcomponents/inc/card-section.css`) only ever
 * targets the pre-upgrade `met-card-section:not(:defined)` state - once
 * this component upgrades, `:not(:defined)` stops matching and this real
 * label takes over, with no manual suppression state needed.
 */
export function CardSection({
  variant = "default",
  label,
  labelWidth,
  labelAlign = "left",
}: CardSectionProps & { container?: ShadowRoot }) {
  const showLabel = variant === "metadata" && Boolean(label);
  const style: Record<string, string> = {};
  if (labelWidth) style["--met-card-section-label-width"] = labelWidth;

  return (
    <div
      className="met-card-section"
      part="section"
      data-variant={variant}
      style={style as never}
    >
      {showLabel ? (
        <span
          className="met-card-section__label"
          part="label"
          data-align={labelAlign}
        >
          {label}
        </span>
      ) : null}
      {variant === "quote" ? (
        <blockquote className="met-card-section__value" part="value">
          <slot />
        </blockquote>
      ) : (
        <div className="met-card-section__value" part="value">
          <slot />
        </div>
      )}
    </div>
  );
}
