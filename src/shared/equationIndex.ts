/**
 * Page-wide index of numbered equations: equation id (`eq-...`, see
 * mathjax/texSetup.mjs equationId) -> the <met-math> host showing it and
 * its number. Written by the lazily loaded numbering registry
 * (mathjax/numbering.ts); read by <met-xref> and fragment navigation.
 * Kept tiny and dependency-free so readers never pull in the math engine.
 *
 * The first label of an equation is also the host element's own id, so
 * `#eq-...` links and xref targets work with plain `getElementById`; this
 * index additionally resolves every further label (e.g. each numbered row
 * of an `align`).
 */
export type EquationEntry = { host: HTMLElement; number: string };

let entries = new Map<string, EquationEntry>();
let version = 0;
const listeners = new Set<() => void>();

export function publishEquations(next: Map<string, EquationEntry>): void {
  entries = next;
  version += 1;
  for (const listener of listeners) listener();
}

export function findEquation(id: string): EquationEntry | undefined {
  return entries.get(id);
}

/** The number shown for `host`'s first equation, if it has one. */
export function equationNumberOf(host: Element): string | undefined {
  for (const entry of entries.values()) {
    if (entry.host === host) return entry.number;
  }
  return undefined;
}

export function subscribeEquations(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getEquationsVersion(): number {
  return version;
}
