import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isRtl } from "../../shared/direction";
import { fragmentFor, nextLayout } from "../../shared/fragment";
import { ChevronLeft, ChevronRight } from "../../shared/icons/react";
import { prefersReducedMotion } from "../../shared/prefersReducedMotion";
import { scrollIntoViewBelowChrome } from "../../shared/scrollOffset";
import { TabLabelText, tabAccessibleName } from "./TabLabelText";
import {
  resolveNextActive,
  type StateTransitionResult,
  type TabsActivationSource,
} from "./Tabs.stateTransition";
import { revealActiveDockTab, TabsDock } from "./TabsDock";
import { TabsMoreMenu } from "./TabsMoreMenu";
import type { TabIconName } from "./tabIconNames";
import { TAB_ICONS } from "./tabIcons";
import { usePanelHeightMorph } from "./usePanelHeightMorph";
import { useHoverHighlight, useSlidingIndicator } from "./useSlidingIndicator";
import {
  resetTabToFallback,
  type TabDescriptor,
  useTabsChildren,
} from "./useTabsChildren";
import {
  resolveStickyMode,
  type TabsStickyMode,
  useTabsDock,
} from "./useTabsDock";
import { measureTabsOverflow, useTabsOverflow } from "./useTabsOverflow";
import { useTabsUrlSync } from "./useTabsUrlSync";

/** Marks the panel shown at the enhanced component's first paint - see the light-DOM mutation effect. */
const INITIAL_PANEL_ATTR = "data-met-initial";

type TabsStickyVariant =
  | "frosted"
  | "solid"
  | "minimal"
  | "floating"
  | "compact"
  | "inherit";

/** Strip variants whose docked bar, under `sticky-variant="inherit"`, uses
 * a sliding pill rather than an underline. */
const FILLED_VARIANTS = new Set([
  "soft",
  "pill",
  "solid",
  "segmented",
  "glass",
  "floating",
  "contained",
]);

export type TabsProps = {
  /** Accessible name for the tab list. Falls back to a generic label when omitted - real project pages should author an explicit one. */
  label?: string;
  /** Stable id of the active tab. The first enabled tab is used when absent or invalid. Not a global runtime-configurable default - it is inherently per-instance authoring, like slider's own `initialSlide`. */
  active?: string;
  /** Whether keyboard focus movement between tabs immediately selects the focused tab, or requires `Enter`/`Space`. */
  activation?: "auto" | "manual";
  /** Visual treatment. */
  variant?:
    | "soft"
    | "underline"
    | "minimal"
    | "pill"
    | "bordered"
    | "legacy"
    | "segmented"
    | "enclosed"
    | "solid"
    | "overline"
    | "glass"
    | "floating"
    | "ghost"
    | "contained"
    | "rail";
  /** Tab list axis - a horizontal row above the panel content (the default), or a vertical side column beside it. */
  orientation?: "horizontal" | "vertical";
  /** Intrinsic-width labels, or tabs stretched to fill the available width. */
  fit?: "content" | "fill";
  /** Narrow-space behavior for an overflowing tab strip. */
  overflow?: "scroll" | "wrap" | "menu";
  /** Whether subtle edge scroll buttons appear on an overflowing tab strip. */
  scrollControls?: "auto" | "always" | "never";
  /** Spacing density. `"auto"` may adapt to the component's own available width via container queries. */
  density?: "auto" | "compact" | "comfortable";
  /** Panel entrance animation. Always disabled under `prefers-reduced-motion: reduce`, regardless of this prop. */
  transition?: "none" | "fade" | "fade-up" | "slide" | "scale" | "blur";
  /** Explicit panel-transition duration in milliseconds. */
  transitionDuration?: number;
  /** Keeps the active tab/descendant state reflected in the URL fragment. */
  syncUrl?: boolean;
  /** How tab-originated URL changes affect browser history. Never applies to a `hashchange`-originated activation, which never rewrites history itself. */
  history?: "replace" | "push";
  /** Whether arrow-key navigation wraps from the last tab back to the first, and vice versa. */
  loop?: boolean;
  /** Keeps the active tab's button scrolled into view in an overflowing tab strip. */
  scrollActive?: boolean;
  /** Where content-sized tabs sit along a horizontal strip. */
  align?: "start" | "center" | "end";
  /** Tab label size - `"md"` inherits the surrounding text size. */
  size?: "sm" | "md" | "lg";
  /** Pins the tab strip below the site chrome while its panels scroll: `auto` (default) pins it except in a short viewport (a phone held sideways); `always` pins at every size; `none` never pins. Legacy boolean spellings are accepted. */
  sticky?: TabsStickyMode | boolean;
  /** The docked bar's look: frosted (default), solid, minimal, floating, compact, or inherit (matches the strip's variant). */
  stickyVariant?: TabsStickyVariant;
  /** After a user switches tabs while the strip is pinned, scroll the new panel's start into view just below the strip (`auto`, the default) or leave the page where it is (`never`). */
  scrollOnChange?: "auto" | "never";
  /** Whether the divider line between the tab strip and the panels is drawn. */
  divider?: boolean;
  /** Accent color for this tab strip only - any valid CSS color; invalid values are ignored. */
  accent?: string;
};

/**
 * A usable CSS color, or `undefined`. Validated before it is written into
 * an inline custom property so a malformed or hostile value (`url(...)`, a
 * stray `;`) never reaches the stylesheet - the same approach as
 * Table.element.ts's own `toColor()`.
 */
function toAccentColor(value: string | undefined): string | undefined {
  const v = value?.trim();
  if (!v || v.length > 80) return undefined;
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports("color", v) ? v : undefined;
  }
  return /^[#\w(),.%\s/-]+$/.test(v) ? v : undefined;
}

/** Feature-detects `hidden="until-found"`/`beforematch` (Chromium 102+) - TABS.md §10's explicitly optional/feature-detected progressive enhancement over plain `hidden`. */
function supportsBeforeMatch(): boolean {
  return typeof document !== "undefined" && "onbeforematch" in document.body;
}

function TabIcon({ name }: { name: TabIconName }) {
  const Icon = TAB_ICONS[name];
  return (
    <Icon
      className="met-tabs__tab-icon"
      part="tab-icon"
      aria-hidden="true"
      focusable="false"
    />
  );
}

/**
 * The tab list's name when no `label` is authored: "‹project title› –
 * sections" inside a `<met-project>` with a title - its
 * `<met-project-header>`'s heading, or else (production pages) the
 * project's own leading heading - otherwise just "Sections".
 */
export function defaultTabsLabel(host: Element | undefined): string {
  const project = host?.closest("met-project");
  const heading =
    project?.querySelector(
      ":scope met-project-header :is(h1, h2, h3, h4, h5, h6)",
    ) ?? project?.querySelector(":scope > :is(h1, h2, h3)");
  const title = heading?.textContent?.replace(/\s+/g, " ").trim();
  return title ? `${title} – sections` : "Sections";
}

type EnhancementState = {
  activeId: string | undefined;
  enhanced: boolean;
};

const BUTTON_DOM_ID_PREFIX = "tab-button-";

/** DOM id of a tab's own shadow-rendered button - unique within one shadow root, which is all cross-referencing here ever needs (see this file's own comment on cross-shadow ARIA linking). */
function buttonDomId(tabId: string): string {
  return `${BUTTON_DOM_ID_PREFIX}${tabId}`;
}

/** The reverse of `buttonDomId` - recovers a tab id from the DOM id of whichever button element actually has focus right now. */
function tabIdFromButtonDomId(domId: string): string | undefined {
  return domId.startsWith(BUTTON_DOM_ID_PREFIX)
    ? domId.slice(BUTTON_DOM_ID_PREFIX.length)
    : undefined;
}

type ValidationResult =
  | { valid: true; candidates: { id: string; disabled: boolean }[] }
  | { valid: false; reason: string };

/**
 * Pure structural validation (TABS.md §4's "validate the tab structure
 * before hiding anything" and §15's failure table) - never itself logs or
 * mutates anything, so it can run freely on every render; the one caller
 * (the enhancement effect below) only ever acts on/warns about a genuine
 * change in its result, gated by that effect's own dependency array.
 */
