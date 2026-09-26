export type SortDirection = "none" | "asc" | "desc";
export type SortType = "text" | "number" | "date";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// February's own entry is the NON-leap value (28) - the leap-year
// exception is applied separately below via isLeapYear(), never baked
// into this table itself (a bug this file's own tests caught: an
// earlier version hardcoded 29 here, which meant a non-leap Feb 29 - the
// entire point of tracking leap years at all - was wrongly accepted).
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Strict ISO calendar-key validation for `sort-type="date"` - regex shape
 * alone is not enough (`2025-99-74` matches `^\d{4}-\d{2}-\d{2}$` but
 * isn't a valid date), so this also validates month 1-12 and the actual
 * day count for that month/year, including the Gregorian leap-year rule.
 * A value that passes this check is compared as a plain STRING elsewhere
 * (ISO `YYYY-MM-DD` sorts lexicographically identically to calendar
 * order) - `new Date(...)` is never used, deliberately, to avoid any
 * timezone semantics entering the comparison.
 */
export function isValidIsoDateKey(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  const maxDay =
    month === 2 && isLeapYear(year) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 31);
  return day >= 1 && day <= maxDay;
}

/**
 * Validates a `sort-type="number"` key. Trims whitespace first and
 * rejects an empty string explicitly - `Number("")` is `0` in JS, which
 * would otherwise silently treat "missing" as "zero", a real, distinct
 * value.
 */
export function isValidNumberKey(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === "") return false;
  return Number.isFinite(Number(trimmed));
}

export type SortableCard<T> = {
  element: T;
  /** This card's position among its siblings the first time it was ever observed - the tie-break/authored-order key. */
  originalIndex: number;
};

/**
 * Extracts and validates a card's raw sort key for the given `sortBy`/
 * `sortType`, returning `undefined` for a missing or invalid value
 * (deliberately not distinguishing the two - both sort after every valid
 * value, per the spec, and both retain relative authored order among
 * themselves).
 */
export function extractSortKey(
  getAttribute: (name: string) => string | null,
  sortBy: string,
  sortType: SortType,
): string | undefined {
  const raw = getAttribute(`data-${sortBy}`);
  if (raw === null) return undefined;
  if (sortType === "date") return isValidIsoDateKey(raw) ? raw : undefined;
  if (sortType === "number") return isValidNumberKey(raw) ? raw : undefined;
  return raw;
}

function compareValid(a: string, b: string, sortType: SortType): number {
  if (sortType === "number") return Number(a) - Number(b);
  // "date": ISO YYYY-MM-DD compares correctly as a plain string.
  // "text": locale-sensitive by design (see cardGridEvents.ts's sibling
  // sorting design doc / the approved plan) - no separate sort-locale
  // prop unless a concrete need surfaces later.
  return sortType === "date"
    ? a < b
      ? -1
      : a > b
        ? 1
        : 0
    : a.localeCompare(b);
}

/**
 * Stable comparator for `sortCards` below. `direction === "none"` is
 * handled by the caller (retains authored order, no comparison needed at
 * all) - this comparator only ever runs for "asc"/"desc".
 *
 * Missing/invalid values ALWAYS sort after every valid value, regardless
 * of `direction` - computed as an explicit branch BEFORE the direction
 * sign flip applies to the "both valid" case, so an invalid-vs-valid
 * comparison is never inverted by `desc`. Two invalid values compare
 * equal (falls through to stable authored-order tie-break).
 */
export function compareSortKeys(
  a: string | undefined,
  b: string | undefined,
  sortType: SortType,
  direction: "asc" | "desc",
): number {
  const aInvalid = a === undefined;
  const bInvalid = b === undefined;
  if (aInvalid && bInvalid) return 0;
  if (aInvalid) return 1;
  if (bInvalid) return -1;
  const cmp = compareValid(a, b, sortType);
  return direction === "desc" ? -cmp : cmp;
}

/**
 * Sorts a snapshot of cards by a generic `data-<sortBy>` key. Stable and
 * deterministic: the input array must already be in original-authored-
 * index order (callers build it from the `originalIndex` ledger, not
 * current DOM order) so `Array.prototype.sort`'s spec-guaranteed
 * stability (ES2019+) makes equal/missing/invalid keys fall back to
 * authored order deterministically, regardless of what order the cards
 * happen to be in right now (e.g. from a previous sort by a different
 * key).
 */
export function sortCards<T>(
  cards: SortableCard<T>[],
  getAttribute: (el: T) => (name: string) => string | null,
  sortBy: string,
  sortType: SortType,
  direction: "asc" | "desc",
): SortableCard<T>[] {
  const withKeys = cards.map((card) => ({
    card,
    key: extractSortKey(getAttribute(card.element), sortBy, sortType),
  }));
  withKeys.sort((x, y) => compareSortKeys(x.key, y.key, sortType, direction));
  return withKeys.map((entry) => entry.card);
}
