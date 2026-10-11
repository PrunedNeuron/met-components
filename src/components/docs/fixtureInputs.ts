import { FIXTURE_CASES, type FixtureCase } from "./model/fixtureCases";

/**
 * Every DokuWiki snippet the differential fixtures cover: the targeted
 * edge cases plus every documentation example and builder preset (added
 * via `registerFixtureSource` by the descriptor registry). Read by
 * scripts/export-docs-fixture-inputs.mjs and by the Vitest sync check, so a
 * new example can never ship without a real-PHP expected output.
 */
const sources: (() => FixtureCase[])[] = [() => FIXTURE_CASES];

export function registerFixtureSource(source: () => FixtureCase[]): void {
  sources.push(source);
}

export function collectFixtureInputs(): FixtureCase[] {
  const seen = new Map<string, FixtureCase>();
  for (const source of sources) {
    for (const input of source()) {
      const existing = seen.get(input.id);
      if (existing && existing.markup !== input.markup) {
        throw new Error(
          `Duplicate fixture id "${input.id}" with different markup`,
        );
      }
      seen.set(input.id, input);
    }
  }
  return [...seen.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}