function validateTabs(tabs: readonly TabDescriptor[]): ValidationResult {
  if (tabs.length <= 1) {
    return {
      valid: false,
      reason:
        tabs.length === 0
          ? "no <met-tab> children found"
          : "only one <met-tab> child - an ordinary readable section needs no tab navigation",
    };
  }
  const seenIds = new Set<string>();
  for (const tab of tabs) {
    if (!tab.id) {
      return {
        valid: false,
        reason:
          'a <met-tab> is missing a stable "id" - refusing to enhance rather than create an unstable deep-link identity',
      };
    }
    if (!tab.label.trim()) {
      return {
        valid: false,
        reason: `tab "${tab.id}" is missing a non-empty "label" - leaving fallback content in place`,
      };
    }
    if (seenIds.has(tab.id)) {
      return {
        valid: false,
        reason: `duplicate tab id "${tab.id}" - leaving fallback content in place`,
      };
    }
    seenIds.add(tab.id);
  }
  if (tabs.every((tab) => tab.disabled)) {
    return { valid: false, reason: "every tab is disabled" };
  }
  return {
    valid: true,
    candidates: tabs.map((tab) => ({ id: tab.id, disabled: tab.disabled })),
  };
}

/** Marks an `aria-label` this component added (vs an authored one). */
const PANEL_LABEL_ATTR = "data-met-tab-aria-label";

function applyEnhancedTabState(tabEl: HTMLElement, isActive: boolean): void {
  tabEl.setAttribute("role", "tabpanel");
  // Named after its tab by a managed `aria-label` (set in the effect
  // below) - no ID reference or element reflection can reach from this
  // light-DOM panel to a button inside the shadow root.
  if (isActive) {
    tabEl.removeAttribute("hidden");
    tabEl.removeAttribute("inert");
    // WAI-ARIA Tabs pattern: a tabpanel needs to be reachable via `Tab`
    // from its own tab button even when its content contains no
    // focusable element of its own (e.g. a panel that's pure prose) -
    // `tabindex="0"` directly on the panel itself is the APG's own
    // documented mechanism for this.
    tabEl.setAttribute("tabindex", "0");
  } else {
    // `"until-found"` (TABS.md §10, feature-detected) lets the browser's
    // own in-page Find reveal text inside an inactive panel and fire
    // `beforematch` on it - handled below by this component's own
    // `beforematch` listener, which routes it through the same
    // `resolveNextActive`/`requestActivate` path as any other reveal.
    // Plain presence-only `hidden` is the correct, fully-functional
    // fallback wherever `beforematch` isn't supported (TABS.md §15's
    // "unsupported optional web API -> normal core Tabs still work").
    const usesBeforeMatch = supportsBeforeMatch();
    tabEl.setAttribute("hidden", usesBeforeMatch ? "until-found" : "");
    // `inert` excludes a subtree from the browser's own find-in-page
    // search - directly at odds with `"until-found"`'s entire purpose of
    // staying findable so `beforematch` can fire. Only the plain-hidden
    // fallback (no find-in-page interaction possible anyway) gets `inert`.
    if (usesBeforeMatch) tabEl.removeAttribute("inert");
    else tabEl.setAttribute("inert", "");
    tabEl.removeAttribute("tabindex");
  }
  const heading = tabEl.querySelector<HTMLElement>(
    "[data-met-tab-fallback-heading]",
  );
  if (heading) heading.hidden = true;
}

/**
 * How much of `scroller`'s own leading/trailing edge is currently (or, at
 * this exact synchronous moment, ABOUT to be) reserved as clearance for a
 * floating edge-scroll chevron - see Tabs.css's own `[data-edge-start]`/
 * `[data-edge-end]` rule this mirrors. `isButtonVisible`/
 * `scrollButtonIntoScroller` below need this so they never treat a tab
 * sitting behind that reserved strip as "visible"/"already in place."
 *
 * Deliberately re-measures via `measureTabsOverflow` directly, rather than
 * reading the scroller's OWN current computed padding (which would be the
 * simpler-looking approach) - on this component's very first commit, the
 * `scroll-active` effect below runs in the SAME pre-paint layout-effect
 * flush as `useTabsOverflow`'s own first measurement, but BEFORE that
 * hook's state update has actually re-rendered/re-committed the DOM with
 * its own reserved padding applied (confirmed empirically: the padding-
 * unaware version of this function let an authored off-screen `active` tab
 * land exactly behind the about-to-appear end control). Re-running the
 * same pure formula here reads the scroller's REAL, already-current
 * layout (`scrollWidth`/`clientWidth` are accurate synchronously inside a
 * layout effect, independent of whether React has re-rendered yet), so
 * this always reflects the clearance that's either already applied or is
 * about to be on the very next commit - correct either way.
 */
/**
 * Tabs.css's `--met-tabs-edge-size` in pixels: 2rem, or 0 on a touch-only
 * device (where Tabs.css hides the chevrons and zeroes it). Computed from
 * the same media query and the root font size, since `getComputedStyle`
 * never resolves a plain custom property's `rem` value.
 */
function edgeSizePx(): number {
  if (
    typeof matchMedia === "function" &&
    matchMedia("(hover: none), (pointer: coarse)").matches
  ) {
    return 0;
  }
  const rootFont = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return 2 * (Number.isFinite(rootFont) && rootFont > 0 ? rootFont : 16);
}

function getEdgeInsets(
  scroller: HTMLElement,
  orientation: "horizontal" | "vertical",
  edgeControlsEnabled: boolean,
  menuMode = false,
): { leading: number; trailing: number } {
  if (!edgeControlsEnabled && !menuMode) return { leading: 0, trailing: 0 };
  const { isOverflowing } = measureTabsOverflow(scroller, orientation);
  if (!isOverflowing) return { leading: 0, trailing: 0 };
  if (menuMode) {
    // `overflow="menu"`: the "More" button covers the strip's end
    // (Tabs.css: `--met-tabs-more-size`, 5.5rem) - a tab picked from the
    // menu must clear it, with a little air.
    const rootFont = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize,
    );
    const rem = Number.isFinite(rootFont) && rootFont > 0 ? rootFont : 16;
    return { leading: 0, trailing: 6 * rem };
  }
  // Symmetric, NOT keyed to the CURRENT `canScrollStart`/`canScrollEnd`
  // (tried while fixing this - a real, confirmed bug in its own right):
  // this is only ever consulted from the scroll-active effect's very
  // first, one-time positioning of an authored off-screen `active` tab,
  // computed BEFORE that scroll happens - at that moment `canScrollStart`
  // is still `false` (we're still at rest, position 0), even though the
  // DESTINATION this is about to scroll to will legitimately need
  // leading clearance too (having moved away from the very start). Using
  // only the pre-scroll state reserved solely the trailing side, so the
  // target position computed against that under-estimated bound got
  // silently clamped short by the browser once actually assigned
  // (confirmed directly - the button landed exactly one edge-control's
  // width shy of where it needed to be). Reserving both sides whenever
  // genuinely overflowing is a safe over-estimate for this one-time
  // computation - landing a few px earlier than strictly necessary in
  // the rare case the destination is itself exactly at one extreme is
  // imperceptible, unlike under-reserving.
  //
  // Mirrors Tabs.css's own `--met-tabs-edge-size` (2rem at the default
  // 16px root font-size) - this only needs to be a safe, same-order-of-
  // magnitude clearance estimate for scroll-positioning purposes, not a
  // pixel-perfect readout, so a plain constant (rather than parsing the
  // custom property's own un-resolved `"2rem"` string via
  // `getPropertyValue`, which `getComputedStyle` never resolves to a used
  // pixel value for a plain custom property) is the simplest correct
  // choice here.
  const edge = edgeSizePx();
  return { leading: edge, trailing: edge };
}

/** Whether `button` is already fully visible inside `scroller` on the axis `orientation` scrolls - used by the `scroll-active` effect below to decide whether the very first resolution needs to scroll at all (PR review: an authored `active` need not be the first/already-visible tab). `scroller` may be `null` if it hasn't been measured yet - treated as "assume visible," matching the pre-existing "don't scroll on the very first, ordinary case" behavior. `insets` excludes whatever edge-scroll-control clearance (Tabs.css's own `--met-tabs-edge-size`) is reserved on each side - see `getEdgeInsets`'s own comment. */
function isButtonVisible(
  button: HTMLElement,
  scroller: HTMLElement | null,
  orientation: "horizontal" | "vertical",
  insets: { leading: number; trailing: number },
): boolean {
  if (!scroller) return true;
  const scrollerRect = scroller.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  if (orientation === "vertical") {
    return (
      buttonRect.top >= scrollerRect.top + insets.leading &&
      buttonRect.bottom <= scrollerRect.bottom - insets.trailing
    );
  }
  return (
    buttonRect.left >= scrollerRect.left + insets.leading &&
    buttonRect.right <= scrollerRect.right - insets.trailing
  );
}

