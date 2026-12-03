import { useEffect, useId, useRef } from "react";
import { ChevronDown } from "../../shared/icons";
import type { TabIconName } from "./tabIconNames";
import { TAB_ICONS } from "./tabIcons";

type MenuTab = {
  id: string;
  label: string;
  disabled: boolean;
  icon: TabIconName | undefined;
};

/**
 * `overflow="menu"`: while the strip overflows, a trailing "More" button
 * opens a list of every tab, so a reader on a narrow screen can jump to
 * any of them without scrolling the strip. It is a native `popover` (top
 * layer: never clipped by the sticky strip, light-dismissed by the
 * browser, Esc to close) and no library. Positioned once per opening
 * below the button, clamped to the viewport.
 */
export function TabsMoreMenu({
  tabs,
  activeId,
  onSelect,
}: {
  tabs: readonly MenuTab[];
  activeId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const popoverId = `met-tabs-more-${useId().replace(/:/g, "")}`;
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const menu = menuRef.current;
    const button = buttonRef.current;
    if (!menu || !button) return;
    const onToggle = (event: Event) => {
      const open = (event as ToggleEvent).newState === "open";
      button.setAttribute("aria-expanded", String(open));
      if (!open) return;
      const anchor = button.getBoundingClientRect();
      const width = menu.offsetWidth;
      const left = Math.min(
        Math.max(8, anchor.right - width),
        window.innerWidth - width - 8,
      );
      menu.style.insetInlineStart = "auto";
      menu.style.left = `${left}px`;
      menu.style.top = `${anchor.bottom + 6}px`;
      // Focus the current tab's entry (or the first one).
      const items = Array.from(
        menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      );
      (
        items.find((item) => item.getAttribute("aria-checked") === "true") ??
        items[0]
      )?.focus();
    };
    menu.addEventListener("toggle", onToggle);
    return () => menu.removeEventListener("toggle", onToggle);
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ),
    );
    const index = items.indexOf(event.target as HTMLButtonElement);
    const step =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step !== 0) {
      event.preventDefault();
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        part="more"
        className="met-tabs__more"
        popoverTarget={popoverId}
        aria-haspopup="menu"
        aria-expanded="false"
      >
        <span>More</span>
        <ChevronDown aria-hidden="true" />
      </button>
      <div
        ref={menuRef}
        id={popoverId}
        popover="auto"
        role="menu"
        aria-label="All tabs"
        part="more-menu"
        className="met-tabs__more-menu"
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon ? TAB_ICONS[tab.icon] : undefined;
          return (
            <button
              key={tab.id}
              type="button"
              role="menuitemradio"
              aria-checked={tab.id === activeId}
              disabled={tab.disabled}
              className="met-tabs__more-item"
              onClick={() => {
                menuRef.current?.hidePopover?.();
                onSelect(tab.id);
              }}
            >
              {Icon && (
                <Icon
                  className="met-tabs__tab-icon"
                  aria-hidden="true"
                  focusable="false"
                />
              )}
              {tab.label.trim()}
            </button>
          );
        })}
      </div>
    </>
  );
}
