import { readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import "./react-harness/harnessApi";

/**
 * Executes the React tab's generated code for EVERY documentation example
 * (written by scripts/check-docs-examples.mjs, which also type-checks
 * them) with react-dom 19 against the real met-components bundle, in both
 * registration orders, and checks it renders the same elements with the
 * same resolved component properties as the HTML tab's markup.
 */
const SNIPPETS_DIR = "src/components/docs/generated/snippets";
const ids = readdirSync(SNIPPETS_DIR)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => f.replace(/\.tsx$/, ""));

test("snippets were generated", () => {
  expect(ids.length).toBeGreaterThan(20);
});

/**
 * Snippets run in batches, one test per batch, each snippet a `test.step`
 * with its own fresh document (so in the "before" order the bundle is
 * still unloaded when React renders): one browser context per batch instead
 * of one per snippet. Soft assertions keep checking the rest of a batch
 * after a mismatch, and every failure names its snippet's step.
 */
const BATCH = 16;
const batches = Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) =>
  ids.slice(i * BATCH, (i + 1) * BATCH),
);

for (const order of ["before", "after"] as const) {
  test.describe(`React snippets - registered ${order} first render`, () => {
    for (const batch of batches) {
      test(`${batch[0]} … ${batch.at(-1)}`, async ({ page }) => {
        for (const id of batch) {
          await test.step(id, async () => {
            await page.goto("/react-harness/index.html");
            const { react, html } = await page.evaluate(
              ([o, i]) => window.harness.compareSnippet(o, i),
              [order, id] as const,
            );
            expect.soft(react, id).toEqual(html);
          });
        }
      });
    }
  });
}