/**
 * Scrolls `button` into view WITHIN `scroller`'s own bounds only, by
 * directly adjusting `scrollLeft`/`scrollTop` by the visual pixel delta
 * needed - deliberately NOT `button.scrollIntoView()`, which climbs every
 * scrollable ancestor and would keep going past the tab strip's own
 * scroller to the surrounding PAGE if this `<met-tabs>` instance itself
 * isn't currently in the viewport (confirmed empirically: an authored
 * `active` selecting an off-screen tab in an overflowing strip, on a
 * component that itself sits below the fold, hijacked the whole page's
 * scroll position on load - a real, surprising regression on an ordinary
 * page, not just a test artifact). Using `getBoundingClientRect()` deltas
 * rather than raw `scrollLeft` arithmetic is RTL-safe for free: adding/
 * subtracting a visual pixel delta to the CURRENT `scrollLeft` moves the
 * viewport by that amount regardless of which origin/sign convention the
 * browser uses for `scrollLeft` in a right-to-left writing mode.
 *
 * `insets` excludes whatever edge-scroll-control clearance is reserved on
 * each side, the same as `isButtonVisible` above - otherwise this could
 * scroll a button to sit exactly at the scroller's raw geometric edge,
 * directly behind where a floating chevron (and its own reserved padding)
 * then renders.
 */
function scrollButtonIntoScroller(
  button: HTMLElement,
  scroller: HTMLElement,
  orientation: "horizontal" | "vertical",
  insets: { leading: number; trailing: number },
  smooth = false,
): void {
  const buttonRect = button.getBoundingClientRect();
  const scrollerRect = scroller.getBoundingClientRect();
  const vertical = orientation === "vertical";
  const start =
    (vertical ? scrollerRect.top : scrollerRect.left) + insets.leading;
  const end =
    (vertical ? scrollerRect.bottom : scrollerRect.right) - insets.trailing;
  const buttonStart = vertical ? buttonRect.top : buttonRect.left;
  const buttonEnd = vertical ? buttonRect.bottom : buttonRect.right;
  const delta =
    buttonStart < start
      ? buttonStart - start
      : buttonEnd > end
        ? buttonEnd - end
        : 0;
  if (delta === 0) return;
  if (
    smooth &&
    !prefersReducedMotion() &&
    typeof scroller.scrollBy === "function"
  ) {
    scroller.scrollBy({
      [vertical ? "top" : "left"]: delta,
      behavior: "smooth",
    });
  } else if (vertical) {
    scroller.scrollTop += delta;
  } else {
    scroller.scrollLeft += delta;
  }
}

function dispatchChangeEvent(
  hostEl: HTMLElement,
  result: StateTransitionResult,
  source: TabsActivationSource,
): void {
  if (!result.changed || result.active === undefined) return;
  hostEl.dispatchEvent(
    new CustomEvent("met-tabs-change", {
      bubbles: true,
      composed: true,
      detail: { active: result.active, previous: result.previous, source },
    }),
  );
}

/**
 * `<met-tabs>`'s React component - the tablist/controller UI, rendered
 * into this element's own Shadow DOM. It never renders, moves, clones, or
 * otherwise takes ownership of panel content: every direct `<met-tab>`
 * child stays exactly where DokuWiki/the author put it, in light DOM,
 * untouched (TABS.md §5) - this component only ever toggles `hidden`/
 * `inert`/ARIA attributes on those existing elements, imperatively, from
 * `useLayoutEffect`. The shadow tree itself renders only the tablist
 * chrome plus one plain, unstyled default `<slot>` that passively
 * projects those light-DOM children through - required for them to be
 * part of the rendered tree at all once this host has a shadow root (see
 * this function's own JSX below for the full reasoning), not because
 * anything needs `::slotted()` styling from inside the shadow root.
 *
 * Renders `null` (nothing at all - not even an empty tablist) until
 * structural validation succeeds (TABS.md §4's atomic enhancement
 * sequence) - the light-DOM fallback (every panel visible, fallback
 * headings visible) stays exactly as DokuWiki rendered it in that case,
 * which is the correct, safe behavior for zero/one tabs, duplicate ids, a
 * missing id, or every tab disabled (see `validateTabs` above and TABS.md
 * §15's failure table).
 */
