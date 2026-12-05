export type CardGridProps = {
  /** `none` leaves the grid's cards out of the page's JSON-LD (DokuWiki plugin). */
  schema?: "auto" | "none";
  layout?: "auto" | "list" | "editorial";
  maxCardWidth?: number;
  /** Preferred maximum column count - a ceiling, not a guarantee (see minCardWidth). */
  columns?: number;
  /** Column width floor, in px, below which the grid wraps to fewer columns instead of shrinking further. */
  minCardWidth?: number;
  /** Shorthand for both columnGap and rowGap when only one of those isn't set. Visual spacing between rows/columns of cards - never the underlying CSS Grid row-gap on the shared subgrid track system (see CardGrid.css's own comment). */
  gap?: number;
  columnGap?: number;
  rowGap?: number;
  /** Disabled by default ("none" = authored order retained). */
  sort?: "none" | "asc" | "desc";
  /** Generic `data-<sortBy>` attribute name to read on each direct `<met-card>` child. Never a domain-specific prop - purely a key name. */
  sortBy?: string;
  sortType?: "text" | "number" | "date";
  /**
   * Collection-level defaults applied to nested `<met-card>` children for
   * any Card prop they don't already set explicitly - only Card props
   * marked `inheritable` participate (enforced by `cardDefaults.schema.ts`).
   * Precedence: Card built-in < runtime Card default < this < the child's
   * own explicit value.
   */
  cardDefaults?: Record<string, unknown>;
  /**
   * "auto" (default): every card reserves the media track iff any direct
   * card has media. "always" forces the track on regardless of actual
   * card content. There is deliberately no "none" - see
   * card-grid.contract.ts's own comment on why that mode has no clean
   * semantics.
   */
  mediaTrack?: "auto" | "always";
  /**
   * `true` (default): unused column tracks collapse and the remaining
   * cards expand to fill the available width. `false`: unused tracks are
   * preserved instead - a partially filled row keeps the width implied
   * by the grid's configured column capacity, rather than stretching its
   * cards wider.
   */
  fillWidth?: boolean;
};
