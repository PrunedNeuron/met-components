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

/**
 * The requirement: the entry is constructed from the fields, so the same
 * fields render the same entry whether they were given as attributes,
 * read from the text, or both - under any presentation.
 */
describe("same fields, same entry (equivalence pairs)", () => {
  const pairs = new Map<string, (typeof fixtures.cases)[number][]>();
  for (const fixture of fixtures.cases as ((typeof fixtures.cases)[number] & {
    pair?: string;
  })[]) {
    if (!fixture.pair) continue;
    pairs.set(fixture.pair, [...(pairs.get(fixture.pair) ?? []), fixture]);
  }
  it("covers several conventions and presentations", () => {
    expect(pairs.size).toBeGreaterThanOrEqual(8);
  });
  for (const [pair, members] of pairs) {
    it(pair, () => {
      const [first, ...rest] = members.map((m) => ({
        name: m.name,
        content: m.expected.content,
        segments: m.expected.segments,
      }));
      expect(first?.content).toBe("generated");
      for (const member of rest)
        expect(member.segments, member.name).toEqual(first?.segments);
    });
  }
});