export function Tabs({
  label,
  active: authoredActive,
  activation = "auto",
  variant = "soft",
  orientation = "horizontal",
  fit = "content",
  overflow = "scroll",
  scrollControls = "auto",
  density = "auto",
  transition = "slide",
  // No default here (unlike every other prop) - see the `wrapperStyle`
  // computation below for why `undefined` needs to survive all the way
  // there, distinguishing "genuinely not authored/configured" (CSS's own
  // `:host` fallback should control) from an explicit value (which must
  // win over any CSS override).
  transitionDuration,
  syncUrl = true,
  history = "replace",
  loop = true,
  scrollActive = true,
  align = "start",
  size = "md",
  sticky: stickyProp = "always",
  stickyVariant = "frosted",
  scrollOnChange = "auto",
  divider = true,
  accent,
  container,
}: TabsProps & { container?: ShadowRoot }) {
  const tabs = useTabsChildren(container);
  const hostEl = (container as ShadowRoot | undefined)?.host as
    | HTMLElement
    | undefined;
  // A tab set nested inside another one's panel never pins unless it says
  // so explicitly: two strips would dock at the same offset and the inner
  // one would cover the outer.
  const stickyMode =
    !hostEl?.hasAttribute("sticky") &&
    hostEl?.parentElement?.closest("met-tabs")
      ? "none"
      : resolveStickyMode(stickyProp);
  // `overflow="menu"` scrolls like `scroll`, but a horizontal strip offers
  // a "More" menu instead of chevrons (a vertical column keeps them).
  const menuMode = overflow === "menu" && orientation === "horizontal";
  const chevronsAllowed = overflow !== "wrap" && !menuMode;
  const [barEl, setBarEl] = useState<HTMLDivElement | null>(null);
  const [dockEl, setDockEl] = useState<HTMLDivElement | null>(null);
  const {
    scrollerRef,
    tablistRef,
    isOverflowing,
    canScrollStart,
    canScrollEnd,
    scrollByDirection,
  } = useTabsOverflow(orientation);
  // Populated by the merged ref callback on `.met-tabs__scroller` below -
  // `useTabsOverflow`'s own `scrollerRef` is a setter-only callback (it
  // keeps the actual node in its own internal state), so the scroll-active
  // effect needs its own handle on the same element to measure visibility.
  const scrollerElRef = useRef<HTMLElement | null>(null);
  const [tablistEl, setTablistEl] = useState<HTMLElement | null>(null);
  const mergedTablistRef = useCallback(
    (node: HTMLElement | null) => {
      tablistRef(node);
      setTablistEl(node);
    },
    [tablistRef],
  );

  const [state, setState] = useState<EnhancementState>({
    activeId: undefined,
    enhanced: false,
  });
  const [focusedId, setFocusedId] = useState<string | undefined>(undefined);
  useSlidingIndicator(
    tablistEl,
    '.met-tabs__tab[aria-selected="true"]',
    // `align` moves the tabs without resizing the list or any tab.
    `${state.activeId}|${align}`,
  );
  useHoverHighlight(tablistEl, variant === "ghost");

  const previousAuthoredActiveRef = useRef(authoredActive);
  // Values written by this component's own live-selection reflection.
  // The active attribute is observed by the custom-element adapter, so
  // reflecting it causes a fresh React render that otherwise looks like
  // a real author/API write. Mark internal writes before setAttribute()
  // and consume the marker in the structural effect below.
  const internallyReflectedActiveValuesRef = useRef(new Set<string>());
  // Frozen at mount, NEVER updated afterward - unlike the live
  // `authoredActive` prop (which the active-reflection effect below
  // deliberately makes track the user's own last selection once they
  // interact at all), this is the one place that still remembers the
  // TRUE original page-load default. `requestReset` (PR review: restore
  // the initial selection when history returns to no hash) needs exactly
  // this - falling back to the live `authoredActive` here would
  // incorrectly "reset" to whatever the user had most recently clicked,
  // not the actual original default, once reflection has already
  // overwritten it.
  const initialAuthoredActiveRef = useRef(authoredActive);
  const hasResolvedOnceRef = useRef(false);
  const hasScrolledOnceRef = useRef(false);
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  // Latest-ref pattern (matches Slider.tsx's own `slidesRef` and
  // useTabsUrlSync.ts's own `requestActivateRef`) - lets `requestActivate`/
  // `requestReset` read the CURRENT `state.activeId` synchronously, without
  // needing a `setState` functional updater (whose own callback body is not
  // a safe place for the side effects those two functions used to run
  // there - see `pendingChangeRef` below).
  const stateRef = useRef(state);
  stateRef.current = state;
  // Metadata for the one activation that most recently changed `state.activeId`,
  // consumed (and cleared) by the URL-write effect below - see that
  // effect's own comment for why this is a ref rather than extra state.
  const lastChangeRef = useRef<{
    source: TabsActivationSource;
    updateUrl: boolean;
  } | null>(null);
  // The one pending `met-tabs-change` dispatch (if any) produced by
  // whichever call most recently changed `state.activeId` - consumed (and
  // cleared) by the post-commit dispatch effect declared just after the
  // light-DOM mutation effect below. A synchronous listener must never
  // observe the event before the DOM mutation (hidden/inert/ARIA) that
  // event describes has actually been applied, and React is free to
  // replay a `setState` updater function - so this is recorded as plain
  // ref-mutation data alongside a plain-object `setState` call, never
  // dispatched from inside the updater itself.
  const pendingChangeRef = useRef<{
    result: StateTransitionResult;
    source: TabsActivationSource;
  } | null>(null);
  // Coalesces the `active`-attribute-reflection microtask below to at most
  // one pending write at a time - see that effect's own comment.
  const activeReflectPendingRef = useRef(false);

  const validation = useMemo(() => validateTabs(tabs), [tabs]);
  const enabledTabIds = validation.valid
    ? validation.candidates
        .filter((candidate) => !candidate.disabled)
        .map((candidate) => candidate.id)
    : [];
  const effectiveFocusedId =
    focusedId !== undefined && enabledTabIds.includes(focusedId)
      ? focusedId
      : state.activeId !== undefined && enabledTabIds.includes(state.activeId)
        ? state.activeId
        : enabledTabIds[0];
  // Keyed on the ids themselves: a label or disabled change yields a new
  // `tabs` array but the same ids, and must not re-run URL-hash handling
  // (which can scroll the page back to the fragment target).
  const tabIdsKey = tabs.map((tab) => tab.id).join("\u0000");
  // biome-ignore lint/correctness/useExhaustiveDependencies: tabIdsKey is the exact content of the ids.
  const tabIds = useMemo(() => tabs.map((tab) => tab.id), [tabIdsKey]);

  // Direction of the most recent selection change, for the directional
  // `transition="slide"` entrance (Tabs.css reads `data-direction` on the
  // wrapper). Derived during render from the previous/next tab POSITION -
  // idempotent for identical inputs, so a repeated render (StrictMode)
  // keeps the same answer. Defaults to "forward" for the first selection
  // and for any change involving an id no longer present.
  const directionRef = useRef<{
    id: string | undefined;
    direction: "forward" | "backward";
  }>({ id: undefined, direction: "forward" });
  if (directionRef.current.id !== state.activeId) {
    const previousIndex = tabIds.indexOf(directionRef.current.id ?? "");
    const nextIndex = tabIds.indexOf(state.activeId ?? "");
    directionRef.current = {
      id: state.activeId,
      direction:
        previousIndex >= 0 && nextIndex >= 0 && nextIndex < previousIndex
          ? "backward"
          : "forward",
    };
  }
  const direction = directionRef.current.direction;
  const accentColor = toAccentColor(accent);

  // The one place "which tab is active" is ever computed from a fresh
  // request - pointer clicks, keyboard activation, and the `activate()`/
  // `active`-property paths below all funnel through this (TABS.md §11's
  // "one clear state transition function").
  const requestActivate = useCallback(
    (
      id: string,
      source: TabsActivationSource,
      focusButton: boolean,
      // Defaults to this instance's own `syncUrl` setting for every
      // caller except the URL-sync hook itself, which always passes an
      // explicit `false` (see that hook's own header comment on why a
      // hash-driven activation must never write straight back to the URL
      // it just read, regardless of `syncUrl`).
      updateUrl: boolean = syncUrl,
    ) => {
      if (!validation.valid) return;
      const result = resolveNextActive({
        candidates: validation.candidates,
        currentActive: stateRef.current.activeId,
        requestedActive: id,
        authoredActive,
      });
      if (result.changed) {
        lastChangeRef.current = { source, updateUrl };
        pendingChangeRef.current = { result, source };
      }
      setState({
        activeId: result.active,
        enhanced: result.active !== undefined,
      });
      // Only ever the RESOLVED id - never the raw, possibly rejected/
      // disabled/nonexistent `id` a caller asked for (a bad `activate()`
      // call must not leave `focusedId` pointing at nothing, which would
      // give every real tab button `tabIndex={-1}` and strand keyboard
      // users out of the tablist entirely).
      if (result.active !== undefined) setFocusedId(result.active);
      if (focusButton) buttonRefs.current.get(result.active ?? id)?.focus();
    },
    [validation, authoredActive, syncUrl],
  );

  // Forces a fresh resolution as if nothing were currently active - used
  // when the URL fragment itself resets to empty (e.g. the Back button
  // returning past this instance's very first tab-originated history
  // entry - see useTabsUrlSync.ts's own comment on this). Bypasses
  // `resolveNextActive`'s own "stability" step (which would otherwise just
  // keep whatever's currently selected) so this genuinely falls through to
  // the TRUE original authored default/the first enabled tab, exactly like
  // a fresh mount - deliberately `initialAuthoredActiveRef`, not the live
  // `authoredActive` prop (see that ref's own comment on why).
  const requestReset = useCallback(
    (source: TabsActivationSource) => {
      if (!validation.valid) return;
      const previous = stateRef.current.activeId;
      const resolved = resolveNextActive({
        candidates: validation.candidates,
        currentActive: undefined,
        requestedActive: undefined,
        authoredActive: initialAuthoredActiveRef.current,
      });
      const result: StateTransitionResult = {
        ...resolved,
        previous,
        changed: resolved.active !== previous,
      };
      if (result.changed) {
        lastChangeRef.current = { source, updateUrl: false };
        pendingChangeRef.current = { result, source };
      }
      setState({
        activeId: result.active,
        enhanced: result.active !== undefined,
      });
      if (result.active !== undefined) setFocusedId(result.active);
    },
    [validation],
  );

  // Structural validation + initial/children-changed/authored-active-prop
  // resolution - see Tabs.stateTransition.ts's own header comment for why
  // an authored-`active`-prop change is distinguished from an ordinary
  // children-list mutation here (both call resolveNextActive, but only a
  // genuine authored-value CHANGE is passed as `requestedActive`).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `validation` (and its `candidates`/`reason` fields) is intentionally excluded - it's a fresh object every render, freshly recomputed from `tabs` right above; `tabs`/`authoredActive`/`validation.valid` below are its real, stable inputs.
  useLayoutEffect(() => {
    if (!validation.valid) {
      setState((prev) =>
        prev.enhanced || prev.activeId !== undefined
          ? { activeId: undefined, enhanced: false }
          : prev,
      );
      console.warn(
        `met-tabs: ${validation.reason} - leaving fallback content in place.`,
      );
      return;
    }
    const wasInternalReflection =
      authoredActive !== undefined &&
      internallyReflectedActiveValuesRef.current.delete(authoredActive);
    const authoredChanged =
      !wasInternalReflection &&
      authoredActive !== previousAuthoredActiveRef.current;
    if (authoredChanged) {
      // A genuine author/API write supersedes any internal values whose
      // adapter renders were coalesced, so they must not mask a later write.
      internallyReflectedActiveValuesRef.current.clear();
    }
    previousAuthoredActiveRef.current = authoredActive;

    const result = resolveNextActive({
      candidates: validation.candidates,
      currentActive: stateRef.current.activeId,
      requestedActive: authoredChanged ? authoredActive : undefined,
      authoredActive,
    });
    // Only a genuine RE-resolution (not this instance's very first one) is
    // "tabs-originated" in any URL-relevant sense - an authored `active`
    // attribute changing dynamically, or a children mutation knocking the
    // current selection back to some other valid tab, both behave like an
    // ordinary `api`-sourced change for URL-write purposes (TABS.md
    // §10/§11). The very first resolution never writes the URL itself -
    // the URL-sync hook below is what decides whether the INITIAL fragment
    // should override this default.
    if (hasResolvedOnceRef.current && result.changed) {
      lastChangeRef.current = { source: "api", updateUrl: syncUrl };
      pendingChangeRef.current = { result, source: "api" };
    }
    hasResolvedOnceRef.current = true;
    setState({
      activeId: result.active,
      enhanced: result.active !== undefined,
    });
  }, [tabs, authoredActive, validation.valid, syncUrl]);

  const paintedEnhancedRef = useRef(false);
  // Light-DOM mutation - toggles hidden/inert/ARIA on the actual <met-tab>
  // hosts, imperatively, never touching their own children (TABS.md §5).
  //
  // Also `data-met-initial`: the panel showing when the enhanced component
  // first paints is already on screen (the server-rendered pre-upgrade
  // strip showed it - the plugin's tabs.css), so it must not play the panel
  // `transition` as if it had just appeared (Tabs.css skips it for this
  // attribute). Whatever is active until that first paint - including a
  // deep link resolved by useTabsUrlSync before it - gets the mark, a
  // panel loses it once hidden, so switching back to it animates.
  useLayoutEffect(() => {
    if (!state.enhanced) {
      for (const tab of tabs) resetTabToFallback(tab.element);
      return;
    }
    for (const tab of tabs) {
      const isActive = tab.id === state.activeId;
      applyEnhancedTabState(tab.element, isActive);
      if (!isActive) tab.element.removeAttribute(INITIAL_PANEL_ATTR);
      else if (!paintedEnhancedRef.current)
        tab.element.setAttribute(INITIAL_PANEL_ATTR, "");
    }
  }, [tabs, state.enhanced, state.activeId]);
  useEffect(() => {
    if (!state.enhanced || paintedEnhancedRef.current) return;
    const frame = requestAnimationFrame(() => {
      paintedEnhancedRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [state.enhanced]);

  // Dispatches `met-tabs-change` for whichever activation most recently
  // changed `state.activeId` - declared AFTER the light-DOM mutation effect
  // above so React's guaranteed same-component `useLayoutEffect` ordering
  // ensures this always runs once the DOM (hidden/inert/ARIA) actually
  // reflects the new selection, never before it (a synchronous listener
  // must see the post-commit state, not a render-time snapshot).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `state.activeId`/`state.enhanced` are deliberately listed even though the body only reads `pendingChangeRef` - they're what make this effect re-run in the same commit the light-DOM mutation effect (declared just above, same dependencies) applies the DOM change this dispatch must follow.
  useLayoutEffect(() => {
    const pending = pendingChangeRef.current;
    pendingChangeRef.current = null;
    if (!pending || !hostEl) return;
    dispatchChangeEvent(hostEl, pending.result, pending.source);
  }, [state.activeId, state.enhanced, hostEl]);

  // Reflects the live selection back onto the host's own `active`
  // attribute/property (TABS.md §12's public API surface) - without this,
  // `tabsEl.active`/`tabsEl.getAttribute("active")` would permanently
  // return whatever was authored at mount, even after the user has since
  // clicked/keyed to a completely different tab. Safe to write back onto
  // the same attribute the `active` prop is itself sourced from: the next
  // render's `authoredActive` then simply equals `currentActive`, so
  // `resolveNextActive` reports `changed: false` (a genuine no-op, not a
  // loop) - and correctly makes this the new "stability" baseline for any
  // later children-list mutation, matching a user's actual last choice
  // rather than snapping back past it to the original authored default.
  useLayoutEffect(() => {
    if (!hostEl || state.activeId === undefined) return;
    if (hostEl.getAttribute("active") === state.activeId) return;
    // Coalesced to at most one pending microtask at a time: if a second
    // (or third...) commit changes `state.activeId` again before the
    // first-scheduled microtask has actually run, this guard skips
    // scheduling a redundant one rather than letting several queue up.
    // Critical for correctness, not just efficiency - reading
    // `stateRef.current.activeId` (the LATEST value) only inside the
    // microtask callback below, rather than closing over today's
    // `state.activeId`, is what makes a single coalesced write always
    // reflect wherever the selection ends up by the time it actually
    // runs, instead of a stale snapshot from whichever commit happened to
    // schedule first (confirmed empirically: closing over the per-commit
    // value let an earlier, already-superseded activation write itself
    // back after a later one, causing a real, briefly-visible revert-then-
    // recorrect flicker - e.g. a direct descendant-hash reveal on load
    // browsable moment where the JUST-revealed panel hid again).
    if (activeReflectPendingRef.current) return;
    activeReflectPendingRef.current = true;
    // Deferred via a microtask, NOT written synchronously here - `active`
    // is an observed contract attribute, so writing it fires
    // `attributeChangedCallback` -> a nested `#render()` on this SAME
    // root, from within this component's own commit. Confirmed
    // empirically (in a real browser - jsdom does not reproduce this) that
    // doing that write SYNCHRONOUSLY trips React's own "Maximum update
    // depth exceeded" (error #185) safeguard: React's nested-update-depth
    // tracking counts this kind of reentrant, same-root `root.render()`
    // call the same way it counts a runaway `setState`-during-render loop,
    // regardless of whether the values themselves would actually converge
    // (they do, in exactly one pass) - the guaranteed reentrancy itself is
    // what's unsafe, not the eventual result. Queuing the write for the
    // next microtask lets the current synchronous commit (and all of its
    // own effects) fully finish first, so the resulting `#render()` lands
    // as an ordinary, independent top-level render instead of a nested
    // one - breaking the reentrant call chain entirely.
    queueMicrotask(() => {
      activeReflectPendingRef.current = false;
      const currentId = stateRef.current.activeId;
      if (
        hostEl.isConnected &&
        currentId !== undefined &&
        hostEl.getAttribute("active") !== currentId
      ) {
        internallyReflectedActiveValuesRef.current.add(currentId);
        hostEl.setAttribute("active", currentId);
      }
    });
  }, [hostEl, state.activeId]);

  // Writes the resolved active tab to the URL fragment (TABS.md §10) -
  // `lastChangeRef` (set by whichever call just changed `state.activeId`)
  // is the single gate: `undefined`/`updateUrl: false` covers the initial
  // mount, a `"url"`/`"reveal"`-sourced activation (which must NEVER write
  // back - see useTabsUrlSync.ts), and any activation the caller
  // explicitly opted out of via `activate(id, { updateUrl: false })).
  // `history.replaceState`/`pushState`, not `location.hash =`, so this
  // never itself fires a `hashchange` the URL-sync hook would otherwise
  // have to filter back out.
  useLayoutEffect(() => {
    const change = lastChangeRef.current;
    lastChangeRef.current = null;
    if (state.activeId === undefined) return;
    // A user switch while the dock is showing: the new panel starts at the
    // strip, which by now is far above the reader's position - bring its
    // start just below the dock instead of leaving them mid-panel.
    if (
      scrollOnChange === "auto" &&
      (change?.source === "pointer" || change?.source === "keyboard") &&
      hostEl?.hasAttribute("data-docked")
    ) {
      const activeId = state.activeId;
      const panel = Array.from(hostEl.children).find(
        (child) => child.localName === "met-tab" && child.id === activeId,
      );
      if (panel) void nextLayout().then(() => scrollIntoViewBelowChrome(panel));
    }
    if (!change?.updateUrl) return;
    const url = `${window.location.pathname}${window.location.search}${fragmentFor(state.activeId)}`;
    if (history === "push") {
      window.history.pushState(null, "", url);
    } else {
      window.history.replaceState(null, "", url);
    }
  }, [state.activeId, history, scrollOnChange, hostEl]);

  // The docked bar (useTabsDock.ts). Hiding it while one of its buttons
  // has focus would drop focus to the page: hand it to the strip's own
  // active tab instead, without scrolling.
  const { allowed: dockAllowedNow } = useTabsDock({
    mode: stickyMode,
    variant,
    hostEl,
    barEl,
    dockEl,
    orientation,
    onDock: () => revealActiveDockTab(dockEl, "instant"),
    onUndock: () => {
      const root = container as ShadowRoot | undefined;
      if (
        !dockEl ||
        !root?.activeElement ||
        !dockEl.contains(root.activeElement)
      ) {
        return;
      }
      const id = stateRef.current.activeId;
      if (id !== undefined) {
        buttonRefs.current.get(id)?.focus({ preventScroll: true });
      }
    },
  });

  // TABS.md §10's URL/deep-link behavior: activates a tab whose id
  // matches the current fragment directly, or reveals (without rewriting
  // the URL) the panel containing a descendant the fragment targets -
  // both on initial load and on every later `hashchange`. Disabled
  // entirely by `syncUrl={false}` (decision 5's "disables the tabs-
  // originated write path and the hashchange listener, but never disables
  // direct `activate()` calls") and until enhancement actually succeeds
  // (nothing to reveal into before then - the fallback stack is already
  // fully visible, and a native browser anchor-scroll already reaches any
  // fragment target for free in that state).
  useTabsUrlSync({
    hostEl,
    enabled: syncUrl && state.enhanced,
    tabIds,
    requestActivate,
    requestReset,
  });

  // `beforematch` (TABS.md §10's `hidden="until-found"` progressive
  // enhancement - see `applyEnhancedTabState`'s own comment) - fires
  // directly on a `<met-tab>` the instant the browser's own in-page Find
  // is about to reveal text inside it. Delegated as one listener on the
  // host rather than per-panel, matching this component's "no per-tab
  // listeners" performance budget; `beforematch` bubbles, so this always
  // sees it regardless of which panel it originated on.
  useLayoutEffect(() => {
    if (!state.enhanced || !hostEl || !supportsBeforeMatch()) return;
    function handleBeforeMatch(event: Event): void {
      const tabEl = event.target;
      if (
        tabEl instanceof HTMLElement &&
        tabEl.parentElement === hostEl &&
        tabEl.id
      ) {
        requestActivate(tabEl.id, "reveal", false, false);
      }
    }
    hostEl.addEventListener("beforematch", handleBeforeMatch);
    return () => hostEl.removeEventListener("beforematch", handleBeforeMatch);
  }, [state.enhanced, hostEl, requestActivate]);

  // Cross-shadow-boundary ARIA relationships (TABS.md §6): a plain
  // `aria-controls`/`aria-labelledby` ID-reference ATTRIBUTE cannot
  // resolve across the shadow boundary between this button (shadow DOM)
  // and its panel (light DOM) - ID lookup for these relationships is
  // scoped per shadow root/document. The modern element-reflection ARIA
  // properties (`ariaControlsElements`/`ariaLabelledByElements`) exist
  // specifically to solve this; feature-detected, since an unsupported
  // browser should still get fully-working core Tabs (TABS.md §15's
  // "unsupported optional web API -> normal core Tabs still work").
  useLayoutEffect(() => {
    if (!state.enhanced) return;
    for (const tab of tabs) {
      const button = buttonRefs.current.get(tab.id);
      if (!button) continue;
      if ("ariaControlsElements" in button) {
        (
          button as unknown as { ariaControlsElements: Element[] }
        ).ariaControlsElements = [tab.element];
      }
      // The reverse direction cannot use reflection: a reference from the
      // light-DOM panel INTO the shadow root is invalid and ignored, which
      // left every panel unnamed. Name it after its tab directly (an
      // authored `aria-label` wins).
      const panel: HTMLElement = tab.element;
      if (
        !panel.hasAttribute("aria-label") ||
        panel.hasAttribute(PANEL_LABEL_ATTR)
      ) {
        panel.setAttribute("aria-label", tab.label.trim());
        panel.setAttribute(PANEL_LABEL_ATTR, "");
      }
    }
  }, [tabs, state.enhanced]);

  // `data-enhanced` - a cheap, useful hook for tests/CSS transition-in
  // effects (see Tabs.stateTransition.ts's own file and this component's
  // own header comment).
  //
  // `data-met-preview` (the server-rendered pre-upgrade strip, see
  // the plugin's tabs.css) is dropped as soon as this instance has decided: once
  // enhanced, or straight away when the tab set is rejected - the stacked
  // fallback then shows at once rather than when the CSS timeout expires.
  // A reader tabbing through the strip's panel links when it is replaced
  // keeps their place: focus moves to the real selected tab instead of
  // falling back to the page.
  useLayoutEffect(() => {
    hostEl?.toggleAttribute("data-enhanced", state.enhanced);
    if (state.enhanced || !validation.valid) {
      const previewFocused = hostEl
        ?.querySelector(":scope > [data-met-tabs-preview]")
        ?.contains(document.activeElement);
      hostEl?.removeAttribute("data-met-preview");
      if (previewFocused && state.enhanced) {
        hostEl?.shadowRoot
          ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
          ?.focus();
      }
    }
  }, [hostEl, state.enhanced, validation.valid]);

  // Keeps the active tab's own button visible in an overflowing strip
  // (TABS.md §7's `scroll-active`). `{ block: "nearest" }` alongside
  // `inline: "nearest"` stops this from also scrolling the surrounding
  // PAGE vertically merely because the tablist is horizontally clipped.
  // Feature-detected - TABS.md §15's "unsupported optional web API ->
  // normal core Tabs still work" (also the reason a plain jsdom unit test
  // environment, which doesn't implement `scrollIntoView` at all, never
  // crashes exercising this). Skips the very first resolution ONLY when
  // the initially-active button is already visible - the common case is
  // the first enabled tab, always at/near the strip's own start by
  // construction, where scrolling would only be an unwanted, surprising
  // initial jump; confirmed empirically that calling `scrollIntoView` this
  // early can nudge `scrollLeft` by a few px before the tablist's own
  // layout (including the container-query density rule) has fully
  // settled. A valid authored `active` can select ANY tab, though, so an
  // overflowing strip initialized with e.g. its last tab active must still
  // scroll it into view on that very first resolution - it may not be
  // anywhere near the start. That one first-resolution scroll uses
  // `scrollButtonIntoScroller` (scoped to the tab strip's own scroller),
  // never `button.scrollIntoView()` - the latter climbs every scrollable
  // ancestor and would keep going past the tab strip to the surrounding
  // PAGE if this `<met-tabs>` instance itself isn't currently in the
  // viewport at load time, hijacking the whole page's scroll position on
  // an ordinary page (confirmed empirically) - a real regression this fix
  // must not introduce. Every SUBSEQUENT activation keeps the pre-existing
  // `scrollIntoView()` behavior unchanged - by then the user is already
  // interacting with this component, so it's reasonably already in view.
  useLayoutEffect(() => {
    if (!scrollActive || !state.enhanced || state.activeId === undefined) {
      return;
    }
    const button = buttonRefs.current.get(state.activeId);
    if (!button) return;
    if (!hasScrolledOnceRef.current) {
      hasScrolledOnceRef.current = true;
      const scroller = scrollerElRef.current;
      // Recomputed from props directly (not the `edgeControlsEnabled`/
      // `isOverflowing` render-time values) - this effect can run before
      // `useTabsOverflow`'s own first measurement has committed, so those
      // would still read their pre-mount defaults here. See
      // `getEdgeInsets`'s own comment for the full reasoning.
      const freshEdgeControlsEnabled =
        chevronsAllowed &&
        (scrollControls === "always" ||
          (scrollControls === "auto" &&
            (scroller
              ? measureTabsOverflow(scroller, orientation).isOverflowing
              : false)));
      const insets = scroller
        ? getEdgeInsets(
            scroller,
            orientation,
            freshEdgeControlsEnabled,
            menuMode,
          )
        : { leading: 0, trailing: 0 };
      if (isButtonVisible(button, scroller, orientation, insets)) return;
      if (scroller && orientation === "horizontal") {
        // Horizontal chevrons float over the strip (no reserved padding -
        // see Tabs.css), so the padding-aware target is reachable as is.
        scrollButtonIntoScroller(button, scroller, orientation, insets);
      } else if (scroller) {
        // A vertical column DOES reserve chevron clearance (Tabs.css
        // `[data-edge-start]`/`[data-edge-end]`), which isn't applied yet
        // on this first commit - so the browser would clamp `scrollTop`
        // short of a target inside it. Apply the same padding inline for
        // this one scroll, and drop it after the next paint, once the CSS
        // rule provides it.
        const startProp = "padding-block-start";
        const endProp = "padding-block-end";
        if (insets.leading) {
          scroller.style.setProperty(startProp, `${insets.leading}px`);
        }
        if (insets.trailing) {
          scroller.style.setProperty(endProp, `${insets.trailing}px`);
        }
        scrollButtonIntoScroller(button, scroller, orientation, insets);
        requestAnimationFrame(() => {
          scroller.style.removeProperty(startProp);
          scroller.style.removeProperty(endProp);
        });
      }
      return;
    }
    // Only the strip itself scrolls - never the page. (A page-level
    // `scrollIntoView` here used to jump the whole page to the tab strip
    // on URL-, API- and citation-driven activations too.)
    const scroller = scrollerElRef.current;
    if (scroller) {
      const insets = getEdgeInsets(
        scroller,
        orientation,
        chevronsAllowed && scrollControls !== "never",
        menuMode,
      );
      if (!isButtonVisible(button, scroller, orientation, insets)) {
        scrollButtonIntoScroller(button, scroller, orientation, insets, true);
      }
    }
  }, [
    scrollActive,
    state.enhanced,
    state.activeId,
    orientation,
    chevronsAllowed,
    menuMode,
    scrollControls,
  ]);

  // The public `activate()` API (TABS.md §12) - attached directly onto
  // the host element instance, not threaded through defineMetElement.ts's
  // generic signature (which has a documented history of TS-inference
  // breakage from added fields - see Figure's own `runtimeDefaults`
  // gotcha). `updateUrl` defaults to this instance's own `syncUrl`
  // setting when the caller doesn't explicitly override it (decision 5) -
  // `requestActivate`'s own default parameter already does exactly that,
  // so passing `options?.updateUrl` through unchanged (including
  // `undefined`) is correct here.
  useLayoutEffect(() => {
    if (!hostEl) return;
    const host = hostEl as unknown as {
      activate?: (
        id: string,
        options?: { focus?: boolean; updateUrl?: boolean },
      ) => void;
    };
    host.activate = (id, options) => {
      requestActivate(id, "api", options?.focus ?? false, options?.updateUrl);
    };
    return () => {
      host.activate = undefined;
    };
  }, [hostEl, requestActivate]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (!validation.valid) return;
      // Modified keys belong to the browser and the operating system
      // (Alt+Left is "Back", Ctrl/Cmd+Home scrolls the page, ...) - never
      // swallow them as tab navigation.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const enabledIds = validation.candidates
        .filter((candidate) => !candidate.disabled)
        .map((candidate) => candidate.id);
      if (enabledIds.length === 0) return;

      // Derived from the REAL DOM focus target first (`event.target` -
      // whichever button the keydown actually bubbled up from), not
      // purely from internal React state - a real user reaches a
      // `tabindex="-1"` button only via clicking it directly (which
      // already routes through `requestActivate`/`setFocusedId`), but
      // focus can also legitimately move via a direct, external
      // `element.focus()` call this component never sees. Falling back
      // to `focusedId`/`state.activeId` only covers the case where
      // `event.target` isn't one of this tablist's own buttons at all
      // (defensive; shouldn't normally happen since this handler is
      // attached to the tablist itself). The `?? ""` tail is unreachable
      // (the `enabledIds.length === 0` guard above already returned) -
      // just satisfying `noUncheckedIndexedAccess`, which can't see that
      // guarantee.
      const targetId = tabIdFromButtonDomId(
        (event.target as HTMLElement).id ?? "",
      );
      const currentFocus =
        targetId ?? effectiveFocusedId ?? enabledIds[0] ?? "";
      const currentIndex = Math.max(0, enabledIds.indexOf(currentFocus));

      if (event.key === "Enter" || event.key === " ") {
        if (activation === "manual" && currentFocus !== state.activeId) {
          event.preventDefault();
          requestActivate(currentFocus, "keyboard", true);
        }
        return;
      }

      // WAI-ARIA Tabs pattern: a VERTICAL tablist moves cross-tab focus
      // with Up/Down, not Left/Right (which stay free for other uses,
      // e.g. adjusting a value inside a panel) - Home/End are unaffected
      // by orientation either way.
      // Left/Right follow the reading direction: in a right-to-left page
      // the "previous" tab is on the right. A vertical tablist keeps
      // Left/Right out of tab navigation - EXCEPT while it is drawn as a
      // horizontal strip (Tabs.css collapses it below a narrow container
      // width), where Up/Down alone would leave the arrows a reader
      // actually sees doing nothing.
      const tablistStyle = getComputedStyle(event.currentTarget as Element);
      const rtl = isRtl(event.currentTarget as Element);
      const inlinePrevious = rtl ? "ArrowRight" : "ArrowLeft";
      const inlineNext = rtl ? "ArrowLeft" : "ArrowRight";
      const drawnHorizontally = tablistStyle.flexDirection.startsWith("row");
      const previousKeys =
        orientation === "vertical"
          ? drawnHorizontally
            ? ["ArrowUp", inlinePrevious]
            : ["ArrowUp"]
          : [inlinePrevious];
      const nextKeys =
        orientation === "vertical"
          ? drawnHorizontally
            ? ["ArrowDown", inlineNext]
            : ["ArrowDown"]
          : [inlineNext];

      let nextIndex: number;
      switch (true) {
        case previousKeys.includes(event.key):
          nextIndex = currentIndex - 1;
          break;
        case nextKeys.includes(event.key):
          nextIndex = currentIndex + 1;
          break;
        case event.key === "Home":
          nextIndex = 0;
          break;
        case event.key === "End":
          nextIndex = enabledIds.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      if (loop) {
        nextIndex = (nextIndex + enabledIds.length) % enabledIds.length;
      } else {
        nextIndex = Math.max(0, Math.min(enabledIds.length - 1, nextIndex));
      }
      // `nextIndex` is always in range at this point (wrapped or clamped
      // above) - the `?? ""` tail is unreachable, same as `currentFocus`
      // above.
      const nextId = enabledIds[nextIndex] ?? "";
      if (activation === "auto") {
        requestActivate(nextId, "keyboard", true);
      } else {
        setFocusedId(nextId);
        buttonRefs.current.get(nextId)?.focus();
      }
    },
    [
      validation,
      effectiveFocusedId,
      state.activeId,
      activation,
      loop,
      orientation,
      requestActivate,
    ],
  );

  // Right-to-left, as `data-rtl` on the wrapper for Tabs.css. Not the
  // `:dir(rtl)` pseudo-class: the build lowers it for older browsers to a
  // list of `:lang(he)`/`:lang(ar)`/... selectors, which match a language,
  // never a `dir="rtl"` attribute - so every `:dir(rtl)` rule (the edge
  // chevrons' direction, their mask, the slide transition) was dead in the
  // shipped CSS. Read from the element's own computed direction, after
  // every render (cheap: one computed-style read, and renders are rare).
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  usePanelHeightMorph(wrapperRef, state.activeId, transition !== "none");
  const [rtl, setRtl] = useState(false);
  useLayoutEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const next = isRtl(el);
    if (next !== rtl) setRtl(next);
  });

  if (!state.enhanced || !validation.valid) {
    // A bare slot, no tablist chrome - NOT `null`. `defineMetElement.ts`
    // attaches this host's shadow root unconditionally, in its
    // constructor, independent of whatever this component ever renders;
    // once that shadow root exists, this host's light-DOM `<met-tab>`
    // children are excluded from the rendered/flattened tree entirely
    // UNLESS a `<slot>` projects them (see the enhanced-render branch
    // below for the full reasoning - the identical rule applies here).
    // Returning `null` here would therefore permanently hide the
    // server-rendered stacked fallback the instant `<met-tabs>` upgrades
    // - exactly backwards from TABS.md §4/§15's "fail open to the
    // stacked fallback," confirmed empirically as a real regression
    // during this component's own development (see Tabs.element.test.ts's
    // "does not enhance... with only one tab" case, which specifically
    // asserts the panel stays visible in this branch).
    return <slot />;
  }

  const edgeControlsEnabled =
    chevronsAllowed &&
    (scrollControls === "always" ||
      (scrollControls === "auto" && isOverflowing));
  // Directional availability gates RENDERING itself, not a `disabled`
  // attribute on an always-present control - a visible-but-disabled edge
  // button read as a tall, permanently-present bar even with nothing left
  // to scroll toward, the opposite of the "small, contextual chevron"
  // treatment this component targets (TABS.md §8/§18). This applies even
  // under `scroll-controls="always"`: that prop still means "show the
  // explicit affordance whenever this direction is genuinely scrollable,"
  // never "show a useless control pointing nowhere."
  const showStartControl = edgeControlsEnabled && canScrollStart;
  const showEndControl = edgeControlsEnabled && canScrollEnd;

  // Only set when `transitionDuration` was genuinely authored/configured
  // (not merely defaulted) - an inline style on this shadow-internal
  // element beats ANY possible author override (an outside stylesheet
  // can't even target `.met-tabs__wrapper` directly), so applying it
  // unconditionally would make `--met-tabs-transition-duration` completely
  // non-overridable via CSS. `:host`'s own bare `200ms` fallback (Tabs.css)
  // covers the unset case.
  const wrapperStyle =
    transitionDuration !== undefined
      ? ({
          "--met-tabs-transition-duration": `${transitionDuration}ms`,
        } as React.CSSProperties)
      : undefined;

  // The tab strip: edge scroll controls around the scrollable tablist. The
  // controls are for the pointer: out of the Tab order, because the arrow
  // keys already reach every tab (and scroll it into view), and because a
  // control unmounts at the end of the strip, which would drop the
  // keyboard focus resting on it.
  const strip = (
    <>
      {showStartControl && (
        <button
          type="button"
          part="scroll-start"
          tabIndex={-1}
          className="met-tabs__edge met-tabs__edge--start"
          aria-label={
            orientation === "vertical"
              ? "Scroll tabs up"
              : "Scroll tabs backward"
          }
          onClick={() => scrollByDirection("start")}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
      )}
      <div
        ref={(node) => {
          scrollerRef(node);
          scrollerElRef.current = node;
        }}
        part="scroller"
        className="met-tabs__scroller"
        data-overflow={overflow === "wrap" ? "wrap" : "scroll"}
        data-menu={menuMode && isOverflowing ? "" : undefined}
        // Reserves clearance so a floating chevron never sits on top of
        // the first/last tab's own label - and reserves nothing at all
        // when there's no possibility of either control showing at all
        // (`scroll-controls="never"`, a non-overflowing strip), keeping
        // the strip visually compact rather than permanently padded for a
        // control that can never show. See Tabs.css's own
        // `--met-tabs-edge-size`-driven rule for the other half of this.
        //
        // The two sides are deliberately NOT symmetric here, for a real,
        // confirmed reason: `data-edge-end` tracks `showEndControl`
        // (`canScrollEnd`) directly - reactive, toggling off once
        // genuinely scrolled to the end - because REMOVING trailing
        // padding only shrinks this scroller's own `scrollWidth` ceiling,
        // which the browser's own `scrollLeft` clamping already handles
        // safely with no visible artifact. `data-edge-start` tracks
        // `edgeControlsEnabled` alone instead (present whenever the strip
        // CAN ever show a start control, not only once `canScrollStart`
        // is momentarily true) - toggling `padding-inline-start` reactively
        // the same way `data-edge-end` does was tried and is a genuine
        // bug, not just an imperfection: adding/removing space BEFORE the
        // scroll origin changes what a fixed `scrollLeft` value visually
        // means, so the instant a user scrolls even slightly away from
        // the very start (`canScrollStart` flipping true) the leading
        // clearance would appear and every already-scrolled tab would
        // visibly JUMP sideways by that same amount - confirmed directly
        // (an authored `active` tab landed initially correct, then jumped
        // to poke out from under the end control on the very next frame,
        // traced to exactly this). A small constant leading gap present
        // from the first overflowing render, before any control has even
        // appeared yet, is a minor, largely imperceptible compactness
        // trade-off against that real, user-visible jump bug - the
        // chevron's own RENDERING still stays correctly gated on
        // `showStartControl` above either way, so nothing is ever visibly
        // pointing nowhere.
        //
        // (Horizontal strips - and a vertical column collapsed into one -
        // no longer turn these into padding at all: the chevrons float
        // over the strip's ends, see Tabs.css. Only the uncollapsed
        // vertical column still reserves this clearance.)
        data-edge-start={edgeControlsEnabled ? "" : undefined}
        data-edge-end={showEndControl ? "" : undefined}
      >
        <div
          ref={mergedTablistRef}
          role="tablist"
          part="tablist"
          className="met-tabs__tablist"
          aria-label={label?.trim() || defaultTabsLabel(hostEl)}
          aria-orientation={orientation === "vertical" ? "vertical" : undefined}
          data-variant={variant}
          data-fit={fit}
          data-density={density}
          data-align={align}
          data-size={size}
          data-divider={divider ? undefined : "false"}
          data-accent={accentColor ? "" : undefined}
          style={
            accentColor
              ? ({ "--met-tabs-accent": accentColor } as React.CSSProperties)
              : undefined
          }
          onKeyDown={handleKeyDown}
        >
          {tabs.map((tab) => {
            const isActive = tab.id === state.activeId;
            const isFocusTarget = effectiveFocusedId === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (el) buttonRefs.current.set(tab.id, el);
                  else buttonRefs.current.delete(tab.id);
                }}
                id={buttonDomId(tab.id)}
                type="button"
                role="tab"
                part={isActive ? "tab active-tab" : "tab"}
                className="met-tabs__tab"
                aria-selected={isActive}
                disabled={tab.disabled}
                tabIndex={isFocusTarget ? 0 : -1}
                title={tab.hint || undefined}
                aria-description={tab.hint || undefined}
                aria-label={tabAccessibleName(
                  tab.label.trim(),
                  tab.shortLabel,
                  tab.badge,
                )}
                onClick={() => requestActivate(tab.id, "pointer", false)}
              >
                {tab.icon && <TabIcon name={tab.icon} />}
                <span className="met-tabs__tab-label">
                  <TabLabelText
                    label={tab.label.trim()}
                    shortLabel={tab.shortLabel}
                  />
                </span>
                {tab.badge && (
                  // Part of the button's accessible name ("Results 3") - the
                  // label's inline-block boundary already separates the two.
                  <span className="met-tabs__tab-badge" part="tab-badge">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
          {/* The sliding indicator (useSlidingIndicator): drawn by the
              variants that move one highlight between tabs. */}
          <span className="met-tabs__indicator" aria-hidden="true" />
          {variant === "ghost" && (
            <span className="met-tabs__hover" aria-hidden="true" />
          )}
        </div>
      </div>
      {menuMode && isOverflowing && (
        <TabsMoreMenu
          tabs={tabs}
          activeId={state.activeId}
          onSelect={(id) => requestActivate(id, "pointer", true)}
        />
      )}
      {showEndControl && (
        <button
          type="button"
          part="scroll-end"
          tabIndex={-1}
          className="met-tabs__edge met-tabs__edge--end"
          aria-label={
            orientation === "vertical"
              ? "Scroll tabs down"
              : "Scroll tabs forward"
          }
          onClick={() => scrollByDirection("end")}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      )}
    </>
  );

  return (
    <div
      ref={wrapperRef}
      className="met-tabs__wrapper"
      data-transition={transition}
      data-direction={direction}
      data-orientation={orientation}
      data-sticky={dockAllowedNow ? stickyMode : undefined}
      data-rtl={rtl ? "" : undefined}
      style={wrapperStyle}
    >
      {/*
        The docked bar (TabsDock) hangs off a zero-height sticky anchor at
        the top of the wrapper, so it follows the viewport for exactly as
        long as the tab set is on screen and takes no space of its own.
        The edge controls and the scroller sit in one `.met-tabs__bar`, the
        positioned box the absolutely placed chevrons anchor to.
      */}
      {stickyMode !== "none" && (
        <div className="met-tabs__dock-anchor">
          <TabsDock
            ref={setDockEl}
            tabs={tabs}
            activeId={state.activeId}
            label={label?.trim() || defaultTabsLabel(hostEl)}
            variant={stickyVariant}
            indicator={
              stickyVariant === "floating" ||
              (stickyVariant === "inherit" && FILLED_VARIANTS.has(variant))
                ? "pill"
                : "line"
            }
            style={
              accentColor
                ? ({ "--met-tabs-accent": accentColor } as React.CSSProperties)
                : undefined
            }
            onSelect={(id) => requestActivate(id, "pointer", false)}
          />
        </div>
      )}
      <div ref={setBarEl} className="met-tabs__bar">
        {strip}
      </div>
      {/*
        A plain, unnamed default slot - required for this host's light-DOM
        `<met-tab>` children to be part of the rendered/flattened tree AT
        ALL. This is a fundamental Shadow DOM composition rule, completely
        independent of styling: an element with an attached shadow root
        whose shadow tree has no `<slot>` simply does not display its own
        light-DOM children, however that CSS turns out (confirmed
        empirically - omitting this slot left every `<met-tab>` with a
        zero-size box and `offsetParent: null` despite `hidden` correctly
        being `false`). Deliberately bare, with no `::slotted()` styling
        from in here at all - see this file's own header comment: nothing
        about panel content needs Shadow-DOM-crossing style scoping, it
        only needs to exist in the render tree, which a plain `<slot>`
        alone already guarantees.
      */}
      <slot />
    </div>
  );
}
