import { cardContract } from "../../contracts/card.contract";
import { cardGridContract } from "../../contracts/card-grid.contract";
import type { PropContractEntry } from "../../contracts/componentContract";
import {
  autoInjectableDefaultKeys,
  inheritablePropKeys,
} from "../../contracts/componentContract";
import {
  coerceAssignedValue,
  parseAttributeValue,
  stringifyPropValue,
} from "../../custom-elements/propCoercion";
import { resolveAutoInjectableDefaults } from "../../custom-elements/runtimeDefaultInjection";
import { upgradeProperty } from "../../custom-elements/upgradeProperty";
import {
  CARD_GRID_ORDER_CHANGE_EVENT,
  CARD_STRUCTURE_CHANGE_EVENT,
  type CardGridOrderChangeDetail,
  type CardStructureChangeDetail,
} from "../../shared/cardGridEvents";
import { subscribeRuntimeConfig } from "../../shared/runtimeConfigStore";
import type { CardGridProps } from "./CardGrid";
import {
  type InheritableCardDefaults,
  parseCardDefaults,
} from "./cardDefaults.schema";
import { type SortableCard, sortCards } from "./sortCards";

const propEntries = Object.entries(cardGridContract.props) as [
  string,
  PropContractEntry,
][];
const propToAttr = new Map(
  propEntries.map(([k, e]) => [k, e.attribute as string]),
);
const attrToProp = new Map(
  propEntries.map(([k, e]) => [e.attribute as string, k]),
);
const observedAttributes = [...attrToProp.keys()];
const CARD_GRID_AUTO_INJECT_KEYS = autoInjectableDefaultKeys(cardGridContract);

// Every Card attribute `cardDefaults` can inject (see
// `cardDefaults.schema.ts`'s own `INHERITABLE_KEYS`) - watched on each
// direct card so removing an author-set override (e.g. `variant="inset"`)
// re-triggers `#applyCardDefaults()` immediately, the same way setting one
// already does via the ordinary attribute-mutation path. Without this, a
// removed override left the card on its own runtime/built-in default,
// silently ignoring an still-active `cardDefaults` value for that key
// until some UNRELATED grid mutation happened to call `#sync()` again.
const CARD_INHERITABLE_ATTRS = inheritablePropKeys(cardContract)
  .map(
    (key) =>
      (
        cardContract.props[key as keyof typeof cardContract.props] as
          | PropContractEntry
          | undefined
      )?.attribute,
  )
  .filter((attr): attr is string => typeof attr === "string");

function isCardElement(node: Element): node is HTMLElement {
  return node.tagName.toLowerCase() === cardContract.tag;
}

function isCardSectionElement(node: Element): boolean {
  return node.tagName.toLowerCase() === "met-card-section";
}

/** Sets (or, for `null`, removes) an inline custom property only when it changes. */
function setStyleProperty(
  el: HTMLElement,
  name: string,
  value: string | null,
): void {
  if (value === null) {
    if (el.style.getPropertyValue(name) !== "") el.style.removeProperty(name);
  } else if (el.style.getPropertyValue(name) !== value) {
    el.style.setProperty(name, value);
  }
}

/**
 * Indices into `seq` of one longest strictly increasing subsequence
 * (patience sorting, O(n log n)) - the cards that can stay where they are
 * while every other card moves around them.
 */
function longestIncreasingRun(seq: readonly number[]): Set<number> {
  const tails: number[] = []; // index into seq of the smallest tail per length
  const prev = new Array<number>(seq.length).fill(-1);
  for (let i = 0; i < seq.length; i++) {
    const value = seq[i] as number;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((seq[tails[mid] as number] as number) < value) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1] as number;
    tails[lo] = i;
  }
  const run = new Set<number>();
  for (let i = tails[tails.length - 1] ?? -1; i !== -1; i = prev[i] as number) {
    run.add(i);
  }
  return run;
}

