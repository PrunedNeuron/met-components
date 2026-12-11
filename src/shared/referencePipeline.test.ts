import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/bibliography/pipeline.json";
import type { BodyPiece } from "./referenceBody";
import { canonicalPipeline } from "./referencePipeline.fixture";

describe("reference pipeline (shared fixtures, mirrored by component.php/bibresolve.php)", () => {
  for (const fixture of fixtures.cases) {
    it(fixture.name, () => {
      expect(
        canonicalPipeline(
          fixture.attrs as unknown as Record<string, string>,
          fixture.pieces as BodyPiece[],
          fixture.presentation as Record<string, string>,
        ),
      ).toEqual(fixture.expected);
    });
  }
});
