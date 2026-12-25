import { useEffect, useId, useRef } from "react";
import { ChevronDown } from "../../shared/icons/react";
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
/** Space between the button and the menu, and the menu and the viewport. */
const GAP = 6;
const EDGE = 8;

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
    // Positioned in `beforetoggle`, before the first paint of the open
    // menu (never one frame at the UA's default place).
    const onBeforeToggle = (event: Event) => {
      if ((event as ToggleEvent).newState !== "open") return;
      const anchor = button.getBoundingClientRect();
      menu.style.insetInlineStart = "auto";
      menu.style.top = `${anchor.bottom + GAP}px`;
      menu.style.maxBlockSize = "";
      // Width is only known once rendered: clamp after layout, still
      // before paint (rAF runs ahead of the next paint).
      menu.style.left = `${Math.max(EDGE, anchor.right - 240)}px`;
      requestAnimationFrame(() => {
        const width = menu.offsetWidth;
        menu.style.left = `${Math.min(
          Math.max(EDGE, anchor.right - width),
          window.innerWidth - width - EDGE,
        )}px`;
        // Vertically: below the button, or above it when the menu does not
        // fit below and there is more room above - and never taller than
        // the room it has (it scrolls inside instead).
        const height = menu.offsetHeight;
        const below = window.innerHeight - anchor.bottom - GAP - EDGE;
        const above = anchor.top - GAP - EDGE;
        const flip = height > below && above > below;
        const room = Math.max(0, flip ? above : below);
        menu.style.maxBlockSize = `min(${room}px, 28rem)`;
        menu.style.top = flip
          ? `${anchor.top - GAP - Math.min(height, room)}px`
          : `${anchor.bottom + GAP}px`;
      });
    };
    // A fixed-position menu would drift away from its button when the page
    // scrolls or resizes under it: close it instead (as native menus do).
    const close = () => menu.hidePopover?.();
    const onToggle = (event: Event) => {
      const open = (event as ToggleEvent).newState === "open";
      button.setAttribute("aria-expanded", String(open));
      if (!open) {
        window.removeEventListener("scroll", close);
        window.removeEventListener("resize", close);
        return;
      }
      window.addEventListener("scroll", close, { passive: true, once: true });
      window.addEventListener("resize", close, { passive: true, once: true });
      // Focus the current tab's entry (or the first one).
      const items = Array.from(
        menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      );
      (
        items.find((item) => item.getAttribute("aria-checked") === "true") ??
        items[0]
      )?.focus({ preventScroll: true });
    };
    menu.addEventListener("beforetoggle", onBeforeToggle);
    menu.addEventListener("toggle", onToggle);
    return () => {
      menu.removeEventListener("beforetoggle", onBeforeToggle);
      menu.removeEventListener("toggle", onToggle);
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // A menu is one Tab stop: close it (which hands focus back to the More
    // button) and let the browser move on from there.
    if (event.key === "Tab") {
      menuRef.current?.hidePopover?.();
      return;
    }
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
                // Select first, then close: closing returns focus to the
                // More button, and activation then moves it to the tab.
                onSelect(tab.id);
                menuRef.current?.hidePopover?.();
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
