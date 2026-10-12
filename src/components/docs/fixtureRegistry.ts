/**
 * Loads every module that defines documentation examples and returns the
 * full list of DokuWiki inputs the differential fixtures must cover - the
 * single entry point used by scripts/export-docs-fixture-inputs.mjs,
 * scripts/check-docs-examples.mjs and the fixture tests.
 */
import { allExamples } from "./descriptors";
import { collectFixtureInputs, registerFixtureSource } from "./fixtureInputs";

let registered = false;

export function collectAllFixtureInputs() {
  if (!registered) {
    registered = true;
    registerFixtureSource(() =>
      allExamples().map(({ id, example }) => ({
        id: `example:${id.replace("/", ":")}`,
        markup: example.markup,
        ...(example.expect ? { expect: example.expect } : {}),
      })),
    );
  }
  return collectFixtureInputs();
}
