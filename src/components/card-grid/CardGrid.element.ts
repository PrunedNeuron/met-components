import { cardContract } from "../../contracts/card.contract";
import { cardGridContract } from "../../contracts/card-grid.contract";
import type { PropContractEntry } from "../../contracts/componentContract";
import { autoInjectableDefaultKeys } from "../../contracts/componentContract";
import {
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

const MAX_STAGGERED_ITEMS = 8;

function isCardElement(node: Element): node is HTMLElement {
  return node.tagName.toLowerCase() === cardContract.tag;
}

function isCardSectionElement(node: Element): boolean {
  return node.tagName.toLowerCase() === "met-card-section";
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
  #childObserver: MutationObserver | null = null;
  #attributeObservers = new Map<HTMLElement, MutationObserver>();
  #structureObserversByCard = new Map<HTMLElement, MutationObserver>();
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
        set: (value: unknown): void => {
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
    this.#applyLayoutStyle();
    this.#sync();
  }

  disconnectedCallback(): void {
    this.#connected = false;
    this.#childObserver?.disconnect();
    this.#childObserver = null;
    for (const observer of this.#attributeObservers.values()) {
      observer.disconnect();
    }
    this.#attributeObservers.clear();
    for (const observer of this.#structureObserversByCard.values()) {
      observer.disconnect();
    }
    this.#structureObserversByCard.clear();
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
      if (typeof value === "number" && Number.isFinite(value)) {
        this.style.setProperty(name, `${value}${unit}`);
      } else {
        this.style.removeProperty(name);
      }
    };
    setNumber("--met-card-grid-columns-attr", resolved.columns, "");
    setNumber("--met-card-grid-min-width-attr", resolved.minCardWidth, "px");
    const columnGap = resolved.columnGap ?? resolved.gap;
    const rowGap = resolved.rowGap ?? resolved.gap;
    setNumber("--met-card-grid-column-gap-attr", columnGap, "px");
    setNumber("--met-card-grid-row-gap-attr", rowGap, "px");
  }

  #directCards(): HTMLElement[] {
    return Array.from(this.children).filter(isCardElement);
  }

  #sync(): void {
    const cards = this.#directCards();
    for (const card of cards) {
      if (!this.#originalIndex.has(card)) {
        this.#originalIndex.set(card, this.#nextOriginalIndex++);
      }
    }
    this.#refreshAttributeObservers(cards);
    this.#refreshStructureObservers(cards);
    this.#applyCardDefaults();
    this.#recomputeStructure();
    this.#applySortOrRestore(cards);
  }

  #refreshAttributeObservers(cards: HTMLElement[]): void {
    const sortBy = this.#props.sortBy as string | undefined;
    const stillTracked = new Set(cards);
    for (const [card, observer] of this.#attributeObservers) {
      if (!stillTracked.has(card)) {
        observer.disconnect();
        this.#attributeObservers.delete(card);
      }
    }
    if (!sortBy) return;
    const attrName = `data-${sortBy}`;
    for (const card of cards) {
      const existing = this.#attributeObservers.get(card);
      if (existing) existing.disconnect();
      const observer = new MutationObserver(() => this.#sync());
      observer.observe(card, { attributes: true, attributeFilter: [attrName] });
      this.#attributeObservers.set(card, observer);
    }
  }

  #refreshStructureObservers(cards: HTMLElement[]): void {
    const stillTracked = new Set(cards);
    for (const [card, observer] of this.#structureObserversByCard) {
      if (!stillTracked.has(card)) {
        observer.disconnect();
        this.#structureObserversByCard.delete(card);
      }
    }
    for (const card of cards) {
      if (this.#structureObserversByCard.has(card)) continue;
      const observer = new MutationObserver(() => this.#recomputeStructure());
      observer.observe(card, {
        childList: true,
        attributes: true,
        attributeFilter: ["image"],
      });
      this.#structureObserversByCard.set(card, observer);
    }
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

    this.#childObserver?.disconnect();
    try {
      const moveBefore = (
        this as unknown as {
          moveBefore?: (node: Node, ref: Node | null) => void;
        }
      ).moveBefore?.bind(this);
      for (const card of targetOrder) {
        if (moveBefore) {
          moveBefore(card, null);
        } else {
          this.appendChild(card);
        }
      }
    } finally {
      this.#childObserver?.observe(this, { childList: true });
    }
  }

  #broadcastOrderChange(order: HTMLElement[]): void {
    order.forEach((card, index) => {
      const delay = Math.min(index, MAX_STAGGERED_ITEMS) * 0.06;
      card.style.setProperty("--met-card-stagger-index", String(index));
      void delay; // stagger delay itself is computed by each Card via the event below, not read from this style property - kept for CSS-only debugging/inspection only.
    });
    this.dispatchEvent(
      new CustomEvent<CardGridOrderChangeDetail>(CARD_GRID_ORDER_CHANGE_EVENT, {
        detail: {
          rowSpan:
            1 + this.#maxSectionCount + (this.#hasMediaAggregate ? 1 : 0),
          hasMedia: this.#hasMediaAggregate,
        },
      }),
    );
  }

  /**
   * Grid-wide, reactive structural aggregation - see the approved plan's
   * "Uniform subgrid span across a grid" and "Media-track reservation"
   * sections. Never inspects visual rows (which would reintroduce
   * geometry/layout awareness); recomputes from every direct card's own
   * current structural facts (its `image` attribute presence, its direct
   * `<met-card-section>` child count) each time a card reports a
   * structure change or cards are added/removed.
   */
  #recomputeStructure(): void {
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
    if (mediaTrackMode === "none") hasMedia = false;

    // Always update and broadcast, even when the computed values happen
    // to match the previous ones - NOT an "only on change" optimization.
    // A newly-mounted card attaches its order-change listener only after
    // this method may have already run once (e.g. during this grid's own
    // connectedCallback, before any child has upgraded) - suppressing an
    // "unchanged" broadcast would silently starve that card of the
    // current aggregate state forever, since nothing else would ever
    // prompt a resend of an already-correct value. The cost of a spurious
    // broadcast is cheap (each card just recomputes its own live index).
    this.#maxSectionCount = maxSectionCount;
    this.#hasMediaAggregate = hasMedia;
    this.#broadcastOrderChange(this.#directCards());
  }
}

if (!customElements.get(cardGridContract.tag)) {
  customElements.define(cardGridContract.tag, MetCardGridElement);
}

// Re-exported for the docs/manifest layer (see figure's own
// CardStructureChangeDetail usage elsewhere) - not required for the
// element's own runtime behavior.
export type { CardStructureChangeDetail };
