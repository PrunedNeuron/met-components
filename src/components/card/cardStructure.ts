import { cardContract } from "../../contracts/card.contract";
import { cardGridContract } from "../../contracts/card-grid.contract";
import { cardSectionContract } from "../../contracts/card-section.contract";

/**
 * The card family's structural facts in one place - which elements count
 * as a grid, card or section, and what makes a card "have media". Shared
 * by `<met-card-grid>`'s aggregation and the `<met-card>` hooks so the two
 * sides can never disagree, and so no file spells a tag name by hand
 * (every tag comes from its contract).
 */

const tagOf = (node: Element): string => node.tagName.toLowerCase();

export const isCardGridElement = (node: Element): node is HTMLElement =>
  tagOf(node) === cardGridContract.tag;

export const isCardElement = (node: Element): node is HTMLElement =>
  tagOf(node) === cardContract.tag;

export const isCardSectionElement = (node: Element): node is HTMLElement =>
  tagOf(node) === cardSectionContract.tag;

/** The direct `<met-card-section>` children of a card, in document order. */
export function directSections(card: Element): HTMLElement[] {
  return Array.from(card.children).filter(isCardSectionElement);
}

/** The direct `<met-card>` children of a grid, in document order. */
export function directCards(grid: Element): HTMLElement[] {
  return Array.from(grid.children).filter(isCardElement);
}

/**
 * The grid a card is a DIRECT item of, or null. Deliberately not
 * `closest()`: a card nested deeper (inside a section's flow content)
 * is not a grid item of a distant ancestor grid, and must not receive
 * that grid's row-span or media-track broadcast.
 */
export function ownerGrid(card: Element): HTMLElement | null {
  const parent = card.parentElement;
  return parent && isCardGridElement(parent) ? parent : null;
}

const IMAGE_ATTRIBUTE = cardContract.props.image.attribute;

/**
 * Whether a card has its own media: the `image` attribute is present, or
 * the `image` property has been set to a non-empty value. Reading both
 * means a card configured purely through its property (which the adapter
 * normally reflects, but not before upgrade) is still seen by the grid.
 */
export function hasOwnMedia(card: Element): boolean {
  if (card.hasAttribute(IMAGE_ATTRIBUTE)) return true;
  const property = (card as { image?: unknown }).image;
  return typeof property === "string" && property !== "";
}

/**
 * Marker the card writes on itself when it lays out its own content
 * instead of sharing subgrid row tracks (see Card.tsx / Card.css). The
 * grid reads it so such a card contributes nothing to the grid-wide
 * section-count / media-track aggregate - its own tracks are internal.
 */
export const STRETCH_ATTRIBUTE = "data-stretch";

/** The axes a preset bundles (card.contract.ts `preset`). */
export type CardAxisValues = {
  appearance?: string;
  density?: string;
  textAlign?: string;
  clickable?: boolean;
  layout?: string;
  mediaPosition?: string;
  mediaWidth?: string;
};

/** Documented bundles (card.contract.ts `preset`); an explicit prop always wins. */
export const CARD_PRESETS: Readonly<Record<string, CardAxisValues>> = {
  editorial: { appearance: "minimal", density: "comfortable" },
  profile: { appearance: "outlined", textAlign: "center" },
  publication: {
    appearance: "outlined",
    density: "compact",
    mediaPosition: "start",
    mediaWidth: "22%",
  },
  project: { appearance: "elevated", clickable: true },
  media: { appearance: "flat", mediaPosition: "overlay" },
  feature: {
    appearance: "elevated",
    density: "comfortable",
    layout: "auto",
    mediaWidth: "45%",
  },
  stat: { appearance: "outlined", density: "comfortable", textAlign: "center" },
};

export const CARD_LAYOUTS: readonly string[] = [
  "vertical",
  "horizontal",
  "auto",
];
export const CARD_MEDIA_POSITIONS: readonly string[] = [
  "top",
  "bottom",
  "start",
  "end",
  "overlay",
  "background",
];

/**
 * Whether a card with these resolved axes lays out its own content: any
 * arrangement but the plain vertical stack with media on top.
 */
export const stretches = (layout: string, mediaPosition: string): boolean =>
  (CARD_LAYOUTS.includes(layout) && layout !== "vertical") ||
  (CARD_MEDIA_POSITIONS.includes(mediaPosition) && mediaPosition !== "top");

const LAYOUT_ATTRIBUTE = cardContract.props.layout.attribute;
const MEDIA_POSITION_ATTRIBUTE = cardContract.props.mediaPosition.attribute;
const PRESET_ATTRIBUTE = cardContract.props.preset.attribute;

/**
 * Whether a card's own attributes make it a stretch card, read before
 * it renders: an authored axis wins, then its preset. Lets the grid
 * leave such a card out of its aggregate from the first frame instead of
 * reserving shared tracks it then gives back. Values injected later
 * (runtime config, `card-defaults`) are seen through the card's marker.
 */
export function wouldStretch(card: Element): boolean {
  const preset = card.getAttribute(PRESET_ATTRIBUTE) ?? "";
  const bundle = Object.hasOwn(CARD_PRESETS, preset)
    ? CARD_PRESETS[preset]
    : undefined;
  const layout =
    card.getAttribute(LAYOUT_ATTRIBUTE) ?? bundle?.layout ?? "vertical";
  const mediaPosition =
    card.getAttribute(MEDIA_POSITION_ATTRIBUTE) ??
    bundle?.mediaPosition ??
    "top";
  return stretches(layout, mediaPosition);
}

export const isStretchCard = (card: Element): boolean =>
  card.hasAttribute(STRETCH_ATTRIBUTE) || wouldStretch(card);
