import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * Before `<met-math>` upgrades, fallback.css reserves a display block for
 * display math. Which values count as display must match the runtime's
 * boolean grammar (propCoercion.ts) and the plugin's boolAttr(): empty, or
 * starting with t, y or a digit 1-9, case-insensitively.
 */
const FALLBACK_CSS = readFileSync(
  "dokuwiki-plugin/metcomponents/inc/fallback.css",
  "utf8",
);

const CASES: [string | null, boolean][] = [
  [null, false],
  ["", true],
  ["true", true],
  ["TRUE", true],
  ["yes", true],
  ["Y", true],
  ["1", true],
  ["7", true],
  ["false", false],
  ["no", false],
  ["0", false],
  ["off", false],
  ["f", false],
  ["block", false],
];

test("pre-upgrade display math follows the shared boolean grammar", async ({
  page,
}) => {
  const body = CASES.map(
    ([value], i) =>
      `<p><met-math id="m${i}" tex="x"${value === null ? "" : ` display="${value}"`}>x</met-math></p>`,
  ).join("");
  await page.setContent(`<style>${FALLBACK_CSS}</style>${body}`);
  const blocks = await page.evaluate(
    (n) =>
      Array.from(
        { length: n },
        (_, i) =>
          getComputedStyle(document.getElementById(`m${i}`) as Element)
            .display === "block",
      ),
    CASES.length,
  );
  expect(blocks).toEqual(CASES.map(([, block]) => block));
});
