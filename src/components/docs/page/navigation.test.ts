import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { storySortOrder } from "./navigation";

describe("Storybook navigation", () => {
  it("main.ts's literal storySorts matches the order derived from the descriptors", () => {
    // Storybook reads storySort statically, so main.ts holds a literal
    // copy; this keeps it from drifting when a component is added.
    const main = readFileSync(".storybook/main.ts", "utf8");
    const literal = main.match(
      /storySorts: \[\s*\{\s*order: (\[[\s\S]*?\]),?\s*\},?\s*\]/,
    );
    expect(literal).not.toBeNull();
    // biome-ignore lint/security/noGlobalEval: parsing a literal array from our own config file.
    const indirectEval = eval;
    const parsed = indirectEval(`(${literal?.[1]})`);
    expect(parsed).toEqual(storySortOrder);
  });
});
