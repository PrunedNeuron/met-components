/**
 * Loads every module that registers documentation examples as fixture
 * inputs, then returns the full list. The single entry point used by
 * scripts/export-docs-fixture-inputs.mjs and by the fixture sync test.
 */
import { collectFixtureInputs } from "./fixtureInputs";

export function collectAllFixtureInputs() {
  return collectFixtureInputs();
}
