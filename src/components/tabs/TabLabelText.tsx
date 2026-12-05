/**
 * A tab button's text: its `label`, and its `short-label` when it has one,
 * which Tabs.css shows instead on a narrow strip. The short text is hidden
 * from assistive technology - the button's accessible name stays the full
 * label (tabAccessibleName) whichever text is on screen.
 */
export function TabLabelText({
  label,
  shortLabel,
}: {
  label: string;
  shortLabel: string;
}) {
  if (!shortLabel) return <>{label}</>;
  return (
    <>
      <span className="met-tabs__tab-label-full">{label}</span>
      <span className="met-tabs__tab-label-short" aria-hidden="true">
        {shortLabel}
      </span>
    </>
  );
}

/**
 * The full label (and badge) as the name of a tab that has a short label:
 * on a narrow strip the full text is not displayed, so it cannot name the
 * button from its content. Undefined otherwise - the content names it.
 */
export function tabAccessibleName(
  label: string,
  shortLabel: string,
  badge?: string,
): string | undefined {
  if (!shortLabel) return undefined;
  return badge?.trim() ? `${label} ${badge.trim()}` : label;
}
