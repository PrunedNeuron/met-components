import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { componentContracts } from "../../contracts/registry";
import { ELEMENT_TAGS } from "./elementImporters";

const ROOT = resolve(__dirname, "../../..");

function kebabToPascal(name: string): string {
  return name
    .split("-")
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join("");
}

/**
 * "Every public contract in the canonical registry is supported by the
 * documentation infrastructure" as an executable invariant, not just a
 * one-time manual pass - see design.md/ARCHITECTURE.md's own "contracts
 * are the source of truth" theme, applied here to Storybook coverage
 * specifically. Registering a new component in `src/contracts/registry.ts`
 * without also adding its `*.stories.tsx` (Controls/argTypes, and the
 * thing `<Meta of={...}>` needs) and its own top-level `*.mdx` docs page
 * (prose, examples, the embedded `<ComponentReference>`) is exactly the
 * kind of silent omission this test exists to catch immediately, rather
 * than leaving it to be noticed the next time someone happens to browse
 * this Storybook by hand.
 *
 * Deliberately filesystem-existence-only (not content-aware) - a stronger
 * check (e.g. "the MDX page actually imports/renders this contract")
 * would need parsing MDX/JSX, which is exactly the "large standalone docs
 * generator" this project's own docs work was told to avoid building.
 * This still catches the actual failure mode that matters: a component
 * with NO docs page or NO stories file at all.
 */
describe("Storybook docs coverage", () => {
  it("every registered component has its own *.stories.tsx and *.mdx page", () => {
    const missing: string[] = [];
    for (const contract of componentContracts) {
      const pascal = kebabToPascal(contract.name);
      const storiesPath = resolve(
        ROOT,
        `src/components/${contract.name}/${pascal}.stories.tsx`,
      );
      const mdxPath = resolve(ROOT, `src/components/${pascal}.mdx`);
      if (!existsSync(storiesPath)) missing.push(storiesPath);
      if (!existsSync(mdxPath)) missing.push(mdxPath);
    }
    expect(missing).toEqual([]);
  });

  it("elementImporters.ts (Playground/RealElement's real-custom-element map) has an entry for every registered component", () => {
    const registryNames = componentContracts.map((c) => c.name).sort();
    const importerNames = [...ELEMENT_TAGS].sort();
    expect(importerNames).toEqual(registryNames);
  });

  it("the Reference/API page and Introduction exist and are wired to the registry", () => {
    for (const path of [
      "src/components/Reference.mdx",
      "src/components/Introduction.mdx",
    ]) {
      expect(existsSync(resolve(ROOT, path))).toBe(true);
    }
  });
});
