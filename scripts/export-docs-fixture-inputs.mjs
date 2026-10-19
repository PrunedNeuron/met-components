#!/usr/bin/env node
/**
 * Writes tests/fixtures/docs/inputs.json - every DokuWiki snippet the
 * Storybook documentation shows or the browser compiler is tested on (see
 * src/components/docs/fixtureInputs.ts) - for
 * dokuwiki-plugin/metcomponents/test-docs-fixtures.php to render with the
 * real DokuWiki parser.
 *
 *   node scripts/export-docs-fixture-inputs.mjs           # write
 *   node scripts/export-docs-fixture-inputs.mjs --check   # verify committed file is current
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT, withSsrModules } from "./ssr.mjs";

const OUT = resolve(ROOT, "tests/fixtures/docs/inputs.json");

const inputs = await withSsrModules(
  ["/src/components/docs/fixtureRegistry.ts"],
  ({ collectAllFixtureInputs }) => collectAllFixtureInputs(),
);

const json = `${JSON.stringify(inputs, null, 2)}\n`;
if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(OUT, "utf8");
  } catch {}
  if (current !== json) {
    console.error(
      "tests/fixtures/docs/inputs.json is out of date - run `pnpm run docs:fixtures:inputs`, then regenerate expected outputs with test-docs-fixtures.php (MET_UPDATE_GOLDEN=1).",
    );
    process.exit(1);
  }
  console.log(`inputs.json is current (${inputs.length} inputs)`);
} else {
  writeFileSync(OUT, json);
  console.log(`wrote ${OUT} (${inputs.length} inputs)`);
}
