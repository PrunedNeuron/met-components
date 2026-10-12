import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { storySortOrder } from "./navigation";

describe("Storybook navigation", () => {
  it("preview.tsx's literal storySort matches the order derived from the descriptors", () => {
    // Storybook reads storySort statically, so preview.tsx holds a literal
    // copy; this keeps it from drifting when a component is added.
    const preview = readFileSync(".storybook/preview.tsx", "utf8");
    const literal = preview.match(
      /storySort: \{\s*order: (\[[\s\S]*?\]),\s*\},\s*\},/,
    );
    expect(literal).not.toBeNull();
    // biome-ignore lint/security/noGlobalEval: parsing a literal array from our own config file.
    const indirectEval = eval;
    const parsed = indirectEval(`(${literal?.[1]})`);
    expect(parsed).toEqual(storySortOrder);
  });
});