/**
 * `<met-card-grid>` - a bespoke light custom element (see
 * `card-grid.contract.ts`'s own comment for why: it must stay light-DOM
 * for subgrid to work, and needs `connectedCallback`/`MutationObserver`
 * logic - sorting, `cardDefaults` injection, structural aggregation -
 * neither `defineMetElement` nor `defineMetLightElement` provides).
 *
 * Owns three responsibilities entirely in plain DOM/JS, never React:
 * 1. Physically sorting direct `<met-card>` children (see `sortCards.ts`
 *    and this file's own `#sync`/`#applySort`).
 * 2. Aggregating `maxSectionCount`/media-track presence across every
 *    direct card and broadcasting it (`CARD_GRID_ORDER_CHANGE_EVENT`).
 * 3. Injecting `cardDefaults` onto children with FigureGrid-quality
 *    ownership tracking (`#injectedByCard`).
 */
class MetCardGridElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return observedAttributes;
  }

  #props: Record<string, unknown> = {};
  #connected = false;
  // Mirrors defineMetElement.ts's own `#hasRenderedOnce` - only this
  // instance's very first connect ever defers on a page-wide runtime-
  // config fetch already under way (see connectedCallback's own
  // comment); a later reconnect never re-defers.
  #hasSyncedOnce = false;
  #childObserver: MutationObserver | null = null;
  // One observer each for every card's sort key and structure, so a batch
  // of changes across many cards costs one callback, not one per card.
  // Cards are only (re)observed when the set of cards or the observed
  // attribute actually changes.
  #sortKeyObserver: MutationObserver | null = null;
  #sortKeyAttr: string | null = null;
  #sortKeyCards = new Set<HTMLElement>();
  #structureObserver: MutationObserver | null = null;
  #structureCards = new Set<HTMLElement>();
  #unsubscribeRuntimeConfig: (() => void) | null = null;

  // Sorting/authored-order bookkeeping.
  #originalIndex = new WeakMap<HTMLElement, number>();
  #nextOriginalIndex = 0;

  // cardDefaults ownership bookkeeping - mirrors useFigureChildren.ts's
  // own `injectedByElement` pattern exactly (see that file's comment):
  // a Map (not a Set) per card so a later pass can tell "we set this,
  // and nothing has overridden it since" apart from "someone else
  // claimed this after we set it".
  #injectedByCard = new WeakMap<HTMLElement, Map<string, unknown>>();
  // WeakMap keys aren't enumerable, so a parallel Set tracks which cards
  // currently carry injected defaults - needed to revert a card's
  // grid-owned values when it stops being a direct child (removed or
  // reparented elsewhere), mirroring useFigureChildren.ts's own
  // revert-on-removal behavior.
  #cardsWithInjectedDefaults = new Set<HTMLElement>();

  // Structural aggregation state.
  #maxSectionCount = 0;
  #hasMediaAggregate = false;
  // What the last order-change broadcast carried - an identical one is
  // skipped (each broadcast re-renders every card). Cards that bind later
  // read getStructuralAggregate() themselves, so none depends on a resend.
  #lastBroadcast: {
    rowSpan: number;
    hasMedia: boolean;
    order: HTMLElement[];
  } | null = null;

  constructor() {
    super();
    for (const [attrName, propName] of attrToProp) {
      if (this.hasAttribute(attrName)) {
        const entry = cardGridContract.props[
          propName as keyof CardGridProps
        ] as unknown as PropContractEntry;
        this.#props[propName] = parseAttributeValue(
          entry.kind,
          this.getAttribute(attrName),
        );
      }
    }

    for (const [propName, entry] of propEntries) {
      const attrName = propToAttr.get(propName);
      const preUpgradeValue = upgradeProperty(this, propName);
      Object.defineProperty(this, propName, {
        enumerable: true,
        configurable: true,
        get: (): unknown => this.#props[propName],
        set: (assigned: unknown): void => {
          const value = coerceAssignedValue(entry.kind, assigned);
          this.#props[propName] = value;
          if (attrName && entry.kind !== "json") {
            const stringified = stringifyPropValue(entry.kind, value);
            if (this.getAttribute(attrName) !== stringified) {
              if (stringified === null) this.removeAttribute(attrName);
              else this.setAttribute(attrName, stringified);
            }
          }
          if (this.#connected) this.#onPropsChanged(propName);
        },
      });
      if (preUpgradeValue !== undefined) {
        (this as unknown as Record<string, unknown>)[propName] =
          preUpgradeValue;
      }
    }
  }

  connectedCallback(): void {
    this.#connected = true;
    this.#childObserver = new MutationObserver(() => this.#sync());
    this.#childObserver.observe(this, { childList: true });
    this.addEventListener(
      CARD_STRUCTURE_CHANGE_EVENT,
      this.#onCardStructureChange,
    );
    this.#unsubscribeRuntimeConfig = subscribeRuntimeConfig(() => {
      this.#applyLayoutStyle();
      // A runtime-config change can change the resolved `mediaTrack`
      // default (see #recomputeStructure), which is a structural
      // aggregate, not just layout CSS - it must be recomputed too.
      this.#recomputeStructure();
    });

    // Defers only this instance's very first sync, and only when a
    // page-wide runtime-config fetch is genuinely already under way -
    // see defineMetElement.ts's own `__MET_COMPONENTS_CONFIG_READY__`
    // comment for the full mechanism this mirrors. Without this, a
    // configured `columns`/gap/`minCardWidth`/`mediaTrack="always"`
    // paints with CardGrid's own built-in defaults first, then visibly
    // reflows once the fetch resolves and the runtime-config
    // subscription above fires - exactly the flash every other
    // `defineMetElement`-based component already avoids.
    // `loadRuntimeConfig` always settles (fails open on any error), so
    // this never hangs indefinitely under normal network conditions.
    const pendingConfig = this.#hasSyncedOnce
      ? undefined
      : window.__MET_COMPONENTS_CONFIG_READY__;
    if (pendingConfig) {
      const onSettled = () => {
        if (!this.#connected) return;
        this.#hasSyncedOnce = true;
        this.#applyLayoutStyle();
        this.#sync();
      };
      pendingConfig.then(onSettled, onSettled);
      return;
    }
    this.#hasSyncedOnce = true;
    this.#applyLayoutStyle();
    this.#sync();
  }

  disconnectedCallback(): void {
    this.#connected = false;
    // Revert any values this (now-disconnecting) grid still owns on its
    // cards BEFORE anything else - once this method returns, this grid's
    // own observers are all torn down, so `#applyCardDefaults()` never
    // runs for it again. A card later extracted from a disconnected
    // grid (e.g. `grid.remove()`, then the card is moved elsewhere on
    // its own) would otherwise keep a stale grid-injected attribute
    // (say `variant="inset"`) looking exactly like something the AUTHOR
    // set - `card.hasAttribute(attrName)` would then be true, and any
    // grid that later adopts it would wrongly treat that stale value as
    // authored and never override it again.
    for (const card of [...this.#cardsWithInjectedDefaults]) {
      this.#revertInjectedDefaults(card);
    }
    this.#childObserver?.disconnect();
    this.#childObserver = null;
    this.#sortKeyObserver?.disconnect();
    this.#sortKeyObserver = null;
    this.#sortKeyAttr = null;
    this.#sortKeyCards.clear();
    this.#structureObserver?.disconnect();
    this.#structureObserver = null;
    this.#structureCards.clear();
    this.#lastBroadcast = null;
    this.removeEventListener(
      CARD_STRUCTURE_CHANGE_EVENT,
      this.#onCardStructureChange,
    );
    this.#unsubscribeRuntimeConfig?.();
    this.#unsubscribeRuntimeConfig = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null,
  ): void {
    const propName = attrToProp.get(name);
    if (!propName) return;
    const entry = cardGridContract.props[
      propName as keyof CardGridProps
    ] as unknown as PropContractEntry;
    this.#props[propName] = parseAttributeValue(entry.kind, newValue);
    if (this.#connected) this.#onPropsChanged(propName);
  }

  #onPropsChanged(propName: string): void {
    if (
      propName === "sort" ||
      propName === "sortBy" ||
      propName === "sortType"
    ) {
      this.#sync();
    } else if (propName === "cardDefaults") {
      this.#applyCardDefaults();
    } else if (propName === "mediaTrack") {
      // Changing media-track mode changes the grid-wide aggregate
      // (hasMedia/rowSpan) itself, not just the layout CSS vars -
      // #applyLayoutStyle() alone would leave every card's own broadcast
      // state stale until an unrelated child mutation happened to
      // trigger a recompute.
      this.#recomputeStructure();
    } else {
      this.#applyLayoutStyle();
    }
  }

  #onCardStructureChange = (): void => {
    this.#recomputeStructure();
  };

  #resolvedProps(): Record<string, unknown> {
    return resolveAutoInjectableDefaults(
      "card-grid",
      CARD_GRID_AUTO_INJECT_KEYS,
      this.#props,
    );
  }

  /** Sets the private "-attr" inline custom properties `inc/card-grid.css` reads (see that file's own comment on the public/private var split). */
  #applyLayoutStyle(): void {
    const resolved = this.#resolvedProps();
    const setNumber = (name: string, value: unknown, unit: "" | "px") => {
      setStyleProperty(
        this,
        name,
        typeof value === "number" && Number.isFinite(value)
          ? `${value}${unit}`
          : null,
      );
    };
    setNumber("--met-card-grid-columns-attr", resolved.columns, "");
    setNumber("--met-card-grid-min-width-attr", resolved.minCardWidth, "px");
    const columnGap = resolved.columnGap ?? resolved.gap;
    const rowGap = resolved.rowGap ?? resolved.gap;
    setNumber("--met-card-grid-column-gap-attr", columnGap, "px");
    setNumber("--met-card-grid-row-gap-attr", rowGap, "px");
    // A literal `auto-fit`/`auto-fill` token, substituted directly into
    // `inc/card-grid.css`'s own `repeat(var(--met-card-grid-fill-mode-attr,
    // auto-fit), ...)` - valid CSS: a custom property's value is plain
    // token substitution, so this works exactly like the numeric `-attr`
    // properties above despite not being a length/number itself.
    // `resolved.fillWidth === false` is the only case that switches away
    // from the default (`auto-fit`, this contract's own declared
    // default) - anything else (`true`, or unresolved/undefined) keeps
    // today's existing behavior unchanged.
    setStyleProperty(
      this,
      "--met-card-grid-fill-mode-attr",
      resolved.fillWidth === false ? "auto-fill" : "auto-fit",
    );
  }

  #directCards(): HTMLElement[] {
    return Array.from(this.children).filter(isCardElement);
  }

  #sync(): void {
    const cards = this.#directCards();
    const sort = (this.#props.sort as string | undefined) ?? "none";
    const sortBy = this.#props.sortBy as string | undefined;
    if (sort === "none" || !sortBy) {
      // While unsorted, the CURRENT light-DOM order IS "authored order"
      // by definition - re-deriving the whole ledger from it on every
      // sync (not just assigning brand-new cards the next free index)
      // is what makes inserting/reordering children directly (without
      // going through this element's own sort engine) take effect
      // immediately, rather than being silently undone on the very next
      // sync by `#applySortOrRestore` re-sorting back to a stale ledger.
      cards.forEach((card, index) => {
        this.#originalIndex.set(card, index);
      });
      this.#nextOriginalIndex = cards.length;
    } else {
      // An active sort has already physically scrambled DOM order away
      // from "authored" - only a genuinely NEW card (never seen before)
      // gets a fresh index here, appended logically last; every
      // previously-known card's own authored-order position is left
      // untouched so switching back to sort="none" later still restores
      // it correctly.
      for (const card of cards) {
        if (!this.#originalIndex.has(card)) {
          this.#originalIndex.set(card, this.#nextOriginalIndex++);
        }
      }
    }
    this.#refreshSortKeyObserver(cards);
    this.#refreshStructureObserver(cards);
    this.#applyCardDefaults();
    // One broadcast per sync, after any reorder, carrying both the new
    // aggregate and the new order.
    this.#updateAggregate();
    this.#applySortOrRestore(cards);
  }

  /**
   * Watches each card's `data-<sortBy>` key while a sort is active. A key
   * change can only change the order, so it re-sorts without a full sync.
   */
  #refreshSortKeyObserver(cards: HTMLElement[]): void {
    const sort = (this.#props.sort as string | undefined) ?? "none";
    const sortBy = this.#props.sortBy as string | undefined;
    const attrName = sort !== "none" && sortBy ? `data-${sortBy}` : null;
    const current = new Set(cards);
    const lostCard = [...this.#sortKeyCards].some((c) => !current.has(c));
    if (attrName !== this.#sortKeyAttr || lostCard) {
      // A MutationObserver cannot unobserve one target. Pending records are
      // safe to drop: the caller re-sorts right after this.
      this.#sortKeyObserver?.disconnect();
      this.#sortKeyCards.clear();
      this.#sortKeyAttr = attrName;
    }
    if (!attrName) return;
    this.#sortKeyObserver ??= new MutationObserver(() =>
      this.#applySortOrRestore(this.#directCards()),
    );
    for (const card of cards) {
      if (this.#sortKeyCards.has(card)) continue;
      this.#sortKeyObserver.observe(card, {
        attributes: true,
        attributeFilter: [attrName],
      });
      this.#sortKeyCards.add(card);
    }
  }

  #refreshStructureObserver(cards: HTMLElement[]): void {
    const current = new Set(cards);
    if ([...this.#structureCards].some((c) => !current.has(c))) {
      // Dropped records are covered: the caller re-applies defaults and
      // recomputes the aggregate right after this.
      this.#structureObserver?.disconnect();
      this.#structureCards.clear();
    }
    this.#structureObserver ??= new MutationObserver((records) => {
      let structural = false;
      let defaultsAffected = false;
      for (const record of records) {
        if (record.type === "childList" || record.attributeName === "image") {
          structural = true;
        } else {
          defaultsAffected = true;
        }
      }
      if (structural) this.#recomputeStructure();
      if (defaultsAffected) this.#applyCardDefaults();
    });
    for (const card of cards) {
      if (this.#structureCards.has(card)) continue;
      this.#structureObserver.observe(card, {
        childList: true,
        attributes: true,
        attributeFilter: ["image", ...CARD_INHERITABLE_ATTRS],
      });
      this.#structureCards.add(card);
    }
  }

  /**
   * Reverts a single card's still-grid-owned injected values back to
   * unset (only the ones nothing else has since claimed - see
   * `#applyCardDefaults()`'s own "stillOurs" reasoning) and stops
   * tracking it. Shared by that method's own removed-card cleanup loop
   * and `disconnectedCallback()` - see that method's own comment for why
   * a disconnecting grid must do this too, not just a card leaving one
   * that's still connected.
   */
  #revertInjectedDefaults(card: HTMLElement): void {
    const injected = this.#injectedByCard.get(card);
    if (injected) {
      const cardAsProps = card as unknown as Record<string, unknown>;
      for (const [key, lastValue] of injected) {
        if (cardAsProps[key] === lastValue) cardAsProps[key] = undefined;
      }
    }
    this.#injectedByCard.delete(card);
    this.#cardsWithInjectedDefaults.delete(card);
  }

  /**
   * `cardDefaults` ownership-tracked injection - the same technique
   * `useFigureChildren.ts`'s `applyFigureDefaultsTo` uses (see that
   * file's own extensive comment for the full reasoning): a value is
   * only ever injected when nothing more specific has already claimed
   * that prop (no authored HTML attribute, no JS property value that
   * isn't something this element itself injected on a previous pass), a
   * key no longer present in `cardDefaults` is reverted back to unset
   * unless something else has since claimed it, and a card's own
   * explicit value always wins and is never clobbered.
   */
  #applyCardDefaults(): void {
    const defaults: InheritableCardDefaults = parseCardDefaults(
      this.#props.cardDefaults,
    );
    const currentCards = new Set(this.#directCards());
    for (const card of this.#cardsWithInjectedDefaults) {
      if (currentCards.has(card)) continue;
      this.#revertInjectedDefaults(card);
    }
    for (const card of currentCards) {
      const cardAsProps = card as unknown as Record<string, unknown>;
      const injected =
        this.#injectedByCard.get(card) ?? new Map<string, unknown>();

      for (const [key, value] of Object.entries(defaults)) {
        const entry = cardContract.props[
          key as keyof typeof cardContract.props
        ] as PropContractEntry | undefined;
        const attrName = entry?.attribute;
        const currentValue = cardAsProps[key];
        const stillOurs =
          injected.has(key) && currentValue === injected.get(key);
        if (
          typeof attrName === "string" &&
          card.hasAttribute(attrName) &&
          !stillOurs
        ) {
          injected.delete(key);
          continue;
        }
        if (currentValue !== undefined && !stillOurs) {
          injected.delete(key);
          continue;
        }
        if (currentValue !== value) cardAsProps[key] = value;
        injected.set(key, value);
      }

      for (const [key, lastValue] of injected) {
        if (key in defaults) continue;
        if (cardAsProps[key] === lastValue) cardAsProps[key] = undefined;
        injected.delete(key);
      }

      if (injected.size > 0) {
        this.#injectedByCard.set(card, injected);
        this.#cardsWithInjectedDefaults.add(card);
      } else {
        this.#injectedByCard.delete(card);
        this.#cardsWithInjectedDefaults.delete(card);
      }
    }
  }

  #applySortOrRestore(cards: HTMLElement[]): void {
    const sort = (this.#props.sort as string | undefined) ?? "none";
    const sortBy = this.#props.sortBy as string | undefined;
    const sortType = (this.#props.sortType as string | undefined) ?? "text";

    let targetOrder: HTMLElement[];
    if (sort === "none" || !sortBy) {
      targetOrder = [...cards].sort(
        (a, b) =>
          (this.#originalIndex.get(a) ?? 0) - (this.#originalIndex.get(b) ?? 0),
      );
    } else {
      const byOriginalOrder = [...cards].sort(
        (a, b) =>
          (this.#originalIndex.get(a) ?? 0) - (this.#originalIndex.get(b) ?? 0),
      );
      const sortable: SortableCard<HTMLElement>[] = byOriginalOrder.map(
        (el) => ({
          element: el,
          originalIndex: this.#originalIndex.get(el) ?? 0,
        }),
      );
      const sorted = sortCards(
        sortable,
        (el) => (name: string) => el.getAttribute(name),
        sortBy,
        sortType as "text" | "number" | "date",
        sort === "desc" ? "desc" : "asc",
      );
      targetOrder = sorted.map((s) => s.element);
    }

    this.#reorderTo(targetOrder);
    this.#broadcastOrderChange(targetOrder);
  }

  /**
   * Physically reorders direct light-DOM children to match `targetOrder`
   * - never CSS `order` - so rendered/keyboard/accessibility order always
   * agree. Move-safe: prefers `Element.prototype.moveBefore` (a real,
   * state-preserving reparent - see `defineMetElement.ts`'s own
   * `connectedMoveCallback`) where the platform supports it; falls back
   * to plain `insertBefore`, which `defineMetElement.ts`'s deferred-
   * disconnect mechanism makes safe for an already-upgraded `<met-card>`
   * even without `moveBefore`. The child-list observer is disconnected
   * around the move and reconnected with one catch-up pass afterward, so
   * this element's own reordering never re-triggers `#sync()` itself.
   */
  #reorderTo(targetOrder: HTMLElement[]): void {
    const current = this.#directCards();
    const alreadyInOrder = current.every((el, i) => el === targetOrder[i]);
    if (alreadyInOrder) return;

    // Only cards outside the longest run already in target order move, so
    // a single changed sort key costs one move rather than one per card.
    const targetIndex = new Map(targetOrder.map((card, i) => [card, i]));
    const stay = new Set<HTMLElement>();
    const positions = current.map((card) => targetIndex.get(card) ?? -1);
    for (const i of longestIncreasingRun(positions)) {
      stay.add(current[i] as HTMLElement);
    }

    const moveBefore = (
      this as unknown as {
        moveBefore?: (node: Node, ref: Node | null) => void;
      }
    ).moveBefore?.bind(this);

    // `moveBefore()` is a real, state-preserving reparent (per spec) and
    // never disturbs native DOM focus - only the `insertBefore()` fallback
    // does (a remove+reinsert, which clears focus even though
    // defineMetElement.ts's deferred-disconnect mechanism keeps the
    // React tree itself intact). Captured before the move - walking down
    // through however many nested shadow roots to the actual focused
    // descendant, since a top-level `document.activeElement` alone would
    // only ever report the outermost focused HOST, never the `<a>`
    // inside its shadow root that a Tab press actually landed on.
    let focusedElement: Element | null = null;
    if (!moveBefore) {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
      }
      if (active && this.contains(active)) focusedElement = active;
    }

    this.#childObserver?.disconnect();
    try {
      // Walking backwards, each moved card goes right before its target
      // successor, which is already in its final place.
      let next: HTMLElement | null = null;
      for (let i = targetOrder.length - 1; i >= 0; i--) {
        const card = targetOrder[i] as HTMLElement;
        if (!stay.has(card)) {
          if (moveBefore) moveBefore(card, next);
          else this.insertBefore(card, next);
        }
        next = card;
      }
    } finally {
      this.#childObserver?.observe(this, { childList: true });
    }

    if (focusedElement instanceof HTMLElement && focusedElement.isConnected) {
      focusedElement.focus({ preventScroll: true });
    }
  }

  #broadcastOrderChange(order: HTMLElement[]): void {
    order.forEach((card, index) => {
      // Inspection aid only - each Card derives its stagger delay from its
      // live index when the event below arrives.
      setStyleProperty(card, "--met-card-stagger-index", String(index));
    });
    const rowSpan =
      1 + this.#maxSectionCount + (this.#hasMediaAggregate ? 1 : 0);
    const hasMedia = this.#hasMediaAggregate;
    const last = this.#lastBroadcast;
    if (
      last &&
      last.rowSpan === rowSpan &&
      last.hasMedia === hasMedia &&
      last.order.length === order.length &&
      last.order.every((card, i) => card === order[i])
    ) {
      return;
    }
    this.#lastBroadcast = { rowSpan, hasMedia, order: [...order] };
    this.dispatchEvent(
      new CustomEvent<CardGridOrderChangeDetail>(CARD_GRID_ORDER_CHANGE_EVENT, {
        detail: { rowSpan, hasMedia },
      }),
    );
  }

  /**
   * Shared by `#recomputeStructure()` and the public
   * `getStructuralAggregate()` snapshot below - computes fresh from every
   * direct card's own current structural facts (its `image` attribute
   * presence, its direct `<met-card-section>` child count). Never inspects
   * visual rows (which would reintroduce geometry/layout awareness).
   */
  #computeAggregate(): { maxSectionCount: number; hasMedia: boolean } {
    const mediaTrackMode =
      (this.#resolvedProps().mediaTrack as string | undefined) ?? "auto";
    let maxSectionCount = 0;
    let hasMedia = mediaTrackMode === "always";
    for (const card of this.#directCards()) {
      const sectionCount = Array.from(card.children).filter(
        isCardSectionElement,
      ).length;
      if (sectionCount > maxSectionCount) maxSectionCount = sectionCount;
      if (mediaTrackMode === "auto" && card.hasAttribute("image")) {
        hasMedia = true;
      }
    }
    return { maxSectionCount, hasMedia };
  }

  /**
   * Public, synchronous snapshot of this grid's CURRENT structural
   * aggregate - same shape as `CARD_GRID_ORDER_CHANGE_EVENT`'s own detail.
   * `useCardGridCoordination.ts` calls this immediately after attaching
   * its listener (rather than only ever waiting passively for this grid's
   * own next async, MutationObserver-driven broadcast) so a card that just
   * became a direct child - e.g. reparented here from a different
   * `<met-card-grid>`, where `defineMetElement.ts`'s move-safety mechanism
   * preserves its React tree instead of remounting it - can never be left
   * holding its PREVIOUS grid's stale `rowSpan`/`hasMedia` broadcast until
   * some unrelated later mutation happens to trigger a fresh one here.
   */
  getStructuralAggregate(): CardGridOrderChangeDetail {
    const { maxSectionCount, hasMedia } = this.#computeAggregate();
    return { rowSpan: 1 + maxSectionCount + (hasMedia ? 1 : 0), hasMedia };
  }

  /**
   * Grid-wide, reactive structural aggregation - see the approved plan's
   * "Uniform subgrid span across a grid" and "Media-track reservation"
   * sections. Recomputes each time a card reports a structure change or
   * cards are added/removed, and broadcasts when the result changed.
   */
  #recomputeStructure(): void {
    this.#updateAggregate();
    this.#broadcastOrderChange(this.#directCards());
  }

  #updateAggregate(): void {
    const { maxSectionCount, hasMedia } = this.#computeAggregate();
    this.#maxSectionCount = maxSectionCount;
    this.#hasMediaAggregate = hasMedia;
  }
}

if (!customElements.get(cardGridContract.tag)) {
  customElements.define(cardGridContract.tag, MetCardGridElement);
}

// Re-exported for the docs/manifest layer (see figure's own
// CardStructureChangeDetail usage elsewhere) - not required for the
// element's own runtime behavior.
export type { CardStructureChangeDetail };
