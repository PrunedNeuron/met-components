import { useId, useLayoutEffect } from "react";

export type BibliographyProps = {
  /** Stable native HTML id for linking to the bibliography as a whole. */
  id?: string;
  /** Visible bibliography heading. */
  label?: string;
  /** Transparent rows, a subtly tinted section, or the compact legacy DokuWiki look. */
  variant?: "plain" | "soft" | "legacy";
  /** Shows quiet ordinal numbers beside direct reference children. */
  numbered?: boolean;
  /** Controls DOI/copy/BibTeX actions on child references. */
  actions?: "auto" | "none";
  /** Shows citation count/backlink actions when citations exist. */
  backlinks?: boolean;
  /** Reference-row spacing density. */
  density?: "compact" | "comfortable";
  /**
   * Renders `label` as a visible heading at this level, or not at all
   * (`"none"`, the default) - the common case on a real wiki page, which
   * already provides its own heading (e.g. `=== References ===`) directly
   * above the component. `label` still names the section accessibly
   * either way.
   */
  headingLevel?: "none" | "2" | "3" | "4" | "5" | "6";
};

export function Bibliography({
  label,
  variant = "plain",
  numbered = true,
  actions = "auto",
  backlinks = true,
  density = "compact",
  headingLevel = "none",
  container,
}: BibliographyProps & { container?: ShadowRoot }) {
  const headingId = `met-bibliography-${useId().replaceAll(":", "")}`;
  const host = container?.host;
  // Legacy replicates a real DokuWiki page's own literal source - a bold
  // "**References**:" line followed by a manual "\\" break, never an
  // actual wiki heading - so its label always renders that way,
  // independent of heading-level (which has no equivalent in that source
  // to duplicate in the first place).
  const showLegacyLabel = variant === "legacy" && Boolean(label);
  const showHeading =
    !showLegacyLabel && Boolean(label) && headingLevel !== "none";
  const HeadingTag = showHeading
    ? (`h${headingLevel}` as "h2" | "h3" | "h4" | "h5" | "h6")
    : undefined;
  const labelledById = showLegacyLabel || showHeading ? headingId : undefined;

  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) return;
    host.dataset.metBibliographyVariant = variant;
    host.dataset.metBibliographyNumbered = String(numbered);
    host.dataset.metBibliographyActions = actions;
    host.dataset.metBibliographyBacklinks = String(backlinks);
    host.dataset.metBibliographyDensity = density;
    return () => {
      delete host.dataset.metBibliographyVariant;
      delete host.dataset.metBibliographyNumbered;
      delete host.dataset.metBibliographyActions;
      delete host.dataset.metBibliographyBacklinks;
      delete host.dataset.metBibliographyDensity;
    };
  }, [host, variant, numbered, actions, backlinks, density]);

  return (
    <section
      className="met-bibliography"
      data-variant={variant}
      data-density={density}
      aria-label={label && !labelledById ? label : undefined}
      aria-labelledby={labelledById}
    >
      {showLegacyLabel ? (
        <p id={headingId} className="met-bibliography__legacy-label">
          <strong>{label}</strong>:
        </p>
      ) : showHeading && HeadingTag ? (
        <HeadingTag
          id={headingId}
          className="met-bibliography__heading"
          part="heading"
        >
          {label}
        </HeadingTag>
      ) : null}
      <ul className="met-bibliography__list" part="list">
        <slot />
      </ul>
    </section>
  );
}
