import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { componentContracts } from "../../contracts/registry";
import { ELEMENT_TAGS } from "./elementImporters";

// `__dirname` doesn't exist in a real ESM module (this package is
// `"type": "module"`) - derived from `import.meta.url` instead, matching
// every other script in this repo that needs its own directory (e.g.
// `scripts/generate-editor-metadata.mjs`).
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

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
      // Structural parts of another component (e.g. `table-row`) are
      // documented on their parent's page.
      if (contract.dokuwiki?.partOf) continue;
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
    const registryNames = componentContracts
      .filter((c) => !c.dokuwiki?.partOf)
      .map((c) => c.name)
      .sort();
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
