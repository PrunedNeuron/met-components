import { describe, expect, it } from "vitest";
import { missingNames } from "./check-docs-paths.mjs";

const repo = {
  scripts: new Set(["lint", "check:generated"]),
  exists: (/** @type {string} */ path) => path === "src/bootstrap.ts",
};
const names = (/** @type {string} */ text) =>
  missingNames(text, repo).map((m) => m.name);

describe("missingNames", () => {
  it("reports files and scripts that do not exist, with their line", () => {
    expect(
      missingNames("ok `src/bootstrap.ts`\n\n`src/gone.ts:12`", repo),
    ).toEqual([{ line: 3, name: "src/gone.ts" }]);
    expect(names("```bash\npnpm lint\npnpm run gone\n```")).toEqual([
      "pnpm gone",
    ]);
  });

  it("leaves patterns, prose, build output and pnpm's own commands alone", () => {
    expect(
      names(
        "`src/contracts/*.contract.ts` `src/<name>/x` src/gone.ts `pnpm install` `dokuwiki-plugin/metcomponents/dist/x.json` `/tmp/src/a.ts`",
      ),
    ).toEqual([]);
  });
});
