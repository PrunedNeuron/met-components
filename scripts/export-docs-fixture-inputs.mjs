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
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "tests/fixtures/docs/inputs.json");

const server = await createServer({
  root: ROOT,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
let inputs;
try {
  const { collectAllFixtureInputs } = await server.ssrLoadModule(
    "/src/components/docs/fixtureRegistry.ts",
  );
  inputs = collectAllFixtureInputs();
} finally {
  await server.close();
}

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
