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
};

export function Bibliography({
  label,
  variant = "plain",
  numbered = true,
  actions = "auto",
  backlinks = true,
  density = "compact",
  container,
}: BibliographyProps & { container?: ShadowRoot }) {
  const headingId = `met-bibliography-${useId().replaceAll(":", "")}`;
  const host = container?.host;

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
      role="doc-bibliography"
      aria-labelledby={label ? headingId : undefined}
    >
      {label ? (
        <h2 id={headingId} className="met-bibliography__heading" part="heading">
          {label}
        </h2>
      ) : null}
      <div className="met-bibliography__list" part="list">
        <slot />
      </div>
    </section>
  );
}
