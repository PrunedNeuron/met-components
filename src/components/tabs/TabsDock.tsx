import type React from "react";
import { forwardRef, useEffect, useRef, useState } from "react";
import { TabLabelText, tabAccessibleName } from "./TabLabelText";
import { useSlidingIndicator } from "./useSlidingIndicator";
import type { TabDescriptor } from "./useTabsChildren";

/**
 * Keeps the shown section's button in view inside the dock's own row -
 * scrolling the row only, never the page.
 */
export function revealActiveDockTab(
  dock: Element | null,
  behavior: ScrollBehavior,
): void {
  const list = dock?.querySelector<HTMLElement>(".met-tabs__dock-list");
  const button = list?.querySelector<HTMLElement>("[aria-current]");
  if (!list || !button || list.scrollWidth <= list.clientWidth) return;
  if (typeof list.scrollTo !== "function") return;
  list.scrollTo({
    left: button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2,
    behavior,
  });
}

/**
 * The docked tab bar (see useTabsDock.ts): a compact, full-width row of
 * text tabs with an underline indicator that slides in below the site
 * header once the real tab strip has scrolled away.
 *
 * It is navigation that SUPPLEMENTS the tablist, not a second tablist: a
 * `<nav>` of buttons, the shown section marked `aria-current`. While the
 * dock is hidden, Tabs.css makes it `visibility: hidden`, which also takes
 * it out of the tab order and the accessibility tree. Arrow keys, Home and
 * End move between its buttons, like in the strip.
 */
export const TabsDock = forwardRef<
  HTMLDivElement,
  {
    tabs: TabDescriptor[];
    activeId: string | undefined;
    label: string;
    /** `sticky-variant`: the bar's surface. */
    variant: string;
    /** The active tab's mark: an underline or a pill, sliding between tabs. */
    indicator: "line" | "pill";
    style?: React.CSSProperties;
    onSelect: (id: string) => void;
  }
>(function TabsDock(
  { tabs, activeId, label, variant, indicator, style, onSelect },
  ref,
) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null);
  useSlidingIndicator(listEl, "[aria-current]", activeId);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-centers when the active tab changes
  useEffect(() => {
    revealActiveDockTab(listRef.current?.parentElement ?? null, "smooth");
  }, [activeId]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const buttons = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ) ?? [],
    );
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const step =
      event.key === "ArrowRight"
        ? rtl
          ? -1
          : 1
        : event.key === "ArrowLeft"
          ? rtl
            ? 1
            : -1
          : 0;
    let next: number | undefined;
    if (step) next = (index + step + buttons.length) % buttons.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  return (
    <div
      ref={ref}
      className="met-tabs__dock"
      part="dock"
      data-variant={variant}
      data-indicator-style={indicator}
      style={style}
    >
      <nav
        aria-label={label}
        className="met-tabs__dock-nav"
        onKeyDown={handleKeyDown}
      >
        <div
          ref={(node) => {
            listRef.current = node;
            setListEl(node);
          }}
          className="met-tabs__dock-list"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="met-tabs__dock-tab"
              part={
                tab.id === activeId ? "dock-tab active-dock-tab" : "dock-tab"
              }
              aria-current={tab.id === activeId ? "true" : undefined}
              disabled={tab.disabled}
              onClick={() => onSelect(tab.id)}
              aria-label={tabAccessibleName(tab.label.trim(), tab.shortLabel)}
            >
              <TabLabelText
                label={tab.label.trim()}
                shortLabel={tab.shortLabel}
              />
            </button>
          ))}
          <span className="met-tabs__indicator" aria-hidden="true" />
        </div>
      </nav>
      {/* Reading progress through the tab set (a scroll-driven animation;
          Tabs.css), where the browser supports it. */}
      <span className="met-tabs__dock-progress" aria-hidden="true" />
    </div>
  );
});
