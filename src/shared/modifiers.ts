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
