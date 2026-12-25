import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/**
 * The build lowers `:dir(rtl)` in the bundled stylesheets to a list of
 * `:lang(he)`/`:lang(ar)`/... selectors. Those match a language, never a
 * `dir="rtl"` attribute, so such a rule silently does nothing once shipped.
 * Use an attribute set from the computed direction instead (`data-rtl`).
 * The plugin's own `inc/*.css` is not lowered and may use it.
 */
it("no bundled stylesheet uses :dir()", () => {
  const offenders = globSync("src/**/*.css").filter((file) =>
    /:dir\(/.test(readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")),
  );
  expect(offenders).toEqual([]);
});
