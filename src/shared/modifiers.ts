/**
 * Parses a space-separated `modifiers="a b c"` attribute against a known
 * list, warning (not throwing) on anything unrecognized. Shared by every
 * component so this behavior - and its wording - stays consistent instead
 * of being reimplemented slightly differently per component.
 */
export function parseModifiers<T extends string>(
  modifiers: string | undefined,
  known: readonly T[],
  tagName: string,
): Set<T> {
  const requested = (modifiers ?? "").split(/\s+/).filter(Boolean);
  const knownList = known as readonly string[];

  const unknown = requested.filter((m) => !knownList.includes(m));
  if (unknown.length > 0) {
    console.warn(
      `<${tagName}>: unknown modifier(s) "${unknown.join(", ")}" - ignored. Known modifiers: ${known.join(", ")}`,
    );
  }

  return new Set(requested.filter((m) => knownList.includes(m)) as T[]);
}

/**
 * Adds a single value from a discrete prop (e.g. `variant="card"`, not
 * the modifiers="..." string) into an already-parsed Set from
 * parseModifiers above, IF it's actually a modifier that THIS component
 * supports - warning and ignoring it otherwise, exactly like
 * parseModifiers already does for the string form. Without this, the
 * string form and the discrete-prop form would silently behave
 * differently for an unsupported value (one warns, the other would just
 * accept anything the broader shared TypeScript union allows - e.g.
 * FigureGrid has no modifiers="quiet" support, but shared/frameProps.ts's
 * `variant` type includes "quiet" for Figure's sake).
 */
export function addKnownModifier<T extends string>(
  applied: Set<T>,
  value: string | undefined,
  known: readonly T[],
  tagName: string,
  propName: string,
): void {
  if (!value) return;
  if ((known as readonly string[]).includes(value)) {
    applied.add(value as T);
  } else {
    console.warn(
      `<${tagName}>: ${propName}="${value}" is not supported here - ignored. Supported values: ${known.join(", ")}`,
    );
  }
}

/**
 * Folds `captionPosition`/`captionOverlay`'s discrete-prop values into the
 * `caption-top`/`overlay`/`reveal` modifier tokens - shared by `Figure.tsx`
 * and FigureGrid's legacy `GridItem` (each item's own per-image
 * `captionPosition`/`captionOverlay`) so this mapping can't drift between
 * the two. Assumes both tokens are already in the caller's own known-
 * modifier list; callers that don't support one or the other simply never
 * pass a value for it.
 */
export function applyCaptionPositionAndOverlayModifiers<T extends string>(
  applied: Set<T>,
  {
    captionPosition,
    captionOverlay,
  }: {
    captionPosition?: "top" | "bottom";
    captionOverlay?: "none" | "always" | "hover";
  },
): void {
  if (captionPosition === "top") applied.add("caption-top" as T);
  if (captionOverlay === "always" || captionOverlay === "hover") {
    applied.add("overlay" as T);
  }
  if (captionOverlay === "hover") applied.add("reveal" as T);
}
