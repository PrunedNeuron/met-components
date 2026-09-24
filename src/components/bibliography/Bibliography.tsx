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
  // variant controls presentation; heading-level controls the visible
  // heading. Legacy never overrides heading semantics - a real CORSIPP
  // page provides its own wiki heading (=== References ===) directly
  // above the component, so heading-level="none" (the default) renders
  // no internal visible heading for legacy exactly as it does for every
  // other variant. label still names the section accessibly either way.
  const showHeading = Boolean(label) && headingLevel !== "none";
  const HeadingTag = showHeading
    ? (`h${headingLevel}` as "h2" | "h3" | "h4" | "h5" | "h6")
    : undefined;
  const labelledById = showHeading ? headingId : undefined;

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
      {showHeading && HeadingTag ? (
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
